// Policy worker (docs/INTERFACES.md §4–5):
//  - every 15 s it picks up pending policy_requests, checks the store page, creates the policy on
//    devnet, and records the result;
//  - every 60 s it pays confirmed affiliate commissions into the pool (contribute.ts, INTERFACES §12);
//  - every 60 s it runs the drop watcher (watch.ts): re-reads products with active policies when
//    due, attests drops, closes stale attestations, claims payouts and expires old policies. When
//    the Solana RPC fails it backs off (up to 10 min), so an outage or rate limit isn't made worse.
// Usage: npm run policy-worker            (keeps running; the LaunchAgent restarts it)
//        npm run policy-worker -- --once  (process what's pending now, then exit)
import { Chain } from "./chain.js";
import { delayFor, politeFetch, sleep } from "./http.js";
import { extractJsonLd } from "./jsonld.js";
import { PostgresSink } from "./sink.js";
import { createAgentDatabase, inTransaction } from "./db.js";
import {
  decide,
  type Outcome,
  type PolicyRequest,
  type PriceRead,
} from "./policy.js";
import { Watcher, watchDelaySecs } from "./watch.js";
import { CONTRIBUTE_EVERY_SECS, Contributor } from "./contribute.js";

const POLL_SECS = 15;
const MAX_ATTEMPTS = 5; // transient failures (store unreachable, RPC trouble) before we reject
const MAX_RUNTIME_SECS = 3600; // exit hourly so the LaunchAgent restarts us on fresh code

const db = createAgentDatabase();
const sink = new PostgresSink(db);
const chain = Chain.fromEnv();
const attempts = new Map<string, number>();

// Stores get the same polite spacing as in the collector, also across poll rounds.
const lastFetch = new Map<string, number>();
async function readPrice(url: string): Promise<PriceRead> {
  const origin = new URL(url).origin;
  const wait =
    (lastFetch.get(origin) ?? 0) + (await delayFor(origin)) * 1000 - Date.now();
  if (wait > 0) await sleep(wait / 1000);
  lastFetch.set(origin, Date.now());

  const res = await politeFetch(url);
  if (!res.ok) {
    if (res.status === 404 || res.status === 410)
      return { ok: false, kind: "gone", detail: res.error };
    return { ok: false, kind: "unreachable", detail: res.error };
  }
  const jsonld = extractJsonLd(res.html);
  const price = jsonld;
  if (!price)
    return {
      ok: false,
      kind: "no_price",
      detail: "no USD price in JSON-LD",
    };
  return { ok: true, ...price, source: "jsonld" };
}

const now = () => new Date().toISOString();
const iso = (unixSecs: number) => new Date(unixSecs * 1000).toISOString();

async function record(req: PolicyRequest, out: Outcome): Promise<void> {
  // Keep the page read as a normal price observation (useful data either way).
  if (out.read?.ok) {
    const ids = await sink.upsertProducts([
      {
        url: req.product_url,
        product_hash: req.product_hash,
        store: req.store,
      },
    ]);
    await sink.observation(
      ids.get(req.product_url)!,
      out.read,
      out.read.source,
      out.read.price,
    );
  }

  if (out.kind === "retry") return;

  if (out.kind === "rejected") {
    await db.query(
      `update policy_requests
       set status = 'rejected', reason = $1, observed_price = $2, updated_at = $3
       where id = $4 and status = 'pending'`,
      [out.reason, out.observedPrice ?? null, now(), req.id],
    );
    return;
  }

  const ids = await sink.upsertProducts([
    { url: req.product_url, product_hash: req.product_hash, store: req.store },
  ]);
  const productId = ids.get(req.product_url);
  if (!productId)
    throw new Error(`product row missing after upsert: ${req.product_url}`);

  await inTransaction(db, async (client) => {
    const { rows } = await client.query<{ id: string }>(
      `insert into policies
         (user_id, product_id, store, order_ref_hash, purchase_price, currency,
          source_purchase_price, source_currency, purchased_at, starts_at, expires_at,
          cap_cents, status, policy_pubkey, create_tx)
       values ($1, $2, $3, $4, $5, 'USD', $6, $7, $8, $9, $10, $11, 'active', $12, $13)
       on conflict (order_ref_hash) do update set
         user_id = excluded.user_id, product_id = excluded.product_id, store = excluded.store,
         purchase_price = excluded.purchase_price, currency = excluded.currency,
         source_purchase_price = excluded.source_purchase_price, source_currency = excluded.source_currency,
         purchased_at = excluded.purchased_at, starts_at = excluded.starts_at, expires_at = excluded.expires_at,
         cap_cents = excluded.cap_cents, status = excluded.status,
         policy_pubkey = excluded.policy_pubkey, create_tx = excluded.create_tx
       returning id`,
      [
        req.user_id,
        productId,
        req.store,
        req.order_ref_hash,
        out.purchasePriceUsdCents.toString(),
        out.sourcePriceObserved,
        req.currency,
        req.purchased_at,
        iso(out.policy.startTs),
        iso(out.policy.expiryTs),
        out.policy.capCents.toString(),
        out.policyPubkey,
        out.txSignature,
      ],
    );
    if (!rows[0]) throw new Error("upsert policy returned no row");
    await client.query(
      `update policy_requests
       set status = 'accepted', observed_price = $1, policy_id = $2,
           policy_pubkey = $3, tx_signature = $4, updated_at = $5
       where id = $6 and status = 'pending'`,
      [
        out.sourcePriceObserved,
        rows[0].id,
        out.policyPubkey,
        out.txSignature,
        now(),
        req.id,
      ],
    );
  });
}

