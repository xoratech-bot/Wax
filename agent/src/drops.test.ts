import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestPair, payoutUsdc, readCounts, shouldAttest, staleAttestations, unneededAttestations, type Attestation, type Policy, type Read } from './drops.js';

const DAY = 86_400;
const T0 = 1_800_000_000;

const policy = (over: Partial<Policy> = {}): Policy => ({
  pubkey: 'pol',
  purchasePrice: 3499, // $34.99
  startTs: T0,
  expiryTs: T0 + 30 * DAY,
  gapSecs: DAY,
  capCents: 500,
  seller: null,
  ...over,
});
let n = 0;
const att = (price: number, observedTs: number, usable = true): Attestation => ({ pubkey: `att${n++}`, price, observedTs, usable });
const read = (price: number, observedTs: number, over: Partial<Read> = {}): Read => ({ price, observedTs, inStock: true, seller: null, ...over });

test('payout converts USD cents to micro-USDC and caps the payout', () => {
  assert.equal(payoutUsdc(policy(), 3400), 990_000); // 99 cents
  assert.equal(payoutUsdc(policy(), 1000), 5_000_000); // capped at $5
  assert.equal(payoutUsdc(policy(), 3499), 0);
});

test('bestPair needs the gap, both prices below purchase, both inside the window', () => {
  const p = policy();
  assert.equal(bestPair(p, [att(3000, T0 + 10), att(3000, T0 + 10 + DAY - 1)]), null, 'gap 1s short');
  assert.equal(bestPair(p, [att(3000, T0 - 5), att(3000, T0 + DAY)]), null, 'a before the policy started');
  assert.equal(bestPair(p, [att(3000, T0 + 10), att(3500, T0 + 10 + DAY)]), null, 'b not below purchase');
  assert.equal(bestPair(p, [att(3000, T0 + 10, false), att(3000, T0 + 10 + DAY)]), null, 'old agent key');
  const pair = bestPair(p, [att(3000, T0 + 10), att(3100, T0 + 10 + DAY)]);
  assert.ok(pair);
  assert.equal(pair.payoutUsdc, payoutUsdc(p, 3100), 'pays on the higher of the two');
});

test('bestPair picks the pair that pays most', () => {
  const p = policy();
  const a = att(3300, T0 + 10);
  const b = att(3200, T0 + 10 + DAY);
  const c = att(3000, T0 + 10 + 2 * DAY);
  const pair = bestPair(p, [a, b, c])!;
  assert.deepEqual([pair.a.pubkey, pair.b.pubkey], [b.pubkey, c.pubkey]);
});

test('a recovery makes earlier below-price attestations stale', () => {
  const p = policy();
  const a = att(3000, T0 + 10);
  assert.deepEqual(staleAttestations(read(3499, T0 + 100), [p], [a]), [a], 'back at the purchase price');
  assert.deepEqual(staleAttestations(read(3200, T0 + 100), [p], [a]), [], 'still below');
  // Two policies: the read is above the cheaper one's purchase price, so the attestation that was
  // below it can't be paired across this read any more.
  const cheap = policy({ pubkey: 'cheap', purchasePrice: 3100 });
  assert.deepEqual(staleAttestations(read(3200, T0 + 100), [p, cheap], [a]), [a]);
});

test('attest only to start or complete a pair', () => {
  const p = policy();
  assert.equal(shouldAttest(read(3499, T0 + 10), [p], []).attest, false, 'not below');
  assert.equal(shouldAttest(read(3000, T0 + 10), [p], []).attest, true, 'first one');
  const a = att(3000, T0 + 10);
  assert.equal(shouldAttest(read(3000, T0 + 3600), [p], [a]).attest, false, 'gap not reached');
  assert.equal(shouldAttest(read(3050, T0 + 10 + DAY), [p], [a]).attest, true, 'completes the pair');
});

test('the demo policy (60 s gap) gets its pair a minute apart', () => {
  const p = policy({ gapSecs: 60 });
  const a = att(3000, T0 + 10);
  assert.equal(shouldAttest(read(3000, T0 + 40), [p], [a]).attest, false);
  assert.equal(shouldAttest(read(3000, T0 + 70), [p], [a]).attest, true);
  assert.ok(bestPair(p, [a, att(3000, T0 + 70)]));
});

test('out of stock or another seller: no attestation', () => {
  const p = policy({ seller: 'Aurora' });
  assert.equal(readCounts(read(3000, T0 + 10, { inStock: false }), p), false);
  assert.equal(readCounts(read(3000, T0 + 10, { seller: 'Another Seller' }), p), false);
  assert.equal(readCounts(read(3000, T0 + 10, { seller: 'aurora ' }), p), true);
  assert.equal(readCounts(read(3000, T0 + 10, { seller: null }), p), true, 'page names no seller');
  assert.equal(shouldAttest(read(3000, T0 + 10, { inStock: false }), [p], []).attest, false);
});

test('attestations no active policy can use are closed', () => {
  const p = policy();
  const inside = att(3000, T0 + 10);
  const before = att(3000, T0 - 10);
  const above = att(3600, T0 + 20);
  assert.deepEqual(unneededAttestations([p], [inside, before, above]), [before, above]);
  assert.deepEqual(unneededAttestations([], [inside]), [inside], 'no active policy left');
});

test('watcher backs off when the RPC fails: 60 s, then doubling, at most 10 min', async () => {
  const { watchDelaySecs } = await import('./watch.js');
  assert.deepEqual([0, 1, 2, 3, 4, 10].map(watchDelaySecs), [60, 120, 240, 480, 600, 600]);
});
