// Commission contributions (docs/INTERFACES.md §12). Every minute the policy worker pays
// confirmed affiliate commissions into the pool with `contribute`, from the agent's own USDC
// account, so they raise the value of LP shares without minting new ones.
// The rules are pure functions (tested in contribute.test.ts); Contributor does the I/O.
import type { Chain, PoolState } from "./chain.js";
import { programErrorName } from "./chain.js";
import type { AgentDatabase } from "./db.js";

export const CONTRIBUTE_EVERY_SECS = 60;

export type AffiliateEvent = {
  id: number;
  order_ref_hash: string;
  store: string;
  commission: number; // USD cents
  status: "sale_pending" | "confirmed" | "reversed";
  created_at: string;
};

export type ContributionRow = {
  order_ref_hash: string;
  status: "sending" | "sent";
  tx_signature: string | null;
};

export type Todo = {
  orderRefHash: string;
  store: string;
  commission: number;
};

/** The current status of each order: its latest event (by created_at, then id). */
export function latestByOrder(
  events: AffiliateEvent[],
): Map<string, AffiliateEvent> {
  const sorted = [...events].sort(
    (a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id,
  );
  const latest = new Map<string, AffiliateEvent>();
  for (const e of sorted) latest.set(e.order_ref_hash, e);
  return latest;
}

/** Confirmed commissions that have no contributions row yet, oldest first. */
export function toContribute(
  events: AffiliateEvent[],
  done: Set<string>,
): Todo[] {
  return [...latestByOrder(events).values()]
    .filter(
      (e) =>
        e.status === "confirmed" &&
        e.commission > 0 &&
        !done.has(e.order_ref_hash),
    )
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id)
    .map((e) => ({
      orderRefHash: e.order_ref_hash,
      store: e.store,
      commission: e.commission,
    }));
}

/** USD cents to micro-USDC, matching the program's fixed conversion. */
export function usdCentsToMicroUsdc(cents: bigint): bigint {
  if (cents <= 0n) throw new Error(`bad USD-cent amount ${cents}`);
  return cents * 10_000n;
}

/**
 * True when a failed send certainly paid nothing: the program or the preflight simulation rejected
 * it. Anything else (a timeout, a dropped connection) may have landed, so it's not retried.
 */
export function sendWasRejected(e: unknown): boolean {
  if (programErrorName(e)) return true;
  const msg = String((e as { message?: string })?.message ?? "");
  return /Simulation failed|custom program error|insufficient (funds|lamports)|Attempt to debit/i.test(
    msg,
  );
}

const usdc = (micro: bigint) => (Number(micro) / 1e6).toFixed(2);

export class Contributor {
  constructor(
    private db: AgentDatabase,
    private chain: Pick<
      Chain,
      | "pool"
      | "agentUsdcAccount"
      | "agentUsdcBalance"
      | "createAgentUsdcAccount"
      | "contribute"
    >,
    private log: (msg: string) => void = console.log,
  ) {}

  async tick(): Promise<void> {
    const [{ rows: events }, { rows }] = await Promise.all([
      this.db.query<AffiliateEvent>(
        `select id, order_ref_hash, store, commission, currency, status, created_at
         from affiliate_events order by id limit 5000`,
      ),
      this.db.query<ContributionRow>(
        "select order_ref_hash, status, tx_signature from contributions",
      ),
    ]);

    const contributed = rows;
    for (const r of contributed.filter((r) => r.status === "sending")) {
      this.log(
        `! contribute ${r.order_ref_hash.slice(0, 8)}: outcome unknown, not retried. Check the agent's USDC account, then set the row to sent or delete it`,
      );
    }

    const todo = toContribute(
      events.map((event) => ({
        ...event,
        id: Number(event.id),
        commission: Number(event.commission),
        created_at: new Date(event.created_at).toISOString(),
      })),
      new Set(contributed.map((r) => r.order_ref_hash)),
    );
    if (todo.length === 0) return;

    const pool = await this.chain.pool();
    if (pool.totalShares === 0n) {
      this.log(
        `… contribute: ${todo.length} confirmed commission(s) waiting, the pool has no LP shares yet`,
      );
      return;
    }
    let balance = await this.chain.agentUsdcBalance(pool);
    if (balance === null) {
      const sig = await this.chain.createAgentUsdcAccount(pool);
      this.log(
        `… contribute: created the agent's USDC account ${this.chain.agentUsdcAccount(pool).toBase58()} (${sig}); send test USDC to it`,
      );
      return;
    }

    for (const t of todo) {
      const usdCents = t.commission;
      const amount = usdCentsToMicroUsdc(BigInt(usdCents));
      const tag = `${t.orderRefHash.slice(0, 8)} ${t.store} ${usdCents} USD cents = ${usdc(amount)} USDC`;
      if (amount === 0n) continue; // rounds to nothing; the schema wouldn't take it either
      if (balance < amount) {
        this.log(
          `… contribute ${tag}: waiting, the agent's USDC account has ${usdc(balance)} (${this.chain.agentUsdcAccount(pool).toBase58()})`,
        );
        continue;
      }

      // The row is the lock: insert it before sending, so nothing can pay this order twice.
      const { rows: locked } = await this.db.query<{ order_ref_hash: string }>(
        `insert into contributions
           (order_ref_hash, store, commission, currency, usd_cents, amount_usdc, status)
         values ($1, $2, $3, 'USD', $4, $5, 'sending')
         on conflict (order_ref_hash) do nothing
         returning order_ref_hash`,
        [
          t.orderRefHash,
          t.store,
          t.commission,
          usdCents,
          amount.toString(),
        ],
      );
      if (!locked[0]) {
        this.log(`! contribute ${tag}: already taken by another run`);
        continue;
      }

      let sig: string;
      try {
        sig = await this.chain.contribute(amount, pool);
      } catch (e) {
        if (sendWasRejected(e)) {
          await this.db.query(
            "delete from contributions where order_ref_hash = $1 and status = 'sending'",
            [t.orderRefHash],
          );
          this.log(
            `! contribute ${tag}: rejected (${programErrorName(e) ?? (e as Error).message.slice(0, 120)}), will retry`,
          );
        } else {
          this.log(
            `! contribute ${tag}: outcome unknown (${(e as Error).message.slice(0, 120)}), left as sending`,
          );
        }
        continue;
      }
      balance -= amount;
      const { rowCount } = await this.db.query(
        `update contributions set status = 'sent', tx_signature = $1, updated_at = $2
         where order_ref_hash = $3`,
        [sig, new Date().toISOString(), t.orderRefHash],
      );
      if (rowCount !== 1)
        this.log(
          `! contribute ${tag}: sent ${sig} but the row update affected ${rowCount ?? 0} rows`,
        );
      this.log(`↗ contribute ${tag} into the pool ${sig}`);
    }
  }
}
