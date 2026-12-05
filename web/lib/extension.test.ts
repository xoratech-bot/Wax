import { test } from "node:test";
import assert from "node:assert/strict";
import {
  askExtension,
  handoffAction,
  parseSignInCode,
  parseStatus,
  readHandoffMemory,
  writeHandoffMemory,
  type ChromeRuntime,
} from "./extension.ts";

const signedIn = { signedIn: true, email: "a@b.co" };
const signedOut = { signedIn: false, email: null };

test("handoffAction signs in whichever side is signed out, and never replaces an account", () => {
  assert.equal(handoffAction(null, signedIn), "pull"); // dashboard signs in with the extension's account
  assert.equal(handoffAction("u1", signedOut), "push"); // extension signs in with the dashboard's account
  assert.equal(handoffAction("u1", signedIn), "none");
  assert.equal(handoffAction(null, signedOut), "none");
  assert.equal(handoffAction("u1", null), "none"); // no extension
});

test("handoffAction keeps a sign-out on the dashboard: no pull until the user signs in here again", () => {
  assert.equal(handoffAction(null, signedIn, { signedOut: true, linkedUser: null }), "none");
  assert.equal(handoffAction(null, signedIn, { signedOut: false, linkedUser: null }), "pull");
});

test("handoffAction keeps a sign-out in the extension: no push for a user already shared with it", () => {
  assert.equal(handoffAction("u1", signedOut, { signedOut: false, linkedUser: "u1" }), "none");
  assert.equal(handoffAction("u2", signedOut, { signedOut: false, linkedUser: "u1" }), "push"); // another account
});

/** A Map standing in for localStorage. */
function fakeStorage(initial?: string) {
  const m = new Map<string, string>(initial === undefined ? [] : [["wax:handoff", initial]]);
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

test("handoff memory round-trips and falls back to nothing remembered", () => {
  const storage = fakeStorage();
  assert.deepEqual(readHandoffMemory(storage), { signedOut: false, linkedUser: null });
  writeHandoffMemory({ signedOut: true, linkedUser: "u1" }, storage);
  assert.deepEqual(readHandoffMemory(storage), { signedOut: true, linkedUser: "u1" });
  assert.deepEqual(readHandoffMemory(fakeStorage("not json")), { signedOut: false, linkedUser: null });
  assert.deepEqual(readHandoffMemory(fakeStorage('{"signedOut":"yes","linkedUser":3}')), {
    signedOut: false,
    linkedUser: null,
  });
  assert.deepEqual(readHandoffMemory(null), { signedOut: false, linkedUser: null }); // no storage
});

/** A fake chrome.runtime that answers with `reply` (or never, or with an error). */
function fakeRuntime(reply: unknown, opts: { never?: boolean; error?: string } = {}) {
  const sent: unknown[] = [];
  const runtime: ChromeRuntime = {
    lastError: undefined,
    sendMessage(_id, message, callback) {
      sent.push(message);
      if (opts.never) return;
      runtime.lastError = opts.error ? { message: opts.error } : undefined;
      callback(reply);
      runtime.lastError = undefined;
    },
  };
  return { runtime, sent };
}

test("askExtension returns the extension's answer", async () => {
  const { runtime, sent } = fakeRuntime({ signedIn: true });
  assert.deepEqual(await askExtension({ type: "wax/status" }, { id: "abc", runtime }), { signedIn: true });
  assert.deepEqual(sent, [{ type: "wax/status" }]);
});

test("askExtension gives null without an extension ID or a chrome runtime, and sends nothing", async () => {
  const { runtime, sent } = fakeRuntime({ signedIn: true });
  assert.equal(await askExtension({ type: "wax/status" }, { id: null, runtime }), null);
  assert.equal(await askExtension({ type: "wax/status" }, { id: "abc", runtime: null }), null);
  assert.equal(sent.length, 0);
});

test("askExtension gives null when the extension isn't installed (lastError)", async () => {
  const { runtime } = fakeRuntime(undefined, { error: "Could not establish connection. Receiving end does not exist." });
  assert.equal(await askExtension({ type: "wax/status" }, { id: "abc", runtime }), null);
});

test("askExtension gives up after the timeout", async () => {
  const { runtime } = fakeRuntime(null, { never: true });
  assert.equal(await askExtension({ type: "wax/status" }, { id: "abc", runtime, timeoutMs: 20 }), null);
});

test("parseStatus accepts only a well-formed status", () => {
  assert.deepEqual(parseStatus({ signedIn: true, email: "a@b.co" }), { signedIn: true, email: "a@b.co" });
  assert.deepEqual(parseStatus({ signedIn: false }), { signedIn: false, email: null });
  assert.equal(parseStatus(null), null);
  assert.equal(parseStatus({ signedIn: "yes" }), null);
});

test("parseSignInCode accepts an email and exactly eight digits", () => {
  assert.deepEqual(parseSignInCode({ email: "a@b.co", code: "12345678" }), { email: "a@b.co", code: "12345678" });
  assert.equal(parseSignInCode({ email: "a@b.co", code: "12ab" }), null);
  assert.equal(parseSignInCode({ email: "a@b.co", code: "1234567" }), null);
  assert.equal(parseSignInCode({ email: "nope", code: "123456" }), null);
  assert.equal(parseSignInCode({ error: "not_signed_in" }), null);
  assert.equal(parseSignInCode(undefined), null);
});
