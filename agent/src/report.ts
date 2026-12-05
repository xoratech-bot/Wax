// Per-store collector report from PostgreSQL: success rate, price sources, and top failure reasons.
// Usage: npm run report            (last 7 days)
//        npm run report -- --days 3
import { createAgentDatabase } from "./db.js";

const daysArg = process.argv.indexOf("--days");
const days = daysArg >= 0 ? Number(process.argv[daysArg + 1]) : 7;
if (!Number.isInteger(days) || days < 1)
  throw new Error("--days must be a positive integer");
const since = new Date(Date.now() - days * 86_400_000).toISOString();
const db = createAgentDatabase();

async function all<T extends Record<string, unknown>>(
  sql: string,
  since: string,
): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 1000) {
    const result = await db.query<T>(`${sql} limit $2 offset $3`, [
      since,
      1000,
      offset,
    ]);
    rows.push(...result.rows);
    if (result.rows.length < 1000) return rows;
  }
}

type Obs = { source: string; store: string | null };
type Fail = { stage: string; error: string | null; store: string | null };
type Run = { started_at: Date | string; ok: number; failed: number };

async function main() {
  try {
    const [obs, fails, runResult] = await Promise.all([
      all<Obs>(
        `select po.source, p.store
         from price_observations po join products p on p.id = po.product_id
         where po.observed_at >= $1 order by po.observed_at`,
        since,
      ),
      all<Fail>(
        `select ff.stage, ff.error, p.store
         from fetch_failures ff join products p on p.id = ff.product_id
         where ff.observed_at >= $1 order by ff.observed_at`,
        since,
      ),
      db.query<Run>(
        `select started_at, ok, failed from collector_runs
         where started_at >= $1 order by started_at`,
        [since],
      ),
    ]);
    const runs = runResult.rows;

    type Row = {
      ok: number;
      failed: number;
      bySource: Record<string, number>;
      reasons: Record<string, number>;
    };
    const stores: Record<string, Row> = {};
    const row = (store: string) =>
      (stores[store] ??= { ok: 0, failed: 0, bySource: {}, reasons: {} });
    for (const observation of obs) {
      const store = row(observation.store ?? "?");
      store.ok++;
      store.bySource[observation.source] =
        (store.bySource[observation.source] ?? 0) + 1;
    }
    for (const failure of fails) {
      const store = row(failure.store ?? "?");
      store.failed++;
      const reason = `${failure.stage}: ${(failure.error ?? "")
        .replace(/https?:\/\/\S+/g, "")
        .trim()
        .slice(0, 70)}`;
      store.reasons[reason] = (store.reasons[reason] ?? 0) + 1;
    }

    console.log(
      `Collector report, last ${days} day(s) (since ${since.slice(0, 16).replace("T", " ")} UTC)`,
    );
    const timestamp = (value: Date | string) =>
      new Date(value).toISOString().slice(0, 16);
    console.log(
      `Runs: ${runs.length}${runs.length ? `, first ${timestamp(runs[0].started_at)}, last ${timestamp(runs[runs.length - 1].started_at)}` : ""}\n`,
    );
    console.log("store         reads   ok  failed  success  how read");
    for (const [store, values] of Object.entries(stores).sort()) {
      const total = values.ok + values.failed;
      const how = Object.entries(values.bySource)
        .map(([source, count]) => `${source} ${count}`)
        .join(", ");
      console.log(
        `${store.padEnd(12)} ${String(total).padStart(6)} ${String(values.ok).padStart(4)} ${String(values.failed).padStart(7)}  ${String(Math.round((100 * values.ok) / total)).padStart(6)}%  ${how}`,
      );
    }
    console.log("\nTop failure reasons");
    for (const [store, values] of Object.entries(stores).sort()) {
      const top = Object.entries(values.reasons)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3);
      for (const [reason, count] of top)
        console.log(
          `  ${store.padEnd(11)} ${String(count).padStart(4)}×  ${reason}`,
        );
    }
  } finally {
    await db.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
