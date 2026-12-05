// Drop-rate analysis (TEAM_PLAN Wed 25): "if someone had bought this product at that moment,
// would Wax have paid, and how much?" It replays the collected prices through the same
// rules the agent pays out with (drops.ts), so the numbers match what the system would do.
import { bestPair, readCounts, shouldAttest, staleAttestations, type Attestation, type Policy, type Read } from './drops.js';

export const DAY = 86_400;

export type Obs = { ts: number; price: number }; // unix seconds, USD cents

export type Outcome = {
  paid: boolean;
  payoutCents: number; // uncapped: purchase price − the higher of the two attested prices
  payoutUsdc: number; // capped, as the program pays (micro-USDC)
  paidAfterSecs: number | null;
  naiveDip: boolean; // a read below the purchase price at all (what a naive refund would pay on)
  stillDown: boolean; // not paid, and the last read in the horizon is still below the purchase price
};

/**
 * Replays the reads after a purchase at `start` (price `price`) up to `start + horizonSecs`,
 * the way the drop watcher would: attest to start or complete a pair, close on recovery, claim
 * when a pair exists. The reads must be sorted by time.
 */
export function simulatePurchase(
  reads: Obs[],
  start: number,
  price: number,
  horizonSecs: number,
  opts: { gapSecs?: number; capCents?: number } = {},
): Outcome {
  const policy: Policy = {
    pubkey: 'sim',
    purchasePrice: price,
    startTs: start,
    expiryTs: start + 30 * DAY,
    gapSecs: opts.gapSecs ?? DAY,
    capCents: opts.capCents ?? 500,
    seller: null,
  };
  let atts: Attestation[] = [];
  let naiveDip = false;
  let lastPrice: number | null = null;
  for (const o of reads) {
    if (o.ts <= start || o.ts > start + horizonSecs) continue;
    if (o.price < price) naiveDip = true;
    lastPrice = o.price;
    const read: Read = { price: o.price, observedTs: o.ts, inStock: true, seller: null };
    if (!readCounts(read, policy)) continue;
    const stale = new Set(staleAttestations(read, [policy], atts));
    atts = atts.filter((a) => !stale.has(a));
    if (shouldAttest(read, [policy], atts).attest) atts.push({ pubkey: String(o.ts), price: o.price, observedTs: o.ts, usable: true });
    const pair = bestPair(policy, atts);
    if (pair) {
      return {
        paid: true,
        payoutCents: price - Math.max(pair.a.price, pair.b.price),
        payoutUsdc: pair.payoutUsdc,
        paidAfterSecs: o.ts - start,
        naiveDip,
        stillDown: false,
      };
    }
  }
  return { paid: false, payoutCents: 0, payoutUsdc: 0, paidAfterSecs: null, naiveDip, stillDown: lastPrice !== null && lastPrice < price };
}

/** Mean and a 95% bootstrap interval over products (each product counts once). */
export function bootstrapMean(values: number[], rounds = 2000, seed = 1): { mean: number; lo: number; hi: number } {
  if (values.length === 0) return { mean: NaN, lo: NaN, hi: NaN };
  let s = seed;
  const rand = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648); // deterministic
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const means: number[] = [];
  for (let r = 0; r < rounds; r++) {
    const sample = values.map(() => values[Math.floor(rand() * values.length)]);
    means.push(mean(sample));
  }
  means.sort((a, b) => a - b);
  return { mean: mean(values), lo: means[Math.floor(rounds * 0.025)], hi: means[Math.floor(rounds * 0.975)] };
}
