import { test } from "node:test";
import assert from "node:assert/strict";
import { loadItems } from "./items.ts";

test("loadItems maps API cents, history, and deduplication / charge les montants API, l’historique et déduplique", async () => {
  const previousUrl = process.env.NEXT_PUBLIC_API_URL;
  const previousFetch = globalThis.fetch;
  process.env.NEXT_PUBLIC_API_URL = "https://api.example";
  const policyId = "policy-1";
  const productId = "product-1";
  const boughtAt = "2026-11-28T10:00:00.000Z";
  const response = {
    requests: [
      {
        id: "request-1",
        store: "demo",
        product_url: "https://shop.example/products/headphones",
        product_hash: "hash-pending",
        order_ref_hash: "order-pending",
        claimed_price: "2999",
        purchased_at: "2026-11-29T10:00:00.000Z",
        status: "pending",
        reason: null,
      },
      {
        id: "request-2",
        store: "demo",
        product_url: "https://shop.example/products/headphones",
        product_hash: "hash-policy",
        order_ref_hash: "order-policy",
        claimed_price: "2499",
        purchased_at: boughtAt,
        status: "accepted",
        reason: null,
      },
    ],
    policies: [
      {
        id: policyId,
        product_id: productId,
        store: "demo",
        order_ref_hash: "order-policy",
        purchase_price: "2499",
        purchased_at: boughtAt,
        starts_at: "2026-11-28T10:01:00.000Z",
        expires_at: "2026-12-28T10:01:00.000Z",
        cap_cents: "500",
        status: "active",
        policy_pubkey: null,
        create_tx: null,
        url: "https://shop.example/products/headphones",
        title: "Headphones",
        product_hash: "hash-policy",
      },
    ],
    products: [
      { id: productId, url: "https://shop.example/products/headphones", title: "Headphones", product_hash: "hash-policy" },
      { id: "product-pending", url: "https://shop.example/products/headphones", title: "Headphones", product_hash: "hash-pending" },
    ],
    observations: [
      { product_id: productId, usd_cents: "2500", observed_at: "2026-11-28T09:00:00.000Z" },
      { product_id: productId, usd_cents: "1999", observed_at: "2026-11-28T11:00:00.000Z" },
    ],
    lowest: [{ key: policyId, price: "1999" }],
    claims: [],
    attestations: [
      { product_id: productId, price: "1999", observed_at: "2026-11-28T11:00:00.000Z" },
    ],
  };
  globalThis.fetch = async () => new Response(JSON.stringify(response), { status: 200 });

  try {
    const items = await loadItems();
    assert.equal(items.length, 2);
    assert.equal(items[0].key, "request-1");
    assert.equal(items[0].purchasePrice, 2999);
    assert.equal(items[1].key, policyId);
    assert.equal(items[1].purchasePrice, 2499);
    assert.equal(items[1].capUsdc, 5_000_000);
    assert.deepEqual(items[1].prices.map((point) => point.price), [2500, 1999]);
    assert.equal(items[1].lowestSeen, 1999);
    assert.equal(items[1].drop?.price, 1999);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = previousUrl;
  }
});
