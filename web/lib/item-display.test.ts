import { test } from "node:test";
import assert from "node:assert/strict";
import type { Item } from "./items.ts";
import { itemName } from "./item-display.ts";

const demo = {
  title: "Aurora ANC Wireless Headphones",
  url: "https://demo.wax.pages.dev/products/aurora-anc-headphones",
  store: "demo",
} as Item;

test("demo product names are localized in French and English", () => {
  assert.equal(itemName(demo, "en"), "Aurora ANC Wireless Over-Ear Headphones");
  assert.equal(itemName(demo, "fr"), "Casque sans fil à réduction de bruit Aurora ANC");
  assert.equal(itemName(demo), demo.title);
});

test("unknown demo products keep their own title", () => {
  const unknown = { ...demo, url: "https://demo.wax.pages.dev/products/new-thing?ref=x" } as Item;
  assert.equal(itemName(unknown, "en"), demo.title);
});

test("without a title, the URL is shown", () => {
  const untitled = { ...demo, title: "", url: "https://demo.wax.pages.dev/products/new-product" } as Item;
  assert.equal(itemName(untitled, "en"), "demo.wax.pages.dev/products/new-product");
});