async function processOne(req: PolicyRequest): Promise<void> {
  let out: Outcome;
  try {
    out = await decide(req, {
      readPrice,
      chain,
    });
  } catch (e) {
    // PostgreSQL or RPC trouble before anything was sent: try again next round.
    out = {
      kind: "retry",
      reason: "internal_error",
      detail: (e as Error).message.slice(0, 200),
    };
  }

  if (out.kind === "retry") {
    const n = (attempts.get(req.id) ?? 0) + 1;
    attempts.set(req.id, n);
    if (n >= MAX_ATTEMPTS) {
      out = {
        kind: "rejected",
        reason: out.reason,
        detail: `${out.detail} (after ${n} attempts)`,
        read: out.read,
      };
    } else {
      console.log(
        `… ${req.id.slice(0, 8)} retry ${n}/${MAX_ATTEMPTS}: ${out.detail}`,
      );
    }
  }

  await record(req, out);
  if (out.kind === "accepted") {
    attempts.delete(req.id);
    console.log(
      `✓ ${req.id.slice(0, 8)} ${req.store} accepted at ${out.sourcePriceObserved ?? "unknown"} USD cents → ${out.policyPubkey}${out.recovered ? " (recovered)" : ""} ${out.txSignature ?? ""}`,
    );
  } else if (out.kind === "rejected") {
    attempts.delete(req.id);
    console.log(
      `✗ ${req.id.slice(0, 8)} ${req.store} rejected: ${out.reason} (${out.detail})`,
    );
  }
}

async function pending(): Promise<PolicyRequest[]> {
  const { rows } = await db.query<PolicyRequest>(
    `select id, user_id, store, product_url, product_hash, order_ref_hash,
            claimed_price, currency, purchased_at, wallet_address
     from policy_requests where status = 'pending'
     order by created_at limit 20`,
  );
  return rows.map((row) => ({
    ...row,
    claimed_price: Number(row.claimed_price),
    purchased_at: new Date(row.purchased_at).toISOString(),
  }));
}

async function main() {
  const once = process.argv.includes("--once");
  const started = Date.now();
  const watcher = new Watcher(db, sink, chain, readPrice);
  let nextWatch = 0;
  let watchFailures = 0;
  const contributor = new Contributor(db, chain);
  let nextContribute = 0;
  // The balance is informational: an RPC outage at startup mustn't stop the worker (launchd would
  // restart it every 30 s and hammer the RPC; on Nov 20 that's what kept it rate-limited).
  const balance = await chain
    .balanceSol()
    .then((b) => `${b.toFixed(3)} SOL`)
    .catch((e) => `balance unknown (${(e as Error).message.slice(0, 80)})`);
  console.log(
    `policy worker: agent ${chain.agentKey.toBase58()}, ${balance}${once ? ", once" : `, polling every ${POLL_SECS}s`}`,
  );

  for (;;) {
    try {
      for (const req of await pending()) {
        try {
          await processOne(req);
        } catch (e) {
          console.error(`! ${req.id.slice(0, 8)} ${(e as Error).message}`); // never crash the loop
        }
      }
    } catch (e) {
      console.error(`! poll: ${(e as Error).message}`);
    }
    if (once || Date.now() >= nextContribute) {
      // Confirmed commissions are already stored as integer USD cents.
      await contributor
        .tick()
        .catch((e) =>
          console.error(`! contribute: ${(e as Error).message.slice(0, 160)}`),
        );
      nextContribute = Date.now() + CONTRIBUTE_EVERY_SECS * 1000;
    }
    if (once || Date.now() >= nextWatch) {
      try {
        await watcher.tick();
        if (watchFailures > 0)
          console.log(
            `watch: Solana RPC reachable again after ${watchFailures} failed rounds`,
          );
        watchFailures = 0;
      } catch (e) {
        watchFailures++;
        console.error(
          `! watch: ${(e as Error).message.slice(0, 160)} (next try in ${watchDelaySecs(watchFailures)} s)`,
        );
      }
      nextWatch = Date.now() + watchDelaySecs(watchFailures) * 1000;
    }
    if (once || Date.now() - started > MAX_RUNTIME_SECS * 1000) {
      await db.end();
      return;
    }
    await sleep(POLL_SECS);
  }
}

main().catch((e) => {
  console.error(e);
  void db.end();
  process.exit(1);
});
