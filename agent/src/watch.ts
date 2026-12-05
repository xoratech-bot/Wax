// Watches products that have active policies and acts on price drops (docs/INTERFACES.md §4):
// re-reads their pages, submits attestations, closes stale ones, claims, and expires old policies.
// Runs inside the policy worker process. The decisions themselves are in drops.ts.
import { PublicKey } from "@solana/web3.js";
import type {
  AttestationAccount,
  Chain,
  PolicyAccount,
  PoolState,
} from "./chain.js";
import {
  bestPair,
  shouldAttest,
  staleAttestations,
  unneededAttestations,
  type Attestation,
  type Policy,
  type Read,
} from "./drops.js";
import type { PriceRead } from "./policy.js";
import type { Sink } from "./sink.js";
import { inTransaction, type AgentDatabase } from "./db.js";

/** How often a product with an active policy is re-read. The demo store is ours; real stores get polite spacing. */
const READ_EVERY_SECS: Record<string, number> = { demo: 60 };

/**
 * Seconds until the next watcher round: every 60 s normally (each round lists every policy and
 * attestation account, which the public devnet RPC rate-limits), doubling after each failed round
 * up to 10 minutes.
 */
export const WATCH_EVERY_SECS = 60;
export function watchDelaySecs(failures: number): number {
  return Math.min(600, WATCH_EVERY_SECS * 2 ** Math.max(0, failures));
}
const READ_EVERY_DEFAULT_SECS = 2 * 3600;

type Product = { id: string; url: string; store: string };

export class Watcher {
  private lastRead = new Map<string, number>(); // product hash -> ms
  private sellers = new Map<string, string | null>(); // policy pubkey -> seller at purchase
  private products = new Map<string, Product | null>(); // product hash -> row

  constructor(
    private db: AgentDatabase,
    private sink: Sink,
    private chain: Chain,
    private readPrice: (url: string) => Promise<PriceRead>,
    private log: (msg: string) => void = console.log,
  ) {}

  async tick(): Promise<void> {
    const [pool, policies, atts, now] = await Promise.all([
      this.chain.pool(),
      this.chain.policies(),
      this.chain.attestations(),
      this.chain.chainTime(),
    ]);
    await this.syncStatuses(policies);

    // Expire policies past expiry + grace: releases their exposure in the pool.
    for (const p of policies.filter(
      (p) => p.status === "active" && now > p.expiryTs + pool.claimGraceSecs,
    )) {
      await this.step(`expire ${short(p.pubkey)}`, async () => {
        const sig = await this.chain.expirePolicy(p.pubkey);
        p.status = "expired";
        await this.setPolicyStatus(p.pubkey, "expired");
        this.log(`⌛ policy ${short(p.pubkey)} expired ${sig}`);
      });
    }

    const active = policies.filter((p) => p.status === "active");
    const hashes = new Set([
      ...active.map((p) => hex(p.productHash)),
      ...atts.map((a) => hex(a.productHash)),
    ]);
    for (const hash of hashes) {
      await this.step(`product ${hash.slice(0, 8)}`, () =>
        this.product(
          hash,
          pool,
          active.filter((p) => hex(p.productHash) === hash),
          atts.filter((a) => hex(a.productHash) === hash),
        ),
      );
    }
  }

