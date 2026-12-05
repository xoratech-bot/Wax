import { test } from "node:test";
import assert from "node:assert/strict";
import type { Item } from "./items.ts";
import { MAX_PURCHASES, protectionList, protectionStatus } from "./voice.ts";
import { formatDate, formatDateTime, formatUsdCents, formatUsdc } from "./money.ts";

const now = Date.parse("2026-11-28T12:00:00.000Z");
const item: Item = {
  key: "private-purchase-id",
  title: "Aurora ANC",
  url: "https://store.example/products/private-product",
  store: "demo",
  purchasePrice: 249_900,
  purchasedAt: "2026-11-28T10:00:00.000Z",
  status: "active",
  reason: null,
  productId: "private-product-id",
  startsAt: "2026-11-28T10:01:00.000Z",
  expiresAt: "2026-12-28T10:01:00.000Z",
  capUsdc: 5_000_000,
  policyPubkey: "private-policy-pubkey",
  createTx: "private-create-signature",
  prices: [],
  lowestSeen: null,
  drop: null,
  payout: null,
};
const drop = {
  price: 199_900,
  seenAt: "2026-11-28T11:59:00.000Z",
  payableAt: "2026-11-28T12:00:00.000Z",
};
const payout = { amountUsdc: 3_950_000, tx: "private-payout-signature", paidAt: null };

for (const status of ["pending", "rejected", "expired", "cancelled", "paid"] as const) {
  test(`protectionStatus reports ${status}`, () => {
    assert.equal(protectionStatus({ ...item, status }, "en", now).state, status);
  });
}

test("pending and rejected source prices are not labeled as USD / les prix source en attente ou rejetés ne sont pas présentés en USD", () => {
  for (const status of ["pending", "rejected"] as const) {
    assert.equal(protectionStatus({ ...item, status }, "en", now).paidUsd, null);
  }
});

test("protectionStatus reports no_drop and empty readings", () => {
  assert.deepEqual(protectionStatus(item, "en", now), {
    product: "Aurora ANC",
    state: "no_drop",
    paidUsd: formatUsdCents(249_900, "en"),
    lowestUsd: null,
    drop: null,
    payout: null,
    expiresAt: formatDateTime(item.expiresAt!, "en"),
    now: formatDateTime("2026-11-28T12:00:00.000Z", "en"),
  });
});

test("protectionStatus reports confirming and the second check due at the boundary", () => {
  const result = protectionStatus({ ...item, drop }, "en", now);
  assert.equal(result.state, "confirming");
  assert.deepEqual(result.drop, {
    priceUsd: formatUsdCents(drop.price, "en"),
    seenAt: formatDateTime(drop.seenAt, "en"),
    earliestPayoutAt: formatDateTime(drop.payableAt, "en"),
    secondCheckDue: true,
  });
});

test("the second check is not due before the earliest payout time", () => {
  assert.equal(protectionStatus({ ...item, drop }, "en", now - 1).drop?.secondCheckDue, false);
});

test("an unknown gap has no earliest payout and no second check due", () => {
  const result = protectionStatus({ ...item, drop: { ...drop, payableAt: null } }, "en", now);
  assert.equal(result.drop?.earliestPayoutAt, null);
  assert.equal(result.drop?.secondCheckDue, false);
});

test("a payout wins over an active status and formats in the conversation language", () => {
  for (const lang of ["en", "fr"] as const) {
    const result = protectionStatus({ ...item, payout, lowestSeen: 199_900 }, lang, now);
    assert.equal(result.state, "paid");
    assert.equal(result.paidUsd, formatUsdCents(item.purchasePrice, lang));
    assert.equal(result.lowestUsd, formatUsdCents(199_900, lang));
    assert.deepEqual(result.payout, { usdc: formatUsdc(payout.amountUsdc, lang), paidAt: null });
  }
});

test("readings use the existing lowest price rule", () => {
  const prices = [{ price: 209_900, at: "2026-11-28T11:00:00.000Z" }];
  assert.equal(protectionStatus({ ...item, prices }, "en", now).lowestUsd, formatUsdCents(209_900, "en"));
});

