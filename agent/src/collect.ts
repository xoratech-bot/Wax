// Price collector: read demo-shop products and store USD-cent observations.
// Usage: npm run collect            (writes to PostgreSQL; needs DATABASE_URL)
//        npm run collect:dry        (writes to data/observations.jsonl, no database needed)
//        npm run collect -- --limit 5
import { readFileSync } from "node:fs";
import { normalizeUrl, productHash } from "./normalize.js";
import { storeForUrl, type StoreId } from "./stores.js";
import { delayFor, politeFetch, sleep } from "./http.js";
import { extractJsonLd } from "./jsonld.js";
import { extractWithLlm, llmConfigFromEnv } from "./llm.js";
import {
  PostgresSink,
  JsonlSink,
  type Sink,
  type RunStats,
  type PriceSource,
} from "./sink.js";
import { createAgentDatabase } from "./db.js";

type Product = { url: string; hash: string; store: StoreId };

function loadProducts(file: string): Product[] {
  const lines = readFileSync(file, "utf8")
    .split(/\r?\n/)
    .filter((l) => l.trim() && !l.startsWith("#"));
  const [header, ...rows] = lines;
  const urlCol = header.split(",").indexOf("url");
  if (urlCol < 0) throw new Error(`${file}: missing "url" column`);

  const seen = new Set<string>();
  const products: Product[] = [];
  for (const row of rows) {
    const raw = row.split(",")[urlCol]?.trim();
    if (!raw) continue;
    const url = normalizeUrl(raw);
    const store = storeForUrl(url);
    if (!store) {
      console.warn(`skip (unsupported store): ${url}`);
      continue;
    }
    if (seen.has(url)) continue;
    seen.add(url);
    products.push({ url, hash: productHash(url), store });
  }
  return products;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const limitArg = args.indexOf("--limit");
  const limit = limitArg >= 0 ? Number(args[limitArg + 1]) : Infinity;

  let products = loadProducts(
    new URL("../products.csv", import.meta.url).pathname,
  );
  if (Number.isFinite(limit)) products = products.slice(0, limit);

  const db = dryRun ? null : createAgentDatabase();
  const sink: Sink = db
    ? new PostgresSink(db)
    : new JsonlSink(
        new URL("../data/observations.jsonl", import.meta.url).pathname,
      );
  const llm = llmConfigFromEnv();
  console.log(
    `collector: ${products.length} products → ${db ? "PostgreSQL" : "data/observations.jsonl"}; ` +
      `LLM fallback: ${llm ? llm.model : "off"}`,
  );

  const ids = await sink.upsertProducts(
    products.map((p) => ({ url: p.url, product_hash: p.hash, store: p.store })),
  );

  const stats: RunStats = {
    started_at: new Date().toISOString(),
    finished_at: "",
    total: products.length,
    ok: 0,
    failed: 0,
    by_store: {},
  };
  const bump = (store: string, key: "ok" | "failed") => {
    stats[key]++;
    (stats.by_store[store] ??= { ok: 0, failed: 0 })[key]++;
  };

  // One sequential queue per origin (so each store sees polite, spaced requests); origins run in parallel.
  const byOrigin = new Map<string, Product[]>();
  for (const p of products) {
    const origin = new URL(p.url).origin;
    byOrigin.set(origin, [...(byOrigin.get(origin) ?? []), p]);
  }

  await Promise.all(
    [...byOrigin.entries()].map(async ([origin, queue]) => {
      for (const [i, p] of queue.entries()) {
        if (i > 0) await sleep(await delayFor(origin));
        const id = ids.get(p.url)!;
        try {
          const res = await politeFetch(p.url);
          if (!res.ok) {
            await sink.failure(id, {
              stage: res.stage,
              http_status: res.status,
              error: res.error,
            });
            bump(p.store, "failed");
            console.log(`✗ ${p.store} ${res.error} ${p.url}`);
            continue;
          }
          // JSON-LD first; LLM prices are data only and are never attested.
          let price = extractJsonLd(res.html);
          let source: PriceSource = "jsonld";
          let llmNote = llm ? "" : "; llm not configured";
          if (!price && llm) {
            const r = await extractWithLlm(res.html, llm);
            if (r.ok) {
              price = r.price;
              source = "llm";
            } else {
              llmNote = `; llm: ${r.reason}`;
            }
          }
          if (!price) {
            await sink.failure(id, {
              stage: "parse",
              http_status: res.status,
              error: `no price in JSON-LD${llmNote}`,
            });
            bump(p.store, "failed");
            console.log(`✗ ${p.store} no price${llmNote} ${p.url}`);
            continue;
          }
          await sink.observation(id, price, source, price.price);
          bump(p.store, "ok");
          console.log(
            `✓ ${p.store} $${(price.price / 100).toFixed(2)} (${price.price} USD cents)${source === "jsonld" ? "" : ` [${source}]`} ${price.title?.slice(0, 50) ?? ""}`,
          );
        } catch (e) {
          // Never let one product crash the run.
          bump(p.store, "failed");
          console.error(`✗ ${p.store} error ${(e as Error).message} ${p.url}`);
        }
      }
    }),
  );

  stats.finished_at = new Date().toISOString();
  await sink.run(stats);
  await db?.end();

  console.log("\nstore        ok  failed  success");
  for (const [store, s] of Object.entries(stats.by_store).sort()) {
    const rate = Math.round((100 * s.ok) / (s.ok + s.failed));
    console.log(
      `${store.padEnd(12)} ${String(s.ok).padStart(3)} ${String(s.failed).padStart(7)}  ${String(rate).padStart(6)}%`,
    );
  }
  console.log(
    `total        ${String(stats.ok).padStart(3)} ${String(stats.failed).padStart(7)}`,
  );
  // A run where nothing worked (e.g. every store blocks this IP) should show up as a failed job.
  if (stats.total > 0 && stats.ok === 0) {
    console.error("\nNo prices collected in this run.");
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
