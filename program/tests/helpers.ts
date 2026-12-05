import { createHash } from "crypto";

/**
 * Copy of the reference implementation in agent/src/normalize.ts
 * (docs/INTERFACES.md section 2). The program never computes hashes itself;
 * this copy only keeps the test data realistic.
 */
export function normalizeUrl(input: string): string {
  const url = new URL(input.trim());
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (!local) {
    url.protocol = "https:";
    url.port = "";
  }
  url.hostname = url.hostname.toLowerCase();
  url.hash = "";
  url.search = "";

  let path = url.pathname;
  if (path.length > 1 && path.endsWith("/")) path = path.replace(/\/+$/, "");
  return `https://${url.hostname}${path}`;
}

const sha256 = (s: string) => [
  ...createHash("sha256").update(s, "utf8").digest(),
];

/** product_hash = sha256(normalized_url) */
export const productHash = (url: string) => sha256(normalizeUrl(url));

/** order_ref_hash = sha256(store + ":" + order_id) */
export const orderRefHash = (store: string, orderId: string) =>
  sha256(`${store}:${orderId}`);

export const USDC = (n: number) => Math.round(n * 1_000_000);

/** Asserts that a transaction fails with the given error code or log text. */
export async function expectFail(p: Promise<unknown>, code: string) {
  try {
    await p;
  } catch (e: any) {
    const text = [
      e?.error?.errorCode?.code,
      e?.message,
      ...(e?.logs ?? []),
    ].join("\n");
    if (!text.includes(code)) {
      throw new Error(`expected "${code}", got:\n${text}`);
    }
    return;
  }
  throw new Error(`expected failure "${code}", but the transaction succeeded`);
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
