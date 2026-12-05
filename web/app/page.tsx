import { loadPool } from "@/lib/pool";
import { PROGRAM_ID } from "@/lib/solana";
import Landing, { type PoolStats } from "./Landing";
import MoneyBackground from "./MoneyBackground";
import { getLang } from "./i18n";

const STATS_CACHE_MS = 60_000;
const STATS_TIMEOUT_MS = 4_000;
let cached: { at: number; stats: PoolStats | null } | null = null;

/**
 * Live pool numbers for the front page. Cached for a minute per server instance, and never
 * allowed to hold the page up: if devnet is slow or down, the page shows without them.
 */
async function poolStats(): Promise<PoolStats | null> {
  if (!PROGRAM_ID) return null;
  if (cached && Date.now() - cached.at < STATS_CACHE_MS) return cached.stats;
  const read = loadPool()
    .then(({ pool, policies }) => ({
      reserves: pool.reserves,
      active: policies.filter((p) => p.status === "active").length,
      totalPaid: pool.totalPaid,
    }))
    .catch((e) => {
      console.warn("front page pool stats", e);
      return null;
    });
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), STATS_TIMEOUT_MS));
  const stats = await Promise.race([read, timeout]);
  cached = { at: Date.now(), stats };
  return stats;
}

export default async function Home() {
  const [lang, stats] = await Promise.all([getLang(), poolStats()]);
  return (
    <>
      {/* The drifting money diffs stay behind the hero, not the whole scroll. */}
      <div className="home-backdrop" aria-hidden="true">
        <MoneyBackground />
      </div>
      {/* key: a new cookie value means a fresh render in that language */}
      <Landing key={lang} initialLang={lang} stats={stats} programId={PROGRAM_ID?.toBase58() ?? null} />
    </>
  );
}
