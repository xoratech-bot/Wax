// Policy worker decisions (docs/INTERFACES.md §5): given one pending policy request, check the
// store page and either create the on-chain policy or reject the request with a reason.
// Everything with side effects (fetching, the chain) is passed in, so this file is easy to test.
import type { PublicKey } from '@solana/web3.js';
import type { PolicyState, PoolState } from './chain.js';
import { exposureAllows, parsePubkey, programErrorName } from './chain.js';
import { normalizeUrl, productHash } from './normalize.js';
import { storeForUrl } from './stores.js';
import type { PriceSource } from './sink.js';

export type PolicyRequest = {
  id: string;
  user_id: string;
  store: string;
  product_url: string;
  product_hash: string;
  order_ref_hash: string;
  claimed_price: number; // USD cents
  currency: string;
  purchased_at: string;
  wallet_address: string;
};

export type RejectReason = 'price_mismatch' | 'exposure_limit' | 'fetch_failed' | 'not_a_product_page' | 'already_protected' | 'internal_error';

/** A deterministic USD price read of the product page. The LLM is never used here (§4). */
export type PriceRead =
  | { ok: true; price: number; currency: 'USD'; source: Exclude<PriceSource, 'llm'>; title: string | null; inStock: boolean | null; seller: string | null }
  | { ok: false; kind: 'gone' | 'unreachable' | 'no_price'; detail: string };

export type Outcome =
  | { kind: 'accepted'; observedPrice: number; sourcePriceObserved: number | null; purchasePriceUsdCents: bigint; policyPubkey: string; txSignature: string | null; policy: PolicyState; recovered: boolean; read?: PriceRead }
  | { kind: 'rejected'; reason: RejectReason; observedPrice?: number; detail: string; read?: PriceRead }
  | { kind: 'retry'; reason: RejectReason; detail: string; read?: PriceRead }; // transient: stays pending

export type Deps = {
  readPrice(url: string): Promise<PriceRead>;
  chain: {
    agentKey: PublicKey;
    policyPda(orderRefHashHex: string): PublicKey;
    policy(orderRefHashHex: string): Promise<PolicyState | null>;
    pool(): Promise<PoolState>;
    createPolicy(a: { user: PublicKey; productHashHex: string; orderRefHashHex: string; purchasePriceUsdCents: bigint }): Promise<string>;
    firstSignature(address: PublicKey): Promise<string | null>;
  };
};

export const PRICE_TOLERANCE_PCT = 2;

/** |observed − claimed| ≤ 2% of the claimed price, in integer math. */
export function priceMatches(claimed: number, observed: number): boolean {
  return Math.abs(observed - claimed) * 100 <= claimed * PRICE_TOLERANCE_PCT;
}

const reject = (reason: RejectReason, detail: string, extra: Partial<Extract<Outcome, { kind: 'rejected' }>> = {}): Outcome => ({ kind: 'rejected', reason, detail, ...extra });

export async function decide(req: PolicyRequest, deps: Deps): Promise<Outcome> {
  const { chain } = deps;

  // 1. Sanity checks on what the API stored. These should never fail.
  const user = parsePubkey(req.wallet_address);
  if (!user) return reject('internal_error', 'wallet_address is not a valid public key');
  const url = normalizeUrl(req.product_url);
  if (productHash(url) !== req.product_hash) return reject('internal_error', 'product_hash does not match product_url');
  if (storeForUrl(url) !== req.store) return reject('internal_error', `store ${req.store} does not match the URL`);
  if (req.currency !== 'USD') return reject('internal_error', `unsupported currency ${req.currency}`);

  // 2. A policy for this order already on-chain: ours from an earlier run that crashed before
  //    updating PostgreSQL (finish it), or a different one (reject).
  const existing = await chain.policy(req.order_ref_hash);
  if (existing) {
    if (existing.user.equals(user) && existing.productHash.toString('hex') === req.product_hash) {
      const pda = chain.policyPda(req.order_ref_hash);
      return {
        kind: 'accepted',
        observedPrice: req.claimed_price,
        sourcePriceObserved: null,
        purchasePriceUsdCents: existing.purchasePrice,
        policyPubkey: pda.toBase58(),
        txSignature: await chain.firstSignature(pda),
        policy: existing,
        recovered: true,
      };
    }
    return reject('already_protected', 'a policy for this order already exists');
  }

  // 3. Read the store's price now. Only deterministic JSON-LD reads count.
  const read = await deps.readPrice(url);
  if (!read.ok) {
    if (read.kind === 'gone') return reject('not_a_product_page', read.detail, { read });
    if (read.kind === 'unreachable') return { kind: 'retry', reason: 'fetch_failed', detail: read.detail, read };
    return reject('fetch_failed', read.detail, { read });
  }
  if (read.currency !== req.currency) return reject('price_mismatch', `page currency ${read.currency}`, { observedPrice: read.price, read });
  if (!priceMatches(req.claimed_price, read.price)) {
    return reject('price_mismatch', `claimed ${req.claimed_price}, page shows ${read.price}`, { observedPrice: read.price, read });
  }
  const purchasePriceUsdCents = read.price;

  // 4. Exposure limit, checked before sending so we don't pay fees for a certain failure.
  const pool = await chain.pool();
  if (!pool.agent.equals(chain.agentKey)) return { kind: 'retry', reason: 'internal_error', detail: 'pool.agent is not this agent key', read };
  if (!exposureAllows(pool)) return reject('exposure_limit', 'pool exposure limit reached', { observedPrice: read.price, read });

  // 5. Create the policy with the price we observed, not the user's number.
  try {
    const txSignature = await chain.createPolicy({ user, productHashHex: req.product_hash, orderRefHashHex: req.order_ref_hash, purchasePriceUsdCents: BigInt(purchasePriceUsdCents) });
    const policy = await chain.policy(req.order_ref_hash);
    if (!policy) return { kind: 'retry', reason: 'internal_error', detail: `sent ${txSignature} but the policy account is not visible yet`, read };
    return { kind: 'accepted', observedPrice: read.price, sourcePriceObserved: read.price, purchasePriceUsdCents: BigInt(purchasePriceUsdCents), policyPubkey: chain.policyPda(req.order_ref_hash).toBase58(), txSignature, policy, recovered: false, read };
  } catch (e) {
    const name = programErrorName(e);
    if (name === 'ExposureLimit') return reject('exposure_limit', 'pool exposure limit reached', { observedPrice: read.price, read });
    if (name) return reject('internal_error', `create_policy failed: ${name}`, { observedPrice: read.price, read });
    // No program error: network trouble, a timeout (the tx may still land), or "already in use".
    // Retrying is safe: step 2 picks up a policy that did get created.
    return { kind: 'retry', reason: 'internal_error', detail: `create_policy: ${(e as Error).message.slice(0, 200)}`, read };
  }
}