test("the tool includes no private purchase fields or URL fallback", () => {
  for (const title of [item.title, "", "   "]) {
    for (const lang of ["en", "fr"] as const) {
      const result = protectionStatus({ ...item, title, payout, drop }, lang, now);
      const json = JSON.stringify(result);
      for (const privateValue of [item.url, item.url.replace(/^https?:\/\//, ""), item.policyPubkey!, item.createTx!, payout.tx, item.key, item.productId!]) {
        assert.equal(json.includes(privateValue), false);
      }
      assert.equal(result.product, title.trim() ? title : lang === "fr" ? "produit" : "product");
      assert.deepEqual(Object.keys(result), ["product", "state", "paidUsd", "lowestUsd", "drop", "payout", "expiresAt", "now"]);
    }
  }
});

test("times are local and in the conversation language, never raw UTC", () => {
  const paidAt = "2026-11-29T09:30:00.000Z";
  for (const lang of ["en", "fr"] as const) {
    const result = protectionStatus({ ...item, drop, payout: { ...payout, paidAt } }, lang, now);
    assert.equal(result.drop?.seenAt, formatDateTime(drop.seenAt, lang));
    assert.equal(result.payout?.paidAt, formatDateTime(paidAt, lang));
    assert.equal(result.expiresAt, formatDateTime(item.expiresAt!, lang));
    assert.equal(result.now, formatDateTime(new Date(now).toISOString(), lang));
    assert.doesNotMatch(JSON.stringify(result), /\d{4}-\d{2}-\d{2}T/);
  }
});

test("a row without an expiry reports none", () => {
  assert.equal(protectionStatus({ ...item, expiresAt: null }, "en", now).expiresAt, null);
});

test("now carries today's date, so the agent can count the days left", () => {
  // Local times, so the test passes in any time zone.
  const local = (day: number, h: number, m: number) => new Date(2026, 10, day, h, m).toISOString();
  const today = new Date(2026, 10, 28, 15, 0).getTime();
  const result = protectionStatus(
    { ...item, expiresAt: local(28, 18, 30), drop: { ...drop, seenAt: local(28, 14, 5), payableAt: local(29, 14, 5) } },
    "fr",
    today,
  );
  assert.equal(result.now, "28 nov. 15:00");
  assert.equal(result.expiresAt, "28 nov. 18:30");
  assert.equal(result.drop?.seenAt, "28 nov. 14:05");
  assert.equal(result.drop?.earliestPayoutAt, "29 nov. 14:05");
});

// Purchases one day apart, numbered so the newest is "Item 1". Local noon, so the dates
// read the same in any time zone.
const bought = (day: number) => new Date(2026, 10, day, 12, 0).toISOString();
const many = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ ...item, key: `k${i}`, title: `Item ${count - i}`, purchasedAt: bought(count - i) }));

test("protectionList is newest first and capped", () => {
  const items = many(MAX_PURCHASES + 5).reverse(); // oldest first, to check the sort
  const before = items.map(row => row.key);
  const result = protectionList(items, "en", now);
  assert.equal(result.purchases.length, MAX_PURCHASES);
  assert.equal(result.purchases[0].product, `Item ${MAX_PURCHASES + 5}`);
  assert.equal(result.purchases.at(-1)!.product, "Item 6");
  assert.deepEqual(items.map(row => row.key), before, "the dashboard's list is not sorted in place");
});

test("protectionList entries carry boughtOn, one shared now and the same fields", () => {
  for (const lang of ["en", "fr"] as const) {
    const row = { ...item, purchasedAt: bought(27), drop, payout };
    const result = protectionList([row], lang, now);
    const { now: listNow, ...single } = protectionStatus(row, lang, now);
    assert.equal(result.now, listNow);
    assert.deepEqual(result.purchases[0], { ...single, boughtOn: formatDate(row.purchasedAt, lang) });
    assert.deepEqual(Object.keys(result), ["purchases", "now"]);
    assert.deepEqual(Object.keys(result.purchases[0]), ["product", "boughtOn", "state", "paidUsd", "lowestUsd", "drop", "payout", "expiresAt"]);
  }
  assert.equal(protectionList([{ ...item, purchasedAt: bought(27) }], "fr", now).purchases[0].boughtOn, "27 nov.");
});

test("protectionList includes pending and rejected purchases", () => {
  const states = protectionList([{ ...item, status: "pending" }, { ...item, status: "rejected" }], "en", now)
    .purchases.map(entry => entry.state);
  assert.deepEqual(states, ["pending", "rejected"]);
});

test("protectionList includes no private purchase fields", () => {
  const rows = [{ ...item, payout, drop }, { ...item, title: "", key: "other-private-key" }];
  const json = JSON.stringify(protectionList(rows, "fr", now));
  for (const privateValue of [item.url, item.url.replace(/^https?:\/\//, ""), item.policyPubkey!, item.createTx!, payout.tx, item.key, "other-private-key", item.productId!]) {
    assert.equal(json.includes(privateValue), false);
  }
  assert.doesNotMatch(json, /\d{4}-\d{2}-\d{2}T/);
});

test("protectionList of no purchases is an empty list", () => {
  assert.deepEqual(protectionList([], "en", now).purchases, []);
});
