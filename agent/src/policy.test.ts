import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair, PublicKey } from '@solana/web3.js';
import { decide, priceMatches, type Deps, type PolicyRequest, type PriceRead } from './policy.js';
import type { PolicyState, PoolState } from './chain.js';
import { normalizeUrl, productHash } from './normalize.js';

const agentKey = Keypair.generate().publicKey;
const wallet = Keypair.generate().publicKey;
const url = normalizeUrl('https://demo.wax.pages.dev/products/everyday-backpack');
const orderHash = 'ab'.repeat(32);

const request = (over: Partial<PolicyRequest> = {}): PolicyRequest => ({
  id: 'req-1',
  user_id: 'user-1',
  store: 'demo',
  product_url: url,
  product_hash: productHash(url),
  order_ref_hash: orderHash,
  claimed_price: 76499,
  currency: 'USD',
  purchased_at: '2026-11-18T10:00:00Z',
  wallet_address: wallet.toBase58(),
  ...over,
});

const pagePrice = (price: number): PriceRead => ({ ok: true, price, currency: 'USD', source: 'jsonld', title: 'Everyday Backpack', inStock: null, seller: null });
const pool = (over: Partial<PoolState> = {}): PoolState => ({ agent: agentKey, usdcMint: agentKey, vault: agentKey, claimGraceSecs: 0, capCents: 500n, proportionalCapEnabled: false, reserves: 500_000_000n, totalShares: 500_000_000n, outstandingExposure: 0n, maxExposureRatioBps: 5000, ...over });
const policyState = (over: Partial<PolicyState> = {}): PolicyState => ({
  user: wallet,
  productHash: Buffer.from(productHash(url), 'hex'),
  orderRefHash: Buffer.from(orderHash, 'hex'),
  purchasePrice: 76499n,
  capCents: 500n,
  startTs: 1_800_000_000,
  expiryTs: 1_802_592_000,
  ...over,
});

/** Fake chain + page. `onChain` is the policy account (null until createPolicy runs). */
function deps(opts: { read?: PriceRead; pool?: PoolState; onChain?: PolicyState | null; createError?: unknown } = {}) {
  let onChain = opts.onChain ?? null;
  const sent: { purchasePriceUsdCents: bigint; user: PublicKey }[] = [];
  const d: Deps = {
    readPrice: async () => opts.read ?? pagePrice(76499),
    chain: {
      agentKey,
      policyPda: () => new PublicKey('11111111111111111111111111111112'),
      policy: async () => onChain,
      pool: async () => opts.pool ?? pool(),
      createPolicy: async (a) => {
        if (opts.createError) throw opts.createError;
        sent.push(a);
        onChain = policyState({ purchasePrice: a.purchasePriceUsdCents });
        return 'sig-new';
      },
      firstSignature: async () => 'sig-old',
    },
  };
  return { d, sent };
}

test('priceMatches: ±2% of the claimed price, inclusive', () => {
  assert.equal(priceMatches(100000, 102000), true);
  assert.equal(priceMatches(100000, 98000), true);
  assert.equal(priceMatches(100000, 102001), false);
  assert.equal(priceMatches(100000, 97999), false);
});

test('accepts and creates the policy with the observed price, not the claimed one', async () => {
  const { d, sent } = deps({ read: pagePrice(76000) }); // 0.65% below the claim
  const out = await decide(request(), d);
  assert.equal(out.kind, 'accepted');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].purchasePriceUsdCents, 76000n);
  assert.ok(sent[0].user.equals(wallet));
  if (out.kind === 'accepted') {
    assert.equal(out.observedPrice, 76000);
    assert.equal(out.purchasePriceUsdCents, 76000n);
    assert.equal(out.txSignature, 'sig-new');
    assert.equal(out.recovered, false);
  }
});

test('rejects a price more than 2% off, without sending anything', async () => {
  const { d, sent } = deps({ read: pagePrice(68849) });
  const out = await decide(request(), d);
  assert.deepEqual([out.kind, out.kind === 'rejected' && out.reason, out.kind === 'rejected' && out.observedPrice], ['rejected', 'price_mismatch', 68849]);
  assert.equal(sent.length, 0);
});

test('rejects when the pool exposure limit is full', async () => {
  // 250 USDC allowed (50% of 500); 248 already out + 5 cap breaks it.
  const { d, sent } = deps({ pool: pool({ outstandingExposure: 248_000_000n }) });
  const out = await decide(request(), d);
  assert.equal(out.kind === 'rejected' && out.reason, 'exposure_limit');
  assert.equal(sent.length, 0);
});

test('maps the on-chain ExposureLimit error to exposure_limit', async () => {
  const { d } = deps({ createError: { error: { errorCode: { code: 'ExposureLimit' } }, message: 'x' } });
  const out = await decide(request(), d);
  assert.equal(out.kind === 'rejected' && out.reason, 'exposure_limit');
});

test('a network error while sending is retried, not rejected', async () => {
  const { d } = deps({ createError: new Error('fetch failed') });
  const out = await decide(request(), d);
  assert.equal(out.kind, 'retry');
});

test('recovers a policy we created before a crash, without sending again', async () => {
  const { d, sent } = deps({ onChain: policyState({ purchasePrice: 76000n }) });
  const out = await decide(request(), d);
  assert.equal(out.kind, 'accepted');
  assert.equal(sent.length, 0);
  if (out.kind === 'accepted') {
    assert.equal(out.recovered, true);
    assert.equal(out.observedPrice, 76499);
    assert.equal(out.purchasePriceUsdCents, 76000n);
    assert.equal(out.txSignature, 'sig-old');
  }
});

test('an existing policy for another wallet means already_protected', async () => {
  const { d, sent } = deps({ onChain: policyState({ user: Keypair.generate().publicKey }) });
  const out = await decide(request(), d);
  assert.equal(out.kind === 'rejected' && out.reason, 'already_protected');
  assert.equal(sent.length, 0);
});

test('store unreachable is retried; a 404 page and a page without a price are rejected', async () => {
  assert.equal((await decide(request(), deps({ read: { ok: false, kind: 'unreachable', detail: 'HTTP 503' } }).d)).kind, 'retry');
  const gone = await decide(request(), deps({ read: { ok: false, kind: 'gone', detail: 'HTTP 404' } }).d);
  assert.equal(gone.kind === 'rejected' && gone.reason, 'not_a_product_page');
  const noPrice = await decide(request(), deps({ read: { ok: false, kind: 'no_price', detail: 'none' } }).d);
  assert.equal(noPrice.kind === 'rejected' && noPrice.reason, 'fetch_failed');
});

test('inconsistent request rows are rejected as internal_error', async () => {
  for (const bad of [{ wallet_address: 'not-a-key' }, { product_hash: 'cd'.repeat(32) }, { store: 'other' }, { currency: 'EUR' }]) {
    const { d, sent } = deps();
    const out = await decide(request(bad), d);
    assert.equal(out.kind === 'rejected' && out.reason, 'internal_error', JSON.stringify(bad));
    assert.equal(sent.length, 0);
  }
});

test('does not sign if the pool expects a different agent key', async () => {
  const { d, sent } = deps({ pool: pool({ agent: Keypair.generate().publicKey }) });
  assert.equal((await decide(request(), d)).kind, 'retry');
  assert.equal(sent.length, 0);
});
