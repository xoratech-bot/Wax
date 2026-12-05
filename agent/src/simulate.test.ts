import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DAY, bootstrapMean, simulatePurchase, type Obs } from './simulate.js';

const H = 3600;
const T0 = 1_800_000_000;
const P = 10_000; // $100.00

test('a dip seen 23 h apart does not pay; 25 h apart pays', () => {
  const short: Obs[] = [{ ts: T0 + H, price: 9_000 }, { ts: T0 + 24 * H, price: 9_000 }, { ts: T0 + 30 * H, price: P }];
  assert.equal(simulatePurchase(short, T0, P, 5 * DAY).paid, false);
  const long: Obs[] = [{ ts: T0 + H, price: 9_000 }, { ts: T0 + 26 * H, price: 9_000 }];
  const r = simulatePurchase(long, T0, P, 5 * DAY);
  assert.equal(r.paid, true);
  assert.equal(r.payoutCents, 1_000);
  assert.equal(r.payoutUsdc, 5_000_000); // capped at $5
  assert.equal(r.paidAfterSecs, 26 * H);
});

test('a recovery between the two dips resets the pair (night prices never pay)', () => {
  // Cheaper every night, back every morning: a naive refund pays, the 24 h rule doesn't.
  const nights: Obs[] = [];
  for (let d = 0; d < 5; d++) nights.push({ ts: T0 + d * DAY + 3 * H, price: 8_500 }, { ts: T0 + d * DAY + 11 * H, price: P });
  const r = simulatePurchase(nights, T0, P, 5 * DAY);
  assert.equal(r.paid, false);
  assert.equal(r.naiveDip, true);
  assert.equal(r.stillDown, false, 'bounced back');
});

test('a dip that has not lasted 24 h by the end of the data is "still down", not "bounced back"', () => {
  const r = simulatePurchase([{ ts: T0 + H, price: 9_000 }, { ts: T0 + 20 * H, price: 9_000 }], T0, P, DAY);
  assert.deepEqual([r.paid, r.naiveDip, r.stillDown], [false, true, true]);
});

test('pays on the higher of the two prices, capped at 5 USDC ($5)', () => {
  const reads: Obs[] = [{ ts: T0 + H, price: 5_000 }, { ts: T0 + 26 * H, price: 6_000 }];
  const r = simulatePurchase(reads, T0, P, 5 * DAY);
  assert.equal(r.payoutCents, 4_000);
  assert.equal(r.payoutUsdc, 5_000_000);
});

test('reads after the horizon or before the purchase are ignored', () => {
  const reads: Obs[] = [{ ts: T0 - H, price: 5_000 }, { ts: T0 + H, price: 9_000 }, { ts: T0 + 3 * DAY, price: 9_000 }];
  assert.equal(simulatePurchase(reads, T0, P, 2 * DAY).paid, false);
  assert.equal(simulatePurchase(reads, T0, P, 4 * DAY).paid, true);
});

test('bootstrap interval brackets the mean and is deterministic', () => {
  const v = [0, 0, 0, 1, 1, 0, 1, 0, 0, 0];
  const a = bootstrapMean(v);
  assert.equal(a.mean, 0.3);
  assert.ok(a.lo <= 0.3 && a.hi >= 0.3 && a.lo >= 0 && a.hi <= 1);
  assert.deepEqual(bootstrapMean(v), a);
});
