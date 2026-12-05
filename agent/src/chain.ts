// The agent's side of the on-chain program (docs/INTERFACES.md §3): an Anchor client built from
// the committed IDL, signed by the agent key from agent/.env. Devnet only.
import { readFileSync } from 'node:fs';
import anchor from '@coral-xyz/anchor';
import { Connection, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction } from '@solana/web3.js';

const { AnchorProvider, BN, Program, Wallet, utils } = anchor;
type Idl = anchor.Idl;
type AnchorProgram = anchor.Program;

const IDL_PATH = new URL('../../program/idl/wax.json', import.meta.url);
export const DEFAULT_RPC = 'https://api.devnet.solana.com';

export type PoolState = {
  agent: PublicKey;
  usdcMint: PublicKey;
  vault: PublicKey;
  claimGraceSecs: number;
  capCents: bigint;
  proportionalCapEnabled: boolean;
  reserves: bigint;
  totalShares: bigint;
  outstandingExposure: bigint;
  maxExposureRatioBps: number;
};

export type PolicyState = {
  user: PublicKey;
  productHash: Buffer;
  orderRefHash: Buffer;
  purchasePrice: bigint;
  capCents: bigint;
  startTs: number; // unix seconds, chain time
  expiryTs: number;
};

export type PolicyAccount = PolicyState & {
  pubkey: PublicKey;
  gapSecs: number;
  status: 'active' | 'paid' | 'expired';
  payoutUsdc: bigint;
};

export type AttestationAccount = {
  pubkey: PublicKey;
  agent: PublicKey;
  productHash: Buffer;
  price: bigint;
  observedTs: number;
};

const TOKEN_PROGRAM = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const ATA_PROGRAM = new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');

/** The owner's associated token account for this mint. */
export function ataAddress(owner: PublicKey, mint: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([owner.toBuffer(), TOKEN_PROGRAM.toBuffer(), mint.toBuffer()], ATA_PROGRAM)[0];
}

/** "Create the ATA if it doesn't exist" (the ATA program's CreateIdempotent, instruction 1). */
function createAtaIdempotent(payer: PublicKey, owner: PublicKey, mint: PublicKey): TransactionInstruction {
  return new TransactionInstruction({
    programId: ATA_PROGRAM,
    keys: [
      { pubkey: payer, isSigner: true, isWritable: true },
      { pubkey: ataAddress(owner, mint), isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: false },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM, isSigner: false, isWritable: false },
    ],
    data: Buffer.from([1]),
  });
}

const statusOf = (s: Record<string, unknown>) => Object.keys(s)[0].toLowerCase() as PolicyAccount['status'];

const big = (v: { toString(): string }) => BigInt(v.toString());

/** 32 raw bytes from a 64-char hex sha256 (the PostgreSQL product_hash / order_ref_hash). */
export function hexToBytes32(hex: string): number[] {
  if (!/^[0-9a-f]{64}$/.test(hex)) throw new Error(`not a 32-byte hex hash: ${hex}`);
  return [...Buffer.from(hex, 'hex')];
}

/** Base58 public key, or null if it isn't a valid one. */
export function parsePubkey(s: string): PublicKey | null {
  try {
    return new PublicKey(s);
  } catch {
    return null;
  }
}

export class Chain {
  readonly program: AnchorProgram;
  readonly agent: Keypair;
  readonly connection: Connection;

  constructor(secretKeyBase58: string, rpcUrl = DEFAULT_RPC) {
    this.agent = Keypair.fromSecretKey(utils.bytes.bs58.decode(secretKeyBase58));
    this.connection = new Connection(rpcUrl, 'confirmed');
    const provider = new AnchorProvider(this.connection, new Wallet(this.agent), { commitment: 'confirmed' });
    const idl = JSON.parse(readFileSync(IDL_PATH, 'utf8')) as Idl;
    this.program = new Program(idl, provider);
  }

  static fromEnv(env = process.env): Chain {
    if (!env.AGENT_SECRET_KEY) throw new Error('AGENT_SECRET_KEY missing in agent/.env');
    const chain = new Chain(env.AGENT_SECRET_KEY, env.SOLANA_RPC_URL || DEFAULT_RPC);
    if (env.AGENT_PUBKEY && env.AGENT_PUBKEY !== chain.agent.publicKey.toBase58()) {
      throw new Error('AGENT_SECRET_KEY does not match AGENT_PUBKEY');
    }
    return chain;
  }

