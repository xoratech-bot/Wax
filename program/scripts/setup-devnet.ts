// One-time devnet setup, safe to re-run: creates the test USDC mint, initializes the
// pool and adds first liquidity. Writes the public addresses to devnet.json.
//
//   anchor run setup-devnet --provider.cluster devnet
//
// Optional env:
//   AGENT_PUBKEY              agent key (first run defaults to the admin wallet)
//   CAP_CENTS                 maximum cap per policy (default 500 = $5.00)
//   PROPORTIONAL_CAP_ENABLED  use min(cap, 3% of purchase price) when set to "true"
//   MIN_ATTESTATION_GAP_SECS  the 24h rule (first run 86400; lower it for the demo)
//   CLAIM_GRACE_SECS          claim grace after expiry (first run 86400)
//   INITIAL_LIQUIDITY_USDC    first deposit (default 500)
// On an existing pool, any of the first four that is set and differs is applied
// with update_pool.
import * as anchor from "@coral-xyz/anchor";
import { BN, Program } from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import { createMint, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import * as fs from "fs";
import * as path from "path";
import { Wax } from "../target/types/wax";

const OUT = path.join(__dirname, "..", "devnet.json");
const BPF_UPGRADEABLE_LOADER = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
const USDC = (n: number) => new BN(Math.round(n * 1_000_000));

async function main() {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.Wax as Program<Wax>;
  const conn = provider.connection;
  const admin = (provider.wallet as anchor.Wallet).payer;
  const saved = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : {};

  const [pool] = PublicKey.findProgramAddressSync([Buffer.from("pool")], program.programId);
  const [vault] = PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), pool.toBuffer()],
    program.programId,
  );
  const [programData] = PublicKey.findProgramAddressSync(
    [program.programId.toBuffer()],
    BPF_UPGRADEABLE_LOADER,
  );

  // 1. Test USDC mint (6 decimals, mint authority = admin wallet).
  let mint: PublicKey;
  if (saved.usdcMint) {
    mint = new PublicKey(saved.usdcMint);
    console.log("Using existing test USDC mint", mint.toBase58());
  } else {
    mint = await createMint(conn, admin, admin.publicKey, null, 6);
    console.log("Created test USDC mint", mint.toBase58());
  }
  const save = (extra: object = {}) =>
    fs.writeFileSync(
      OUT,
      JSON.stringify(
        {
          cluster: "devnet",
          programId: program.programId.toBase58(),
          pool: pool.toBase58(),
          vault: vault.toBase58(),
          usdcMint: mint.toBase58(),
          admin: admin.publicKey.toBase58(),
          ...extra,
        },
        null,
        2,
      ) + "\n",
    );
  save(); // keep the mint address even if a later step fails

  // 2. Pool.
  const agent = new PublicKey(process.env.AGENT_PUBKEY || admin.publicKey);
  if (await conn.getAccountInfo(pool)) {
    // Pool exists: apply any config values that were set explicitly in the env.
    const cur = await program.account.pool.fetch(pool);
    const env = process.env;
    const next = {
      agent: env.AGENT_PUBKEY ? new PublicKey(env.AGENT_PUBKEY) : cur.agent,
      capCents: env.CAP_CENTS ? new BN(env.CAP_CENTS) : cur.capCents,
      proportionalCapEnabled: env.PROPORTIONAL_CAP_ENABLED
        ? env.PROPORTIONAL_CAP_ENABLED.toLowerCase() === "true"
        : cur.proportionalCapEnabled,
      policyDurationSecs: cur.policyDurationSecs,
      minAttestationGapSecs: env.MIN_ATTESTATION_GAP_SECS
        ? new BN(env.MIN_ATTESTATION_GAP_SECS)
        : cur.minAttestationGapSecs,
      claimGraceSecs: env.CLAIM_GRACE_SECS ? new BN(env.CLAIM_GRACE_SECS) : cur.claimGraceSecs,
      maxExposureRatioBps: cur.maxExposureRatioBps,
    };
    const changed =
      !next.agent.equals(cur.agent) ||
      !next.capCents.eq(cur.capCents) ||
      next.proportionalCapEnabled !== cur.proportionalCapEnabled ||
      !next.minAttestationGapSecs.eq(cur.minAttestationGapSecs) ||
      !next.claimGraceSecs.eq(cur.claimGraceSecs);
    if (changed) {
      const sig = await program.methods
        .updatePool(next)
        .accountsPartial({ admin: admin.publicKey, pool })
        .rpc();
      console.log("Updated pool config, tx", sig);
    } else {
      console.log("Pool already initialized, config unchanged", pool.toBase58());
    }
  } else {
    const sig = await program.methods
      .initializePool({
        agent,
        capCents: new BN(process.env.CAP_CENTS || 500),
        proportionalCapEnabled: process.env.PROPORTIONAL_CAP_ENABLED?.toLowerCase() === "true",
        policyDurationSecs: new BN(30 * 24 * 3600),
        minAttestationGapSecs: new BN(process.env.MIN_ATTESTATION_GAP_SECS || 24 * 3600),
        claimGraceSecs: new BN(process.env.CLAIM_GRACE_SECS || 24 * 3600),
        maxExposureRatioBps: 5_000,
      })
      .accountsPartial({
        admin: admin.publicKey,
        pool,
        usdcMint: mint,
        vault,
        program: program.programId,
        programData,
      })
      .rpc();
    console.log("Initialized pool", pool.toBase58(), "tx", sig);
  }

  // 3. First liquidity, only if the pool is empty.
  let state = await program.account.pool.fetch(pool);
  if (state.reserves.isZero()) {
    const amount = Number(process.env.INITIAL_LIQUIDITY_USDC || 500);
    const adminToken = (await getOrCreateAssociatedTokenAccount(conn, admin, mint, admin.publicKey))
      .address;
    await mintTo(conn, admin, mint, adminToken, admin, BigInt(USDC(amount * 2).toString()));
    const sig = await program.methods
      .deposit(USDC(amount))
      .accountsPartial({ depositor: admin.publicKey, pool, vault, depositorToken: adminToken })
      .rpc();
    console.log(`Deposited ${amount} test USDC, tx`, sig);
    state = await program.account.pool.fetch(pool);
  }

  save({
    agent: state.agent.toBase58(),
    capCents: state.capCents.toNumber(),
    proportionalCapEnabled: state.proportionalCapEnabled,
    maxExposureRatioBps: state.maxExposureRatioBps,
  });
  console.log("\nReserves:", state.reserves.toNumber() / 1e6, "USDC");
  console.log("Agent:", state.agent.toBase58());
  console.log("Saved", OUT);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
