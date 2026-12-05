import { test } from "node:test";
import assert from "node:assert/strict";
import { voiceSession } from "./voice-session.ts";

const env = { ELEVENLABS_API_KEY: "test-key", ELEVENLABS_AGENT_ID: "test-agent" };
const request = (authorization?: string) => new Request("https://wax.example/api/voice/session", {
  method: "POST",
  headers: authorization ? { Authorization: authorization } : {},
});
const getUser = async () => ({ data: { user: { id: "private-user", email: "private@example.test" } }, error: null });
const unusedFetch: typeof fetch = async () => { throw new Error("must not fetch"); };

test("voiceSession returns 503 when either server variable is missing", async () => {
  for (const missing of [{}, { ELEVENLABS_API_KEY: env.ELEVENLABS_API_KEY }, { ELEVENLABS_AGENT_ID: env.ELEVENLABS_AGENT_ID }]) {
    const res = await voiceSession(request(), missing, async () => {
      assert.fail("must not check auth while disabled");
    }, unusedFetch);
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { code: "voice_off" });
  }
});

test("voiceSession returns 401 without a Bearer token", async () => {
  for (const header of [undefined, "Basic test", "Bearer", "Bearer test extra"]) {
    const res = await voiceSession(request(header), env, async () => {
      assert.fail("must not check auth without a token");
    }, unusedFetch);
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), { code: "unauthorized" });
  }
});

test("voiceSession returns 401 for a bad token", async () => {
  const res = await voiceSession(request("Bearer bad-token"), env, async (token) => {
    assert.equal(token, "bad-token");
    return { data: { user: null }, error: { message: "invalid token" } };
  }, unusedFetch);
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { code: "unauthorized" });
});

test("voiceSession returns 401 if auth fails or has no user", async () => {
  for (const auth of [
    async () => { throw new Error("auth unavailable"); },
    async () => ({ data: { user: null }, error: null }),
  ]) {
    const res = await voiceSession(request("Bearer test-access"), env, auth, unusedFetch);
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), { code: "unauthorized" });
  }
});

test("voiceSession returns 502 for upstream errors without logging credentials", async (t) => {
  const logs: unknown[][] = [];
  t.mock.method(console, "error", (...args: unknown[]) => logs.push(args));
  for (const upstream of [
    async () => new Response("private upstream details", { status: 500 }),
    async () => { throw new Error("test-key test-access"); },
    async () => new Response("invalid json"),
    async () => Response.json({ token: 123 }),
    async () => Response.json({ token: "" }),
  ]) {
    const res = await voiceSession(request("Bearer test-access"), env, getUser, upstream);
    assert.equal(res.status, 502);
    assert.deepEqual(await res.json(), { code: "voice_error" });
  }
  assert.equal(logs.length, 5);
  assert.equal(JSON.stringify(logs).includes("test-key"), false);
  assert.equal(JSON.stringify(logs).includes("test-access"), false);
  assert.equal(JSON.stringify(logs).includes("private upstream details"), false);
});

test("voiceSession authenticates first and returns only the conversation token", async () => {
  let authenticated = false;
  const res = await voiceSession(request("Bearer test-access"), env, async (token) => {
    assert.equal(token, "test-access");
    authenticated = true;
    return getUser();
  }, async (url, options) => {
    assert.equal(authenticated, true);
    assert.equal(String(url), "https://api.elevenlabs.io/v1/convai/conversation/token?agent_id=test-agent");
    assert.equal(options?.method, "GET");
    assert.deepEqual(options?.headers, { "xi-api-key": "test-key" });
    assert.ok(options?.signal instanceof AbortSignal);
    return Response.json({ token: "test-conversation", user_id: "private-user", extra: "omit" });
  });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { token: "test-conversation" });
});
