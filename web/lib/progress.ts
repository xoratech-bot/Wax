// Where a protected purchase stands between a price drop and its payout. Pure functions,
// tested with `npm test`; the data comes from loadItems (lib/items.ts).
//
// The agent pays when it has seen the lower price twice, at least the policy's gap apart
// (docs/INTERFACES.md section 4). An open attestation below the purchase price is the first
// sighting; it is closed again if the price recovers.

/** A lower price the agent recorded on-chain, and when the payout is due if it holds. */
export type Drop = { price: number; seenAt: string; payableAt: string | null };
/** A payout: micro-USDC, the claim transaction when we know it, and when it was paid. */
export type Payout = { amountUsdc: number; tx: string | null; paidAt: string | null };

export type OpenAttestation = { productId: string; price: number; observedAt: string };
export type ClaimRow = { policyId: string; amountUsdc: number; tx: string | null; status: string; createdAt: string };
export type ChainPolicy = { gapSecs: number; status: "active" | "paid" | "expired"; payoutUsdc: number };
export type DropSubject = {
  status: string;
  productId: string | null;
  purchasePrice: number;
  startsAt: string | null;
  expiresAt: string | null;
};

const POLL_MS = 30_000;
const POLL_CONFIRMING_MS = 10_000;

/** The earliest open attestation that could start a claim for this policy, or null. */
export function findDrop(p: DropSubject, atts: OpenAttestation[], gapSecs: number | null): Drop | null {
  if (p.status !== "active" || !p.productId || !p.startsAt) return null;
  const start = Date.parse(p.startsAt);
  const end = p.expiresAt ? Date.parse(p.expiresAt) : Infinity;
  const first = atts
    .filter((a) => {
      const t = Date.parse(a.observedAt);
      return a.productId === p.productId && a.price < p.purchasePrice && t > start && t <= end;
    })
    .sort((a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt))[0];
  if (!first) return null;
  const payableAt =
    gapSecs === null ? null : new Date(Date.parse(first.observedAt) + gapSecs * 1000).toISOString();
  return { price: first.price, seenAt: first.observedAt, payableAt };
}

/** What was paid: a confirmed claim row, else the policy's payout if the chain says it's paid. */
export function findPayout(claim: ClaimRow | undefined, chain: ChainPolicy | undefined): Payout | null {
  if (claim?.status === "confirmed") {
    return { amountUsdc: claim.amountUsdc, tx: claim.tx, paidAt: claim.createdAt };
  }
  if (chain?.status === "paid") return { amountUsdc: chain.payoutUsdc, tx: null, paidAt: null };
  return null;
}

/**
 * Lowest of the readings taken at or after the purchase; `fallback` when there are none.
 * The reading kept from before the purchase only starts the chart line: it isn't a drop.
 */
export function lowestSince(
  prices: { price: number; at: string }[],
  purchasedAt: string,
  fallback: number,
): number {
  const bought = Date.parse(purchasedAt);
  const after = prices.filter((p) => Date.parse(p.at) >= bought).map((p) => p.price);
  return after.length ? Math.min(...after) : fallback;
}

/** Check more often while a drop is being confirmed, so the payout shows up quickly. */
export const refreshDelay = (items: { drop: Drop | null }[]) =>
  items.some((i) => i.drop) ? POLL_CONFIRMING_MS : POLL_MS;