  private async product(
    hash: string,
    pool: PoolState,
    onChain: PolicyAccount[],
    attAccounts: AttestationAccount[],
  ): Promise<void> {
    const toPolicy = async (p: PolicyAccount): Promise<Policy> => ({
      pubkey: p.pubkey.toBase58(),
      purchasePrice: Number(p.purchasePrice),
      startTs: p.startTs,
      expiryTs: p.expiryTs,
      gapSecs: p.gapSecs,
      capCents: Number(p.capCents),
      seller: await this.sellerAt(p),
    });
    let policies = await Promise.all(onChain.map(toPolicy));
    let atts: Attestation[] = attAccounts.map((a) => ({
      pubkey: a.pubkey.toBase58(),
      price: Number(a.price),
      observedTs: a.observedTs,
      usable: a.agent.equals(pool.agent),
    }));
    const byKey = new Map(onChain.map((p) => [p.pubkey.toBase58(), p]));

    // 1. Claim whatever is claimable before anything gets closed.
    policies = await this.claimAll(policies, atts, byKey, pool, hash);

    // 2. Re-read the page if it's due (only while some policy still needs this product).
    const product = await this.productRow(hash);
    let read: (Read & { observationId: number | null }) | null = null;
    const every =
      (product && READ_EVERY_SECS[product.store]) ?? READ_EVERY_DEFAULT_SECS;
    if (
      product &&
      policies.length > 0 &&
      Date.now() - (this.lastRead.get(hash) ?? 0) >= every * 1000
    ) {
      this.lastRead.set(hash, Date.now());
      const r = await this.readPrice(product.url);
      if (r.ok) {
        const observedTs = Math.min(
          Math.floor(Date.now() / 1000),
          await this.chain.chainTime(),
        );
        const observationId = await this.sink.observation(
          product.id,
          r,
          r.source,
          r.price,
        );
        read = {
          price: r.price,
          observedTs,
          inStock: r.inStock,
          seller: r.seller,
          observationId,
        };
      } else if (!r.ok) {
        this.log(`… ${hash.slice(0, 8)} read failed: ${r.detail}`);
      }
    }

    // 3. Close what a recovery made stale, and what no active policy can use.
    const stale = read ? staleAttestations(read, policies, atts) : [];
    const unneeded = unneededAttestations(
      policies,
      atts.filter((a) => !stale.includes(a)),
    );
    for (const a of [...stale, ...unneeded]) {
      await this.step(`close ${a.pubkey.slice(0, 8)}`, async () => {
        const sig = await this.chain.closeAttestation(new PublicKey(a.pubkey));
        atts = atts.filter((x) => x !== a);
        await this.db.query(
          "update attestations set closed_at = $1, close_tx = $2 where attestation_pubkey = $3",
          [new Date().toISOString(), sig, a.pubkey],
        );
        this.log(
          `✂ closed attestation ${a.pubkey.slice(0, 8)} at ${a.price} USD cents (${stale.includes(a) ? "price recovered" : "no longer needed"})`,
        );
      });
    }

    // 4. Attest the new read if it starts or completes a pair.
    if (read && product) {
      const { attest, why } = shouldAttest(read, policies, atts);
      if (attest) {
        const sig = await this.chain.submitAttestation(
          hash,
          BigInt(read.price),
          read.observedTs,
        );
        const pubkey = this.chain
          .attestationPda(hash, read.observedTs)
          .toBase58();
        atts.push({
          pubkey,
          price: read.price,
          observedTs: read.observedTs,
          usable: true,
        });
        try {
          await this.db.query(
            `insert into attestations
               (product_id, observation_id, price, observed_at, attestation_pubkey, tx_signature)
             values ($1, $2, $3, $4, $5, $6)`,
            [
              product.id,
              read.observationId,
              read.price,
              iso(read.observedTs),
              pubkey,
              sig,
            ],
          );
        } catch (error) {
          this.log(`! attestation row: ${(error as Error).message}`);
        }
        this.log(
          `✎ attested ${hash.slice(0, 8)} at ${read.price} USD cents (${why}) ${sig}`,
        );
        // 5. The new attestation may complete a pair.
        await this.claimAll(policies, atts, byKey, pool, hash);
      }
    }
  }

  /** Claims every policy that has a valid pair; returns the policies still active. */
  private async claimAll(
    policies: Policy[],
    atts: Attestation[],
    byKey: Map<string, PolicyAccount>,
    pool: PoolState,
    hash: string,
  ): Promise<Policy[]> {
    const left: Policy[] = [];
    for (const p of policies) {
      const pair = bestPair(p, atts);
      if (!pair) {
        left.push(p);
        continue;
      }
      const ok = await this.step(`claim ${p.pubkey.slice(0, 8)}`, async () => {
        const account = byKey.get(p.pubkey)!;
        const sig = await this.chain.claim(
          account,
          new PublicKey(pair.a.pubkey),
          new PublicKey(pair.b.pubkey),
          pool,
        );
        await this.recordClaim(p, pair.a, pair.b, pair.payoutUsdc, sig, hash);
        this.log(
          `💸 claimed ${p.pubkey.slice(0, 8)}: ${pair.payoutUsdc / 1e6} USDC (paid on ${Math.max(pair.a.price, pair.b.price)} USD cents, bought at ${p.purchasePrice}) ${sig}`,
        );
      });
      if (!ok) left.push(p);
    }
    return left;
  }

