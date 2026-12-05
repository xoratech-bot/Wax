import { test } from "node:test";
import assert from "node:assert/strict";
import { estimatePayout, formatDateTime, formatUsdCents, formatWhen } from "./money.ts";

test("estimatePayout converts USD cents to micro-USDC, rounds down and caps / convertit les centimes USD en micro-USDC, arrondit à l’inférieur et applique le plafond", () => {
  assert.equal(estimatePayout(89, 5_000_000), 890_000);
  assert.equal(estimatePayout(100_000, 5_000_000), 5_000_000);
  assert.equal(estimatePayout(0, 5_000_000), 0);
});

test("formatUsdCents formats cents in French and English / formate les centimes en français et en anglais", () => {
  assert.equal(formatUsdCents(2_499, "fr"), "24,99 $");
  assert.equal(formatUsdCents(2_499, "en"), "$24.99");
});

// Local times, so the test passes in any time zone.
const at = (day: number, h: number, m: number) => new Date(2026, 10, day, h, m).toISOString();
const now = new Date(2026, 10, 19, 9, 0).getTime();

test("formatWhen shows only the time today", () => {
  assert.equal(formatWhen(at(19, 14, 5), "fr", now), "14:05");
  assert.equal(formatWhen(at(19, 14, 5), "en", now), "14:05");
});

test("formatWhen adds the date on another day", () => {
  assert.equal(formatWhen(at(20, 14, 5), "fr", now), "20 nov. 14:05");
  assert.equal(formatWhen(at(20, 14, 5), "en", now), "20 Nov 14:05");
});

test("formatDateTime always has the date, today too", () => {
  assert.equal(formatDateTime(at(19, 9, 0), "fr"), "19 nov. 09:00");
  assert.equal(formatDateTime(at(19, 9, 0), "en"), "19 Nov 09:00");
});
