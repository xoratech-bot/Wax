import type { Lang } from "../app/i18n-copy.ts";
import type { Item } from "./items.ts";
import { lowestSince } from "./progress.ts";

// Localized names for the demo catalogue, keyed by product slug. Titles from real stores remain
// as supplied by those stores.
const DEMO_NAMES_EN: Record<string, string> = {
  "aurora-anc-headphones": "Aurora ANC Wireless Over-Ear Headphones",
  "pulse-2-smartwatch": "Pulse 2 Smartwatch 44 mm",
  "wave-mini-speaker": "Wave Mini Portable Bluetooth Speaker",
  "volt-20000-power-bank": "Volt 20,000 mAh Fast-Charging Power Bank",
  "k87-mechanical-keyboard": "K87 RGB Mechanical Keyboard",
  "r5-robot-vacuum": "R5 Laser-Navigation Robot Vacuum",
};
const DEMO_NAMES_FR: Record<string, string> = {
  "aurora-anc-headphones": "Casque sans fil à réduction de bruit Aurora ANC",
  "pulse-2-smartwatch": "Montre connectée Pulse 2 44 mm",
  "wave-mini-speaker": "Enceinte Bluetooth portable Wave Mini",
  "volt-20000-power-bank": "Batterie externe Volt 20 000 mAh à charge rapide",
  "k87-mechanical-keyboard": "Clavier mécanique K87 RGB",
  "r5-robot-vacuum": "Robot aspirateur R5 à navigation laser",
};

/** A demo store product's English name, from its URL (`…/products/<slug>`), if it has one. */
function demoName(item: Item, lang: Lang): string | null {
  if (item.store !== "demo") return null;
  const slug = item.url.match(/\/products\/([^/?#]+)/)?.[1];
  const names = lang === "en" ? DEMO_NAMES_EN : DEMO_NAMES_FR;
  return (slug && names[decodeURIComponent(slug)]) || null;
}

/** Localize demo product names; otherwise use the store title or the URL. */
export const itemName = (item: Item, lang?: Lang) =>
  (lang && demoName(item, lang)) || item.title || item.url.replace(/^https?:\/\//, "");

/** Lowest price seen since purchase; the purchase price when there are no readings yet. */
export const lowestPrice = (item: Item) =>
  Math.min(
    lowestSince(item.prices, item.purchasedAt, item.purchasePrice),
    item.lowestSeen ?? Infinity,
  );
