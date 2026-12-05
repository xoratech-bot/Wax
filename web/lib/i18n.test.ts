import assert from "node:assert/strict";
import test from "node:test";
import { resolveLang } from "../app/i18n-copy.ts";

test("language defaults to English unless French is preferred", () => {
  assert.equal(resolveLang(undefined, ""), "en");
  assert.equal(resolveLang(undefined, "fr-FR, en;q=0.8"), "fr");
  assert.equal(resolveLang(undefined, "en-US, fr;q=0.8"), "en");
});

test("saved language choice takes precedence over browser preference", () => {
  assert.equal(resolveLang("fr", "en-US"), "fr");
  assert.equal(resolveLang("en", "fr-FR"), "en");
});
