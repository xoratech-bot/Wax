// Reads the pool and its policies straight from devnet, no wallet needed. The pool page calls
// it on the server; the dashboard decodes its own policies in the browser.
// Byte layouts mirror program/programs/wax/src/state.rs (8-byte Anchor discriminator
// first, then the fields in order, little-endian). If state.rs changes, update this file.
import { Connection, PublicKey } from "@solana/web3.js";
import { PROGRAM_ID, RPC_URL } from "./solana.ts";

const POOL_DISC = [241, 154, 109, 4, 17, 177, 109, 188];
const POLICY_DISC = [222, 135, 7, 163, 235, 177, 33, 68];
const POOL_SIZE = 213; // 8 + Pool::INIT_SPACE
const POLICY_SIZE = 162; // 8 + Policy::INIT_SPACE

export type PoolState = {
  address: string;
  admin: string;
  agent: string;
  usdcMint: string;
  vault: string;
  capUsdc: number; // micro-USDC
  policyDurationSecs: number;
  minAttestationGapSecs: number;
  claimGraceSecs: number;
  maxExposureRatioBps: number;
  reserves: number; // micro-USDC
  outstandingExposure: number; // micro-USDC
  totalPaid: number; // micro-USDC
  policyCount: number;
};

export type PolicySummary = {
  address: string;
  purchasePrice: number; // USD cents
  capUsdc: number;
  startTs: number; // unix seconds
  expiryTs: number;
  gapSecs: number; // the "drop has to last" rule, copied from the pool at creation
  status: "active" | "paid" | "expired";
  payoutUsdc: number;
};

const STATUS = ["active", "paid", "expired"] as const;

const matches = (data: Buffer, disc: number[]) => disc.every((b, i) => data[i] === b);
// u64/i64 values here (micro-USDC, seconds) stay far below 2^53, so Number is exact.
const u64 = (d: Buffer, o: number) => Number(d.readBigUInt64LE(o));
const i64 = (d: Buffer, o: number) => Number(d.readBigInt64LE(o));
const key = (d: Buffer, o: number) => new PublicKey(d.subarray(o, o + 32)).toBase58();

function decodePool(address: PublicKey, d: Buffer): PoolState {
  if (d.length < POOL_SIZE || !matches(d, POOL_DISC)) throw new Error("Not a pool account");
  return {
    address: address.toBase58(),
    admin: key(d, 8),
    agent: key(d, 40),
    usdcMint: key(d, 72),
    vault: key(d, 104),
    capUsdc: u64(d, 136) * 10_000,
    policyDurationSecs: i64(d, 145),
    minAttestationGapSecs: i64(d, 153),
    claimGraceSecs: i64(d, 161),
    maxExposureRatioBps: d.readUInt16LE(169),
    reserves: u64(d, 179),
    outstandingExposure: u64(d, 187),
    totalPaid: u64(d, 195),
    policyCount: u64(d, 203),
  };
}

/** A policy account, or null if the bytes aren't one. The dashboard uses it too (lib/items.ts). */
export function decodePolicy(address: PublicKey, d: Buffer): PolicySummary | null {
  if (d.length < POLICY_SIZE || !matches(d, POLICY_DISC)) return null;
  return {
    address: address.toBase58(),
    // user 8, product_hash 40, order_ref_hash 72
    purchasePrice: u64(d, 104),
    // currency 112
    capUsdc: u64(d, 112) * 10_000,
    // premium 120
    startTs: i64(d, 128),
    expiryTs: i64(d, 136),
    gapSecs: i64(d, 144),
    status: STATUS[d[152]] ?? "expired",
    payoutUsdc: u64(d, 153),
  };
}

export async function loadPool(): Promise<{ pool: PoolState; policies: PolicySummary[] }> {
  if (!PROGRAM_ID) throw new Error("NEXT_PUBLIC_PROGRAM_ID is not set");
  const conn = new Connection(RPC_URL, "confirmed");
  const [poolKey] = PublicKey.findProgramAddressSync([Buffer.from("pool")], PROGRAM_ID);

  const [poolInfo, policyAccounts] = await Promise.all([
    conn.getAccountInfo(poolKey),
    conn.getProgramAccounts(PROGRAM_ID, { filters: [{ dataSize: POLICY_SIZE }] }),
  ]);
  if (!poolInfo) throw new Error("The pool account doesn't exist on this cluster");

  const policies = policyAccounts
    .map((a) => decodePolicy(a.pubkey, a.account.data))
    .filter((p): p is PolicySummary => p !== null)
    .sort((a, b) => b.startTs - a.startTs);

  return { pool: decodePool(poolKey, poolInfo.data), policies };
}
