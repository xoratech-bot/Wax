// Run with `npm test` (node --test; Node 24 strips the types).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  findDrop,
  findPayout,
  lowestSince,
  refreshDelay,
  type ClaimRow,
  type OpenAttestation,
} from "./progress.ts";

const policy = {
  status: "active",
  productId: "p1",
  purchasePrice: 349_900,
  startsAt: "2026-11-19T10:00:00.000Z",
  expiresAt: "2026-12-19T10:00:00.000Z",
};
const att = (price: number, observedAt: string, productId = "p1"): OpenAttestation => ({ productId, price, observedAt });

test("findDrop picks the earliest low attestation since the policy started", () => {
  const drop = findDrop(
    policy,
    [att(299_900, "2026-11-19T10:05:00.000Z"), att(289_900, "2026-11-19T10:02:00.000Z")],
    60,
  );
  assert.deepEqual(drop, {
    price: 289_900,
    seenAt: "2026-11-19T10:02:00.000Z",
    payableAt: "2026-11-19T10:03:00.000Z",
  });
});

test("findDrop ignores prices at the purchase price, other products and times outside the window", () => {
  const drop = findDrop(
    policy,
    [
      att(349_900, "2026-11-19T10:01:00.000Z"), // not lower
      att(199_900, "2026-11-19T10:00:00.000Z"), // exactly at start
      att(199_900, "2026-11-18T09:00:00.000Z"), // before the policy, even though cheaper
      att(199_900, "2026-12-20T10:00:00.000Z"), // after expiry
      att(199_900, "2026-11-19T10:01:00.000Z", "p2"), // another product
    ],
    60,
  );
  assert.equal(drop, null);
});

test("findDrop compares times, not strings", () => {
  const drop = findDrop(policy, [att(299_900, "2026-11-19T10:00:01+00:00")], 60);
  assert.equal(drop?.seenAt, "2026-11-19T10:00:01+00:00");
  assert.equal(drop?.payableAt, "2026-11-19T10:01:01.000Z");
});

test("findDrop only applies to active policies with a product and a start", () => {
  const atts = [att(299_900, "2026-11-19T10:05:00.000Z")];
  assert.equal(findDrop({ ...policy, status: "paid" }, atts, 60), null);
  assert.equal(findDrop({ ...policy, productId: null }, atts, 60), null);
  assert.equal(findDrop({ ...policy, startsAt: null }, atts, 60), null);
});

test("findDrop leaves the due time empty when the gap is unknown", () => {
  const drop = findDrop(policy, [att(299_900, "2026-11-19T10:05:00.000Z")], null);
  assert.equal(drop?.payableAt, null);
  assert.equal(drop?.price, 299_900);
});

const claim = (status: string): ClaimRow => ({
  policyId: "pol1",
  amountUsdc: 5_000_000,
  tx: "sig1",
  status,
  createdAt: "2026-11-19T10:04:00+00:00",
});

test("findPayout uses a confirmed claim row", () => {
  assert.deepEqual(findPayout(claim("confirmed"), undefined), {
    amountUsdc: 5_000_000,
    tx: "sig1",
    paidAt: "2026-11-19T10:04:00+00:00",
  });
});

test("findPayout falls back to the paid policy on-chain when there's no confirmed claim", () => {
  const chain = { gapSecs: 60, status: "paid" as const, payoutUsdc: 4_166_666 };
  assert.deepEqual(findPayout(claim("pending"), chain), { amountUsdc: 4_166_666, tx: null, paidAt: null });
  assert.deepEqual(findPayout(undefined, chain), { amountUsdc: 4_166_666, tx: null, paidAt: null });
});

test("findPayout shows nothing unless a confirmed claim or the chain says paid", () => {
  const active = { gapSecs: 60, status: "active" as const, payoutUsdc: 0 };
  assert.equal(findPayout(claim("pending"), active), null);
  assert.equal(findPayout(claim("failed"), undefined), null);
  assert.equal(findPayout(undefined, undefined), null);
});

test("refreshDelay checks every 10 s while a drop is being confirmed", () => {
  assert.equal(refreshDelay([]), 30_000);
  assert.equal(refreshDelay([{ drop: null }]), 30_000);
  assert.equal(refreshDelay([{ drop: null }, { drop: { price: 1, seenAt: "x", payableAt: null } }]), 10_000);
});

test("lowestSince ignores the reading kept from before the purchase", () => {
  const bought = "2026-11-25T10:00:00.000Z";
  const before = { price: 114_900, at: "2026-11-25T09:59:00+00:00" };
  // Only the pre-purchase reading: no drop yet, so the purchase price.
  assert.equal(lowestSince([before], bought, 129_900), 129_900);
  const after = [before, { price: 129_900, at: "2026-11-25T10:01:00+00:00" }, { price: 119_900, at: "2026-11-25T10:02:00+00:00" }];
  assert.equal(lowestSince(after, bought, 129_900), 119_900);
  // A reading at the purchase second counts; formats with and without a zone offset compare by time.
  assert.equal(lowestSince([{ price: 100, at: "2026-11-25T10:00:00+00:00" }], bought, 129_900), 100);
});
