import { test } from "node:test";
import assert from "node:assert/strict";
import { PublicKey } from "@solana/web3.js";
import {
  Contributor,
  latestByOrder,
  sendWasRejected,
  toContribute,
  usdCentsToMicroUsdc,
  type AffiliateEvent,
} from "./contribute.js";
import type { AgentDatabase, DbRow } from "./db.js";

const A = "a".repeat(64);
const B = "b".repeat(64);
const C = "c".repeat(64);
const ev = (
  id: number,
  hash: string,
  status: AffiliateEvent["status"],
  at: string,
  commission = 103,
): AffiliateEvent => ({
  id,
  order_ref_hash: hash,
  store: "demo",
  commission,
  status,
  created_at: `2026-11-19T07:25:${at}Z`,
});

test("latestByOrder: the latest event wins, ties broken by id", () => {
  const m = latestByOrder([
    ev(2, A, "confirmed", "10"),
    ev(1, A, "sale_pending", "05"),
    ev(4, B, "reversed", "20"),
    ev(3, B, "confirmed", "20"),
  ]);
  assert.equal(m.get(A)!.status, "confirmed");
  assert.equal(
    m.get(B)!.status,
    "reversed",
    "same timestamp: the higher id is later",
  );
});

test("toContribute: only confirmed, not yet contributed, oldest first", () => {
  const events = [
    ev(1, A, "sale_pending", "01"),
    ev(2, A, "confirmed", "09"),
    ev(3, B, "sale_pending", "02"),
    ev(4, B, "reversed", "03"),
    ev(5, C, "confirmed", "04"),
  ];
  assert.deepEqual(
    toContribute(events, new Set()).map((t) => t.orderRefHash),
    [C, A],
  );
  assert.deepEqual(
    toContribute(events, new Set([C])).map((t) => t.orderRefHash),
    [A],
  );
  assert.deepEqual(
    toContribute([ev(1, A, "confirmed", "01", 0)], new Set()),
    [],
    "a zero commission is skipped",
  );
});

test("USD cents convert to micro-USDC at a fixed 10,000-to-1 ratio", () => {
  assert.equal(usdCentsToMicroUsdc(103n), 1_030_000n);
  assert.equal(usdCentsToMicroUsdc(100n), 1_000_000n);
  assert.throws(() => usdCentsToMicroUsdc(0n));
});

test("sendWasRejected: program and preflight errors yes, timeouts no", () => {
  assert.equal(
    sendWasRejected({ error: { errorCode: { code: "NoShares" } } }),
    true,
  );
  assert.equal(
    sendWasRejected(
      new Error(
        "Simulation failed. Message: Transaction simulation failed: Error processing Instruction 0: custom program error: 0x1",
      ),
    ),
    true,
  );
  assert.equal(
    sendWasRejected(
      new Error("Transaction was not confirmed in 30.00 seconds"),
    ),
    false,
  );
  assert.equal(sendWasRejected(new Error("fetch failed")), false);
});

// In-memory PostgreSQL adapter for the queries Contributor uses.
function fakeDb(events: AffiliateEvent[], rows: DbRow[] = []) {
  const db: AgentDatabase = {
    async query<Row extends DbRow = DbRow>(
      text: string,
      values: unknown[] = [],
    ) {
      let result: DbRow[] = [];
      let rowCount = 0;
      if (text.includes("from affiliate_events")) {
        result = events;
      } else if (text.startsWith("select order_ref_hash")) {
        result = rows;
      } else if (text.startsWith("insert into contributions")) {
        const [orderRefHash, store, commission, usdCents, amount] = values;
        if (!rows.some((row) => row.order_ref_hash === orderRefHash)) {
          rows.push({
            order_ref_hash: orderRefHash,
            store,
            commission,
            currency: "USD",
            usd_cents: usdCents,
            amount_usdc: amount,
            status: "sending",
            tx_signature: null,
          });
          result = [{ order_ref_hash: orderRefHash }];
        }
      } else if (text.startsWith("delete from contributions")) {
        const before = rows.length;
        for (let i = rows.length - 1; i >= 0; i--) {
          if (
            rows[i].order_ref_hash === values[0] &&
            rows[i].status === "sending"
          )
            rows.splice(i, 1);
        }
        rowCount = before - rows.length;
      } else if (text.startsWith("update contributions")) {
        const row = rows.find((item) => item.order_ref_hash === values[2]);
        if (row) {
          Object.assign(row, {
            status: "sent",
            tx_signature: values[0],
            updated_at: values[1],
          });
          rowCount = 1;
        }
      } else {
        throw new Error(`unexpected SQL in test fake: ${text}`);
      }
      if (!rowCount && result.length) rowCount = result.length;
      return { rows: result as Row[], rowCount };
    },
    async connect() {
      return { query: this.query, release() {} };
    },
    async end() {},
  };
  return { db, rows };
}