  private async recordClaim(
    p: Policy,
    a: Attestation,
    b: Attestation,
    amount: number,
    sig: string,
    hash: string,
  ) {
    const product = await this.productRow(hash);
    if (!product)
      return this.log(
        `! claim ${sig} paid, but the product row is missing in PostgreSQL`,
      );
    const recorded = await inTransaction(this.db, async (client) => {
      const { rows: policies } = await client.query<{ id: string }>(
        "update policies set status = 'paid' where policy_pubkey = $1 returning id",
        [p.pubkey],
      );
      if (!policies[0]) return false;
      const ids = new Map<string, number>();
      for (const attestation of [a, b]) {
        const { rows } = await client.query<{
          id: number | string;
          attestation_pubkey: string;
        }>(
          `insert into attestations (product_id, price, observed_at, attestation_pubkey)
           values ($1, $2, $3, $4)
           on conflict (attestation_pubkey) do update set
             product_id = excluded.product_id, price = excluded.price, observed_at = excluded.observed_at
           returning id, attestation_pubkey`,
          [
            product.id,
            attestation.price,
            iso(attestation.observedTs),
            attestation.pubkey,
          ],
        );
        if (!rows[0])
          throw new Error(
            `attestation ${attestation.pubkey} upsert returned no row`,
          );
        ids.set(rows[0].attestation_pubkey, Number(rows[0].id));
      }
      await client.query(
        `insert into claims (policy_id, amount_usdc, attestation_a, attestation_b, tx_signature, status)
         values ($1, $2, $3, $4, $5, 'confirmed')
         on conflict (policy_id) do update set
           amount_usdc = excluded.amount_usdc, attestation_a = excluded.attestation_a,
           attestation_b = excluded.attestation_b, tx_signature = excluded.tx_signature, status = 'confirmed'`,
        [
          policies[0].id,
          String(amount),
          ids.get(a.pubkey),
          ids.get(b.pubkey),
          sig,
        ],
      );
      return true;
    });
    if (!recorded)
      this.log(
        `! claim ${sig} paid, but the policy row is missing in PostgreSQL`,
      );
  }

  /** Mirrors on-chain status changes we didn't make ourselves (or missed after a crash). */
  private async syncStatuses(policies: PolicyAccount[]) {
    const done = policies.filter((p) => p.status !== "active");
    if (done.length === 0) return;
    const { rows } = await this.db.query<{ policy_pubkey: string }>(
      `select policy_pubkey from policies
       where policy_pubkey = any($1::text[]) and status = 'active'`,
      [done.map((p) => p.pubkey.toBase58())],
    );
    for (const row of rows) {
      const p = done.find((x) => x.pubkey.toBase58() === row.policy_pubkey)!;
      await this.setPolicyStatus(p.pubkey, p.status);
      this.log(
        `↻ policy ${short(p.pubkey)} is ${p.status} on-chain; PostgreSQL updated`,
      );
    }
  }

  private async setPolicyStatus(
    pubkey: PublicKey | string,
    status: "paid" | "expired" | "active",
  ): Promise<string | null> {
    const { rows } = await this.db.query<{ id: string }>(
      "update policies set status = $1 where policy_pubkey = $2 returning id",
      [status, pubkey.toString()],
    );
    return rows[0]?.id ?? null;
  }

  private async productRow(hash: string): Promise<Product | null> {
    if (!this.products.has(hash)) {
      const { rows } = await this.db.query<Product>(
        "select id, url, store from products where product_hash = $1 limit 1",
        [hash],
      );
      this.products.set(hash, rows[0] ?? null);
    }
    return this.products.get(hash)!;
  }

  /** The seller named on the page when the policy was created (latest observation up to its start). */
  private async sellerAt(p: PolicyAccount): Promise<string | null> {
    const key = p.pubkey.toBase58();
    if (!this.sellers.has(key)) {
      const product = await this.productRow(hex(p.productHash));
      let seller: string | null = null;
      if (product) {
        const { rows } = await this.db.query<{ seller: string | null }>(
          `select seller from price_observations
           where product_id = $1 and source <> 'llm' and observed_at <= $2
           order by observed_at desc limit 1`,
          [product.id, iso(p.startTs + 60)],
        );
        seller = rows[0]?.seller ?? null;
      }
      this.sellers.set(key, seller);
    }
    return this.sellers.get(key)!;
  }

  /** Runs one action; logs and swallows its error so one product can't stop the others. */
  private async step(what: string, fn: () => Promise<void>): Promise<boolean> {
    try {
      await fn();
      return true;
    } catch (e) {
      this.log(`! ${what}: ${(e as Error).message.slice(0, 200)}`);
      return false;
    }
  }
}

const hex = (b: Buffer) => b.toString("hex");
const short = (k: PublicKey) => k.toBase58().slice(0, 8);
const iso = (unixSecs: number) => new Date(unixSecs * 1000).toISOString();