  poolPda(): PublicKey {
    return PublicKey.findProgramAddressSync([Buffer.from('pool')], this.program.programId)[0];
  }

  policyPda(orderRefHashHex: string): PublicKey {
    return PublicKey.findProgramAddressSync([Buffer.from('policy'), Buffer.from(orderRefHashHex, 'hex')], this.program.programId)[0];
  }

  async pool(): Promise<PoolState> {
    const p = await (this.program.account as any).pool.fetch(this.poolPda());
    return {
      agent: p.agent,
      usdcMint: p.usdcMint,
      vault: p.vault,
      claimGraceSecs: Number(p.claimGraceSecs),
      capCents: big(p.capCents),
      proportionalCapEnabled: p.proportionalCapEnabled,
      reserves: big(p.reserves),
      totalShares: big(p.totalShares),
      outstandingExposure: big(p.outstandingExposure),
      maxExposureRatioBps: Number(p.maxExposureRatioBps),
    };
  }

  /** The policy for this order, or null if none exists yet. */
  async policy(orderRefHashHex: string): Promise<PolicyState | null> {
    const p = await (this.program.account as any).policy.fetchNullable(this.policyPda(orderRefHashHex));
    if (!p) return null;
    return {
      user: p.user,
      productHash: Buffer.from(p.productHash),
      orderRefHash: Buffer.from(p.orderRefHash),
      purchasePrice: big(p.purchasePrice),
      capCents: big(p.capCents),
      startTs: Number(p.startTs),
      expiryTs: Number(p.expiryTs),
    };
  }

  /** Sends create_policy (agent signs and pays). Returns the transaction signature. */
  async createPolicy(a: { user: PublicKey; productHashHex: string; orderRefHashHex: string; purchasePriceUsdCents: bigint }): Promise<string> {
    return this.program.methods
      .createPolicy(a.user, hexToBytes32(a.productHashHex), hexToBytes32(a.orderRefHashHex), new BN(a.purchasePriceUsdCents.toString()))
      .accounts({ agent: this.agent.publicKey, payer: this.agent.publicKey })
      .rpc();
  }

  /** Every policy account of the program (a handful on devnet, so no filters needed). */
  async policies(): Promise<PolicyAccount[]> {
    const all = await (this.program.account as any).policy.all();
    return all.map(({ publicKey, account: p }: any) => ({
      pubkey: publicKey,
      user: p.user,
      productHash: Buffer.from(p.productHash),
      orderRefHash: Buffer.from(p.orderRefHash),
      purchasePrice: big(p.purchasePrice),
      capCents: big(p.capCents),
      startTs: Number(p.startTs),
      expiryTs: Number(p.expiryTs),
      gapSecs: Number(p.minAttestationGapSecs),
      status: statusOf(p.status),
      payoutUsdc: big(p.payoutUsdc),
    }));
  }

  /** Every open attestation account of the program. */
  async attestations(): Promise<AttestationAccount[]> {
    const all = await (this.program.account as any).priceAttestation.all();
    return all.map(({ publicKey, account: a }: any) => ({
      pubkey: publicKey,
      agent: a.agent,
      productHash: Buffer.from(a.productHash),
      price: big(a.price),
      observedTs: Number(a.observedTs),
    }));
  }

  attestationPda(productHashHex: string, observedTs: number): PublicKey {
    const ts = Buffer.alloc(8);
    ts.writeBigInt64LE(BigInt(observedTs));
    return PublicKey.findProgramAddressSync([Buffer.from('attestation'), Buffer.from(productHashHex, 'hex'), ts], this.program.programId)[0];
  }

  /** The chain's clock (unix seconds), from the latest confirmed block. */
  async chainTime(): Promise<number> {
    const t = await this.connection.getBlockTime(await this.connection.getSlot('confirmed'));
    if (t == null) throw new Error('no block time');
    return t;
  }

