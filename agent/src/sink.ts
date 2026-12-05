// Database destinations for collector results and the explicit local JSONL dry-run.
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { ExtractedPrice } from "./jsonld.js";
import type { AgentDatabase } from "./db.js";

export type ProductRow = { url: string; product_hash: string; store: string };
export type PriceSource = "jsonld" | "embedded" | "llm";
export type Failure = {
  stage: "robots" | "http" | "parse";
  http_status: number | null;
  error: string;
};
export type RunStats = {
  started_at: string;
  finished_at: string;
  total: number;
  ok: number;
  failed: number;
  by_store: Record<string, { ok: number; failed: number }>;
};

export interface Sink {
  upsertProducts(rows: ProductRow[]): Promise<Map<string, string>>;
  observation(
    productId: string,
    p: ExtractedPrice,
    source: PriceSource,
    usdCents: number,
  ): Promise<number | null>;
  failure(productId: string, f: Failure): Promise<void>;
  run(stats: RunStats): Promise<void>;
}

export class PostgresSink implements Sink {
  constructor(private db: AgentDatabase) {}

  async upsertProducts(rows: ProductRow[]) {
    const result = new Map<string, string>();
    for (const row of rows) {
      const { rows: saved } = await this.db.query<{ id: string; url: string }>(
        `insert into products (url, product_hash, store)
         values ($1, $2, $3)
         on conflict (url) do update
           set product_hash = excluded.product_hash, store = excluded.store
         returning id, url`,
        [row.url, row.product_hash, row.store],
      );
      if (!saved[0])
        throw new Error(`upsert product returned no row for ${row.url}`);
      result.set(saved[0].url, saved[0].id);
    }
    return result;
  }

  async observation(
    productId: string,
    p: ExtractedPrice,
    source: PriceSource,
    usdCents: number,
  ) {
    const { rows } = await this.db.query<{ id: number | string }>(
      `insert into price_observations
         (product_id, price, currency, usd_cents, in_stock, seller, source)
       values ($1, $2, $3, $4, $5, $6, $7)
       returning id`,
      [productId, p.price, p.currency, usdCents, p.inStock, p.seller, source],
    );
    if (!rows[0]) throw new Error("insert observation returned no row");
    if (p.title) {
      await this.db.query(
        "update products set title = $1 where id = $2 and title is null",
        [p.title, productId],
      );
    }
    return Number(rows[0].id);
  }

  async failure(productId: string, failure: Failure) {
    try {
      await this.db.query(
        "insert into fetch_failures (product_id, stage, http_status, error) values ($1, $2, $3, $4)",
        [productId, failure.stage, failure.http_status, failure.error],
      );
    } catch (error) {
      console.error(`insert failure: ${(error as Error).message}`);
    }
  }

  async run(stats: RunStats) {
    try {
      await this.db.query(
        `insert into collector_runs (started_at, finished_at, total, ok, failed, by_store)
         values ($1, $2, $3, $4, $5, $6::jsonb)`,
        [
          stats.started_at,
          stats.finished_at,
          stats.total,
          stats.ok,
          stats.failed,
          JSON.stringify(stats.by_store),
        ],
      );
    } catch (error) {
      console.error(`insert run: ${(error as Error).message}`);
    }
  }
}

export class JsonlSink implements Sink {
  constructor(private file: string) {
    mkdirSync(dirname(file), { recursive: true });
  }
  private write(type: string, data: object) {
    appendFileSync(
      this.file,
      JSON.stringify({ type, at: new Date().toISOString(), ...data }) + "\n",
    );
  }
  async upsertProducts(rows: ProductRow[]) {
    return new Map(rows.map((r) => [r.url, r.product_hash]));
  }
  async observation(
    productId: string,
    p: ExtractedPrice,
    source: PriceSource,
    usdCents: number,
  ) {
    this.write("observation", {
      product: productId,
      source,
      ...p,
      usd_cents: usdCents,
    });
    return null;
  }
  async failure(productId: string, failure: Failure) {
    this.write("failure", { product: productId, ...failure });
  }
  async run(stats: RunStats) {
    this.write("run", stats);
  }
}
