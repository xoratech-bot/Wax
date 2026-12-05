import { clusterApiUrl, PublicKey } from "@solana/web3.js";

/** Default public devnet RPC endpoint; override with NEXT_PUBLIC_SOLANA_RPC as needed. */
export const RPC_URL = process.env.NEXT_PUBLIC_SOLANA_RPC || clusterApiUrl("devnet");

const pk = (v: string | undefined) => {
  try {
    return v ? new PublicKey(v) : null;
  } catch {
    return null;
  }
};

/** Test USDC mint on devnet, configured after deployment. */
export const USDC_MINT = pk(process.env.NEXT_PUBLIC_USDC_MINT);

/** Wax program ID on devnet, configured after deployment. */
export const PROGRAM_ID = pk(process.env.NEXT_PUBLIC_PROGRAM_ID);

export const explorerUrl = (kind: "address" | "tx", id: string) =>
  `https://explorer.solana.com/${kind}/${id}?cluster=devnet`;