  /** submit_attestation: the agent signs and pays the rent. Returns the signature. */
  async submitAttestation(productHashHex: string, price: bigint, observedTs: number): Promise<string> {
    return this.program.methods
      .submitAttestation(hexToBytes32(productHashHex), new BN(price.toString()), new BN(observedTs))
      .accounts({ agent: this.agent.publicKey })
      .rpc();
  }

  /** claim, with the user's USDC account created first in the same transaction. */
  async claim(policy: PolicyAccount, a: PublicKey, b: PublicKey, pool: PoolState): Promise<string> {
    return this.program.methods
      .claim()
      .accounts({
        claimer: this.agent.publicKey,
        vault: pool.vault,
        policy: policy.pubkey,
        attestationA: a,
        attestationB: b,
        userToken: ataAddress(policy.user, pool.usdcMint),
      })
      .preInstructions([createAtaIdempotent(this.agent.publicKey, policy.user, pool.usdcMint)])
      .rpc();
  }

  /** The agent's own USDC account (where commissions are paid from, INTERFACES §12). */
  agentUsdcAccount(pool: PoolState): PublicKey {
    return ataAddress(this.agent.publicKey, pool.usdcMint);
  }

  /** Micro-USDC in the agent's USDC account, or null if the account doesn't exist yet. */
  async agentUsdcBalance(pool: PoolState): Promise<bigint | null> {
    const info = await this.connection.getAccountInfo(this.agentUsdcAccount(pool));
    if (!info) return null;
    const bal = await this.connection.getTokenAccountBalance(this.agentUsdcAccount(pool));
    return BigInt(bal.value.amount);
  }

  /** Creates the agent's USDC account (the agent pays the rent) so it can be funded. */
  async createAgentUsdcAccount(pool: PoolState): Promise<string> {
    const tx = new Transaction().add(createAtaIdempotent(this.agent.publicKey, this.agent.publicKey, pool.usdcMint));
    return (this.program.provider as InstanceType<typeof AnchorProvider>).sendAndConfirm(tx);
  }

  /** contribute: pays micro-USDC from the agent's USDC account into the pool, minting no shares. */
  async contribute(amountUsdc: bigint, pool: PoolState): Promise<string> {
    return (this.program.methods as any)
      .contribute(new BN(amountUsdc.toString()))
      .accountsPartial({
        contributor: this.agent.publicKey,
        pool: this.poolPda(),
        vault: pool.vault,
        contributorToken: this.agentUsdcAccount(pool),
      })
      .rpc();
  }

  /** close_attestation: rent goes back to the agent. */
  async closeAttestation(attestation: PublicKey): Promise<string> {
    return this.program.methods.closeAttestation().accounts({ agent: this.agent.publicKey, attestation }).rpc();
  }

  /** expire_policy (permissionless): releases the exposure of a policy past expiry + grace. */
  async expirePolicy(policy: PublicKey): Promise<string> {
    return this.program.methods.expirePolicy().accounts({ policy }).rpc();
  }

  get agentKey(): PublicKey {
    return this.agent.publicKey;
  }

  /** The oldest transaction that touched this account (its creation), or null. */
  async firstSignature(address: PublicKey): Promise<string | null> {
    const sigs = await this.connection.getSignaturesForAddress(address, { limit: 1000 });
    return sigs.at(-1)?.signature ?? null;
  }

  async balanceSol(): Promise<number> {
    return (await this.connection.getBalance(this.agent.publicKey)) / 1e9;
  }
}

/** True if one more policy with this cap fits under the pool's exposure limit (§3). */
export function exposureAllows(pool: PoolState, cap = pool.capCents * 10_000n): boolean {
  return (pool.outstandingExposure + cap) * 10_000n <= pool.reserves * BigInt(pool.maxExposureRatioBps);
}

/** Anchor error name from a failed transaction, e.g. "ExposureLimit", or null. */
export function programErrorName(e: unknown): string | null {
  const err = e as { error?: { errorCode?: { code?: string } }; logs?: string[]; message?: string };
  if (err?.error?.errorCode?.code) return err.error.errorCode.code;
  const m = (err?.message ?? '').match(/Error Code: (\w+)/) ?? (err?.logs ?? []).join('\n').match(/Error Code: (\w+)/);
  return m?.[1] ?? null;
}
