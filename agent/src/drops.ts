// Drop detector (docs/INTERFACES.md §4): from a fresh, deterministic price read and the product's
// on-chain policies and attestations, decide what the agent does next. Pure functions, no I/O.
//
// The program pays a policy when two agent attestations at least `gap` seconds apart both show a
// price below the purchase price. It can't see what happened between them, so the agent:
//   1. claims as soon as a valid pair exists (best pair = lowest higher-price),
//   2. closes attestations that a price recovery made stale, before adding new ones,
//   3. submits a new attestation only when it starts a pair or completes one (not on every read),
//   4. closes attestations no active policy can use, to get the rent back.

export type Attestation = {
  pubkey: string;
  price: number; // USD cents
  observedTs: number; // unix seconds
  usable: boolean; // signed by the current pool agent
};

export type Policy = {
  pubkey: string;
  purchasePrice: number; // USD cents
  startTs: number;
  expiryTs: number;
  gapSecs: number;
  capCents: number; // USD cents
  seller: string | null; // seller seen when the policy was created, if the page names one
};

/** A deterministic read (JSON-LD or store selector). LLM reads never get here. */
export type Read = { price: number; observedTs: number; inStock: boolean | null; seller: string | null };

export type Pair = { a: Attestation; b: Attestation; payoutUsdc: number };

/** Converts USD cents to micro-USDC at 10,000 micro-USDC per cent, capped in cents. */
export function payoutUsdc(policy: Policy, attestedPrice: number): number {
  const diff = policy.purchasePrice - attestedPrice;
  if (diff <= 0) return 0;
  return Math.min(diff, policy.capCents) * 10_000;
}

/** Can this attestation be one half of a claim for this policy? */
function fits(att: Attestation, p: Policy): boolean {
  return att.usable && att.price < p.purchasePrice && att.observedTs > p.startTs && att.observedTs <= p.expiryTs;
}

/** The pair the program would accept that pays the most, or null. */
export function bestPair(policy: Policy, atts: Attestation[]): Pair | null {
  const ok = atts.filter((x) => fits(x, policy)).sort((x, y) => x.observedTs - y.observedTs);
  let best: Pair | null = null;
  for (let i = 0; i < ok.length; i++) {
    for (let j = i + 1; j < ok.length; j++) {
      const a = ok[i];
      const b = ok[j];
      if (b.observedTs - a.observedTs < policy.gapSecs) continue;
      const pay = payoutUsdc(policy, Math.max(a.price, b.price));
      if (pay > 0 && (!best || pay > best.payoutUsdc)) best = { a, b, payoutUsdc: pay };
    }
  }
  return best;
}

/** Does this read count for this policy? Out-of-stock pages and a different seller don't. */
export function readCounts(read: Read, p: Policy): boolean {
  if (read.inStock === false) return false;
  if (p.seller && read.seller && read.seller.trim().toLowerCase() !== p.seller.trim().toLowerCase()) return false;
  return true;
}

/**
 * Attestations a price recovery made stale: the read is at or above some active policy's
 * purchase price that the attestation was below. Pairing it with a later one would claim a drop
 * that didn't hold for the whole gap. (A recovery can't be hidden by a different seller or an
 * out-of-stock page, so every read counts here, but only deterministic reads reach this code.)
 */
export function staleAttestations(read: Read, policies: Policy[], atts: Attestation[]): Attestation[] {
  return atts.filter(
    (x) => x.observedTs < read.observedTs && policies.some((p) => x.price < p.purchasePrice && p.purchasePrice <= read.price),
  );
}

/** Attestations that no active policy can use any more (paid, expired, or outside every window). */
export function unneededAttestations(policies: Policy[], atts: Attestation[]): Attestation[] {
  return atts.filter((x) => !policies.some((p) => fits(x, p)));
}

/**
 * Should this read become a new attestation? Only if it's below the purchase price of an active
 * policy it counts for, and it either starts a pair (no usable attestation yet) or is at least the
 * shortest gap after the latest one (completes a pair, or the next one if the first pair is short).
 */
export function shouldAttest(read: Read, policies: Policy[], atts: Attestation[]): { attest: boolean; why: string } {
  const wanting = policies.filter(
    (p) => readCounts(read, p) && read.price < p.purchasePrice && read.observedTs > p.startTs && read.observedTs <= p.expiryTs,
  );
  if (wanting.length === 0) return { attest: false, why: 'not below any active policy' };
  const usable = atts.filter((x) => wanting.some((p) => fits(x, p)));
  if (usable.length === 0) return { attest: true, why: 'first below-price attestation' };
  const latest = Math.max(...usable.map((x) => x.observedTs));
  const gap = Math.min(...wanting.map((p) => p.gapSecs));
  if (read.observedTs - latest >= gap) return { attest: true, why: `${read.observedTs - latest}s after the last one (gap ${gap}s)` };
  return { attest: false, why: `waiting for the ${gap}s gap (${read.observedTs - latest}s so far)` };
}
