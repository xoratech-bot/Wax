import assert from "node:assert/strict";
import test from "node:test";
import { formatCallTime, orbScale, parseColor } from "./call.ts";

test("call time keeps counting minutes past an hour", () => {
  assert.deepEqual([0, 75, 3600].map(formatCallTime), ["00:00", "01:15", "60:00"]);
});

test("orb scale clamps volume and responds more gently while listening", () => {
  for (const speaking of [true, false]) {
    const max = speaking ? 1.35 : 1.12;
    for (const value of [-Infinity, -1, 0, NaN]) assert.equal(orbScale(value, speaking), 1);
    for (const value of [1, 2, Infinity]) assert.equal(orbScale(value, speaking), max);
    assert.ok(orbScale(0.5, speaking) > 1 && orbScale(0.5, speaking) < max);
  }
  assert.ok(orbScale(0.5, false) < orbScale(0.5, true));
});

test("orb colours parse from the forms getComputedStyle returns", () => {
  assert.deepEqual(parseColor("rgb(255, 0, 51)"), [1, 0, 0.2]);
  assert.deepEqual(parseColor(" rgba(255 0 51 / 0.5)"), [1, 0, 0.2]);
  assert.deepEqual(parseColor("#ff0033"), [1, 0, 0.2]);
  assert.deepEqual(parseColor("color(srgb 1 0 0.2)"), [1, 0, 0.2]);
  assert.equal(parseColor(""), null);
  assert.equal(parseColor("var(--x)"), null);
});
