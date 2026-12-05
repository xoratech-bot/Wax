import assert from "node:assert/strict";
import { test } from "node:test";
import type { AgentDatabase, DbConnection } from "./db.js";
import { createAgentDatabase, inTransaction } from "./db.js";

function fakeDatabase(events: string[]): AgentDatabase {
  const client: DbConnection = {
    async query(text) {
      events.push(text);
      return { rows: [], rowCount: 0 };
    },
    release() {
      events.push("release");
    },
  };
  return {
    async query() {
      return { rows: [], rowCount: 0 };
    },
    async connect() {
      events.push("connect");
      return client;
    },
    async end() {},
  };
}

test("agent database requires its PostgreSQL connection string", () => {
  assert.throws(
    () => createAgentDatabase({ DATABASE_URL: "" }),
    /DATABASE_URL is required/,
  );
});

test("transactions commit and release their connection", async () => {
  const events: string[] = [];
  const result = await inTransaction(fakeDatabase(events), async (client) => {
    await client.query("work");
    return "done";
  });
  assert.equal(result, "done");
  assert.deepEqual(events, ["connect", "begin", "work", "commit", "release"]);
});

test("failed transactions roll back and release their connection", async () => {
  const events: string[] = [];
  await assert.rejects(
    inTransaction(fakeDatabase(events), async () => {
      throw new Error("transaction failed");
    }),
    /transaction failed/,
  );
  assert.deepEqual(events, ["connect", "begin", "rollback", "release"]);
});