function fakeChain(
  opts: { shares?: bigint; balance?: bigint | null; fail?: unknown } = {},
) {
  const sent: bigint[] = [];
  let created = 0;
  const chain = {
    pool: async () => ({ totalShares: opts.shares ?? 500_000_000n }) as any,
    agentUsdcAccount: () => PublicKey.default,
    agentUsdcBalance: async () =>
      opts.balance === undefined ? 10_000_000n : opts.balance,
    createAgentUsdcAccount: async () => (created++, "ata-sig"),
    contribute: async (amount: bigint) => {
      if (opts.fail) throw opts.fail;
      sent.push(amount);
      return "sig-1";
    },
  };
  return { chain, sent, created: () => created };
}

const confirmed = [ev(1, A, "sale_pending", "01"), ev(2, A, "confirmed", "02")];
test("Contributor pays a confirmed commission once and records it", async () => {
  const { db, rows } = fakeDb(confirmed);
  const c = fakeChain();
  const job = new Contributor(db, c.chain, () => {});
  await job.tick();
  await job.tick();
  assert.deepEqual(c.sent, [1_030_000n], "second round sends nothing");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, "sent");
  assert.equal(rows[0].tx_signature, "sig-1");
  assert.equal(rows[0].amount_usdc, "1030000");
});

test("Contributor waits while the pool has no shares or the agent has too little USDC", async () => {
  for (const opts of [{ shares: 0n }, { balance: 1_000_000n }]) {
    const { db, rows } = fakeDb(confirmed);
    const c = fakeChain(opts);
    await new Contributor(db, c.chain, () => {}).tick();
    assert.deepEqual(c.sent, []);
    assert.equal(rows.length, 0, "nothing written, so it is tried again");
  }
});

test("Contributor creates the agent USDC account first, then waits for funding", async () => {
  const { db, rows } = fakeDb(confirmed);
  const c = fakeChain({ balance: null });
  await new Contributor(db, c.chain, () => {}).tick();
  assert.equal(c.created(), 1);
  assert.deepEqual(c.sent, []);
  assert.equal(rows.length, 0);
});

test("Contributor retries a rejected send but never an unknown one", async () => {
  const rejected = fakeDb(confirmed);
  await new Contributor(
    rejected.db,
    fakeChain({ fail: { error: { errorCode: { code: "NoShares" } } } }).chain,
    () => {},
  ).tick();
  assert.equal(
    rejected.rows.length,
    0,
    "rejected: row released for the next round",
  );

  const unknown = fakeDb(confirmed);
  const logs: string[] = [];
  await new Contributor(
    unknown.db,
    fakeChain({
      fail: new Error("Transaction was not confirmed in 30.00 seconds"),
    }).chain,
    (m) => logs.push(m),
  ).tick();
  assert.equal(unknown.rows.length, 1);
  assert.equal(unknown.rows[0].status, "sending", "unknown: kept as the lock");

  const c = fakeChain();
  await new Contributor(unknown.db, c.chain, (m) =>
    logs.push(m),
  ).tick();
  assert.deepEqual(c.sent, [], "a sending row is not paid again");
  assert.ok(logs.some((l) => l.includes("outcome unknown, not retried")));
});
