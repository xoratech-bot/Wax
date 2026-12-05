import * as anchor from "@coral-xyz/anchor";
import { BN, Program } from "@coral-xyz/anchor";
import { Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import {
  createMint,
  getAccount,
  getOrCreateAssociatedTokenAccount,
  mintTo,
} from "@solana/spl-token";
import { expect } from "chai";
import { Wax } from "../target/types/wax";
import { expectFail, orderRefHash, productHash, sleep, USDC } from "./helpers";

const BPF_UPGRADEABLE_LOADER = new PublicKey(
  "BPFLoaderUpgradeab1e11111111111111111111111",
);

describe("wax", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.Wax as Program<Wax>;
  const conn = provider.connection;
  const admin = (provider.wallet as anchor.Wallet).payer;

  const agent = Keypair.generate();
  const lp2 = Keypair.generate();
  const user = Keypair.generate(); // receives payouts; never signs
  const mallory = Keypair.generate();

  const pda = (...seeds: (Buffer | Uint8Array)[]) =>
    PublicKey.findProgramAddressSync(seeds, program.programId)[0];
  const pool = pda(Buffer.from("pool"));
  const vault = pda(Buffer.from("vault"), pool.toBuffer());
  const programData = PublicKey.findProgramAddressSync(
    [program.programId.toBuffer()],
    BPF_UPGRADEABLE_LOADER,
  )[0];

  const HEADPHONES =
    "https://demo.wax.test/products/aurora-anc-headphones?source=test";
  const KEYBOARD = "https://demo.wax.test/products/k87-mechanical-keyboard/";
  const MOUSE = "https://demo.wax.test/products/mouse";
  const LAMP = "https://demo.wax.test/products/lamba";

  let mint: PublicKey;
  let adminToken: PublicKey;
  let lp2Token: PublicKey;
  let userToken: PublicKey;
  let malloryToken: PublicKey;
  // Token accounts of another 6-decimal mint, for wrong-mint substitution tests.
  let adminOtherToken: PublicKey;
  let userOtherToken: PublicKey;

  /** A fresh product URL per edge-case test, so attestation PDAs never collide. */
  const U = (tag: string) => `https://demo.wax.test/products/edge-${tag}`;

  // Prices use USD cents; the 24-hour claim gap is shortened for local integration tests.
  const params = (over: Record<string, unknown> = {}) => ({
    agent: agent.publicKey,
    capCents: new BN(500),
    proportionalCapEnabled: false,
    policyDurationSecs: new BN(30 * 24 * 3600),
    minAttestationGapSecs: new BN(2),
    claimGraceSecs: new BN(24 * 3600),
    maxExposureRatioBps: 5_000,
    ...over,
  });

  const updatePool = (over: Record<string, unknown> = {}, signer = admin) =>
    program.methods
      .updatePool(params(over))
      .accountsPartial({ admin: signer.publicKey, pool })
      .signers([signer])
      .rpc();

  const policyPda = (store: string, orderId: string) =>
    pda(Buffer.from("policy"), Buffer.from(orderRefHash(store, orderId)));

  const attestationPda = (url: string, observedTs: number) => {
    const ts = Buffer.alloc(8);
    ts.writeBigInt64LE(BigInt(observedTs));
    return pda(Buffer.from("attestation"), Buffer.from(productHash(url)), ts);
  };

  const createPolicy = async (
    url: string,
    store: string,
    orderId: string,
    price: number | BN,
    signer = agent,
  ) => {
    await program.methods
      .createPolicy(
        user.publicKey,
        productHash(url),
        orderRefHash(store, orderId),
        new BN(price),
      )
      .accountsPartial({
        pool,
        agent: signer.publicKey,
        payer: signer.publicKey,
      })
      .signers([signer])
      .rpc();
    return policyPda(store, orderId);
  };

  const attest = async (
    url: string,
    price: number,
    observedTs: number,
    signer = agent,
  ) => {
    await program.methods
      .submitAttestation(productHash(url), new BN(price), new BN(observedTs))
      .accountsPartial({ pool, agent: signer.publicKey })
      .signers([signer])
      .rpc();
    return attestationPda(url, observedTs);
  };

  const claimTx = (
    policy: PublicKey,
    attestationA: PublicKey,
    attestationB: PublicKey,
    claimer = agent,
    payTo?: PublicKey,
    vaultOverride?: PublicKey,
  ) =>
    program.methods
      .claim()
      .accountsPartial({
        claimer: claimer.publicKey,
        pool,
        vault: vaultOverride ?? vault,
        policy,
        attestationA,
        attestationB,
        userToken: payTo ?? userToken,
      })
      .signers([claimer]);

  const claim = (...args: Parameters<typeof claimTx>) => claimTx(...args).rpc();

  const expire = (policy: PublicKey) =>
    program.methods.expirePolicy().accountsPartial({ pool, policy }).rpc();

  const poolState = () => program.account.pool.fetch(pool);
  const policyState = (p: PublicKey) => program.account.policy.fetch(p);
  const balance = async (ata: PublicKey) =>
    Number((await getAccount(conn, ata)).amount);
  const chainNow = async () =>
    (await conn.getBlockTime(await conn.getSlot("confirmed")))!;
  /** Waits until the chain clock is past `t` (the suite runs in real time, no clock warp). */
  const waitPast = async (t: number) => {
    while ((await chainNow()) <= t) await sleep(500);
  };
  const lpPosition = (owner: PublicKey) =>
    pda(Buffer.from("lp"), pool.toBuffer(), owner.toBuffer());
  const deposit = (
    amount: BN | number,
    signer = admin,
    over: Record<string, PublicKey> = {},
  ) =>
    program.methods
      .deposit(new BN(amount))
      .accountsPartial({
        depositor: signer.publicKey,
        pool,
        vault,
        depositorToken: signer === admin ? adminToken : lp2Token,
        ...over,
      })
      .signers([signer])
      .rpc();
  const withdraw = (
    shares: BN | number,
    signer = admin,
    over: Record<string, PublicKey> = {},
  ) =>
    program.methods
      .withdraw(new BN(shares))
      .accountsPartial({
        owner: signer.publicKey,
        pool,
        vault,
        ownerToken: signer === admin ? adminToken : lp2Token,
        ...over,
      })
      .signers([signer])
      .rpc();
  const contribute = (
    amount: BN | number,
    over: Record<string, PublicKey> = {},
  ) =>
    program.methods
      .contribute(new BN(amount))
      .accountsPartial({
        contributor: admin.publicKey,
        pool,
        vault,
        contributorToken: adminToken,
        ...over,
      })
      .rpc();

  before(async () => {
    for (const kp of [agent, lp2, mallory]) {
      const sig = await conn.requestAirdrop(kp.publicKey, 2 * LAMPORTS_PER_SOL);
      await conn.confirmTransaction(sig, "confirmed");
    }
    mint = await createMint(conn, admin, admin.publicKey, null, 6);
    const ata = async (owner: PublicKey) =>
      (await getOrCreateAssociatedTokenAccount(conn, admin, mint, owner))
        .address;
    adminToken = await ata(admin.publicKey);
    lp2Token = await ata(lp2.publicKey);
    userToken = await ata(user.publicKey);
    await mintTo(conn, admin, mint, adminToken, admin, USDC(1_000));
    await mintTo(conn, admin, mint, lp2Token, admin, USDC(100));
    malloryToken = await ata(mallory.publicKey);
    await mintTo(conn, admin, mint, malloryToken, admin, USDC(1));

    const otherMint = await createMint(conn, admin, admin.publicKey, null, 6);
    const otherAta = async (owner: PublicKey) =>
      (await getOrCreateAssociatedTokenAccount(conn, admin, otherMint, owner))
        .address;
    adminOtherToken = await otherAta(admin.publicKey);
    userOtherToken = await otherAta(user.publicKey);
    await mintTo(conn, admin, otherMint, adminOtherToken, admin, USDC(100));
  });

  describe("pool", () => {
    const initAccounts = (signer: PublicKey, usdcMint: PublicKey) => ({
      admin: signer,
      pool,
      usdcMint,
      vault,
      program: program.programId,
      programData,
    });

    it("can only be initialized by the upgrade authority", async () => {
      await expectFail(
        program.methods
          .initializePool(params())
          .accountsPartial(initAccounts(mallory.publicKey, mint))
          .signers([mallory])
          .rpc(),
        "NotUpgradeAuthority",
      );
    });

    it("rejects a mint that doesn't have 6 decimals", async () => {
      const badMint = await createMint(conn, admin, admin.publicKey, null, 9);
      await expectFail(
        program.methods
          .initializePool(params())
          .accountsPartial(initAccounts(admin.publicKey, badMint))
          .rpc(),
        "BadMintDecimals",
      );
    });

    it("rejects invalid params", async () => {
      await expectFail(
        program.methods
          .initializePool(params({ capCents: new BN(0) }))
          .accountsPartial(initAccounts(admin.publicKey, mint))
          .rpc(),
        "InvalidParams",
      );
    });

    it("initializes once", async () => {
      await program.methods
        .initializePool(params())
        .accountsPartial(initAccounts(admin.publicKey, mint))
        .rpc();
      await expectFail(
        program.methods
          .initializePool(params())
          .accountsPartial(initAccounts(admin.publicKey, mint))
          .rpc(),
        "already in use",
      );
      const p = await poolState();
      expect(p.admin.toBase58()).to.eq(admin.publicKey.toBase58());
      expect(p.agent.toBase58()).to.eq(agent.publicKey.toBase58());
      expect(p.usdcMint.toBase58()).to.eq(mint.toBase58());
      expect(p.vault.toBase58()).to.eq(vault.toBase58());
      expect(p.capCents.toNumber()).to.eq(500);
      expect(p.proportionalCapEnabled).to.eq(false);
      expect(p.reserves.toNumber()).to.eq(0);
    });

    it("rejects updates from non-admins and invalid parameters", async () => {
      await expectFail(updatePool({}, mallory), "ConstraintHasOne");
      await expectFail(
        updatePool({ maxExposureRatioBps: 10_001 }),
        "InvalidParams",
      );
      // Every other branch of PoolParams::validate. The claim gap check relies on a gap above 0.
      await expectFail(
        updatePool({ minAttestationGapSecs: new BN(0) }),
        "InvalidParams",
      );
      await expectFail(updatePool({ capCents: new BN(0) }), "InvalidParams");
      await expectFail(
        updatePool({ policyDurationSecs: new BN(0) }),
        "InvalidParams",
      );
      await expectFail(
        updatePool({ claimGraceSecs: new BN(-1) }),
        "InvalidParams",
      );
      await expectFail(updatePool({ maxExposureRatioBps: 0 }), "InvalidParams");
    });

    it("deposits 1:1 when empty, withdraws by shares", async () => {
      await program.methods
        .deposit(new BN(USDC(100)))
        .accountsPartial({
          depositor: admin.publicKey,
          pool,
          vault,
          depositorToken: adminToken,
        })
        .rpc();
      let p = await poolState();
      expect(p.totalShares.toNumber()).to.eq(USDC(100));
      expect(p.reserves.toNumber()).to.eq(USDC(100));

      await program.methods
        .withdraw(new BN(USDC(10)))
        .accountsPartial({
          owner: admin.publicKey,
          pool,
          vault,
          ownerToken: adminToken,
        })
        .rpc();
      p = await poolState();
      expect(p.totalShares.toNumber()).to.eq(USDC(90));
      expect(p.reserves.toNumber()).to.eq(USDC(90));
      expect(await balance(vault)).to.eq(USDC(90));
    });

    it("contribute raises reserves without shares, so later LPs get fewer shares", async () => {
      await program.methods
        .contribute(new BN(USDC(10)))
        .accountsPartial({
          contributor: admin.publicKey,
          pool,
          vault,
          contributorToken: adminToken,
        })
        .rpc();
      let p = await poolState();
      expect(p.reserves.toNumber()).to.eq(USDC(100));
      expect(p.totalShares.toNumber()).to.eq(USDC(90));

      // 10 USDC buys 10 * 90 / 100 = 9 shares now.
      await program.methods
        .deposit(new BN(USDC(10)))
        .accountsPartial({
          depositor: lp2.publicKey,
          pool,
          vault,
          depositorToken: lp2Token,
        })
        .signers([lp2])
        .rpc();
      const position = pda(
        Buffer.from("lp"),
        pool.toBuffer(),
        lp2.publicKey.toBuffer(),
      );
      expect(
        (await program.account.lpPosition.fetch(position)).shares.toNumber(),
      ).to.eq(USDC(9));
      p = await poolState();
      expect(p.reserves.toNumber()).to.eq(USDC(110));
      expect(await balance(vault)).to.eq(USDC(110));
    });

    it("rejects zero amounts and withdrawing more shares than owned", async () => {
      await expectFail(
        program.methods
          .deposit(new BN(0))
          .accountsPartial({
            depositor: admin.publicKey,
            pool,
            vault,
            depositorToken: adminToken,
          })
          .rpc(),
        "ZeroAmount",
      );
      await expectFail(
        program.methods
          .withdraw(new BN(0))
          .accountsPartial({
            owner: admin.publicKey,
            pool,
            vault,
            ownerToken: adminToken,
          })
          .rpc(),
        "ZeroAmount",
      );
      await expectFail(
        program.methods
          .contribute(new BN(0))
          .accountsPartial({
            contributor: admin.publicKey,
            pool,
            vault,
            contributorToken: adminToken,
          })
          .rpc(),
        "ZeroAmount",
      );
      // 1 micro-USDC buys 0.9 shares at the current price, which rounds down to none.
      await expectFail(
        program.methods
          .deposit(new BN(1))
          .accountsPartial({
            depositor: lp2.publicKey,
            pool,
            vault,
            depositorToken: lp2Token,
          })
          .signers([lp2])
          .rpc(),
        "ZeroShares",
      );
      await expectFail(
        program.methods
          .withdraw(new BN(USDC(10)))
          .accountsPartial({
            owner: lp2.publicKey,
            pool,
            vault,
            ownerToken: lp2Token,
          })
          .signers([lp2])
          .rpc(),
        "InsufficientShares",
      );
    });

    it("rejects someone else's position, a wrong vault and a wrong mint", async () => {
      const before = await poolState();
      const vaultBefore = await balance(vault);
      const lp2SharesBefore = (
        await program.account.lpPosition.fetch(lpPosition(lp2.publicKey))
      ).shares;

      // Mallory can't burn lp2's shares by passing lp2's position.
      await expectFail(
        withdraw(1, mallory, {
          position: lpPosition(lp2.publicKey),
          ownerToken: malloryToken,
        }),
        "ConstraintSeeds",
      );
      // The admin can't withdraw into a token account it doesn't own.
      await expectFail(
        withdraw(1, admin, { ownerToken: lp2Token }),
        "ConstraintTokenOwner",
      );
      // Deposits and contributions only go to the pool's own vault.
      await expectFail(
        deposit(USDC(1), admin, { vault: lp2Token }),
        "ConstraintAddress",
      );
      await expectFail(
        contribute(USDC(1), { vault: adminToken }),
        "ConstraintAddress",
      );
      // Token accounts of another mint are rejected everywhere.
      await expectFail(
        deposit(USDC(1), admin, { depositorToken: adminOtherToken }),
        "ConstraintTokenMint",
      );
      await expectFail(
        contribute(USDC(1), { contributorToken: adminOtherToken }),
        "ConstraintTokenMint",
      );
      await expectFail(
        withdraw(1, admin, { ownerToken: adminOtherToken }),
        "ConstraintTokenMint",
      );

      const after = await poolState();
      expect(after.reserves.toNumber()).to.eq(before.reserves.toNumber());
      expect(after.totalShares.toNumber()).to.eq(before.totalShares.toNumber());
      expect(await balance(vault)).to.eq(vaultBefore);
      const lp2SharesAfter = (
        await program.account.lpPosition.fetch(lpPosition(lp2.publicKey))
      ).shares;
      expect(lp2SharesAfter.toNumber()).to.eq(lp2SharesBefore.toNumber());
    });
  });

  describe("policies and claims", () => {
    let policy1: PublicKey;
    let start1: number;

    it("only the agent can create policies", async () => {
      await expectFail(
        createPolicy(HEADPHONES, "demo", "order-1", 6_000, mallory),
        "UnauthorizedAgent",
      );
      await expectFail(
        createPolicy(HEADPHONES, "demo", "order-0", 0),
        "ZeroAmount",
      );
    });

    it("creates a policy signed by the agent", async () => {
      policy1 = await createPolicy(HEADPHONES, "demo", "order-1", 6_000); // $60.00
      const pol = await policyState(policy1);
      start1 = pol.startTs.toNumber();
      expect(pol.user.toBase58()).to.eq(user.publicKey.toBase58());
      expect(pol.productHash).to.deep.eq(productHash(HEADPHONES));
      expect(pol.purchasePrice.toNumber()).to.eq(6_000);
      expect(pol.capCents.toNumber()).to.eq(500);
      expect(pol.expiryTs.toNumber()).to.eq(start1 + 30 * 24 * 3600);
      expect(pol.minAttestationGapSecs.toNumber()).to.eq(2);
      expect(pol.status).to.deep.eq({ active: {} });
      const p = await poolState();
      expect(p.outstandingExposure.toNumber()).to.eq(USDC(5));
      expect(p.policyCount.toNumber()).to.eq(1);
    });

    it("rejects a second policy for the same order", async () => {
      await expectFail(
        createPolicy(HEADPHONES, "demo", "order-1", 6_000),
        "already in use",
      );
    });

    it("enforces the exposure limit on new policies", async () => {
      await updatePool({ maxExposureRatioBps: 1 });
      await expectFail(
        createPolicy(HEADPHONES, "demo", "order-x", 6_000),
        "ExposureLimit",
      );
      await updatePool();
    });

    it("blocks withdrawals that would break the exposure limit", async () => {
      // Exposure is 5 USDC. At 10% the pool must keep 50 USDC, so withdrawing
      // all 90 admin shares (100 of 110 USDC) must fail.
      await updatePool({ maxExposureRatioBps: 1_000 });
      await expectFail(
        program.methods
          .withdraw(new BN(USDC(90)))
          .accountsPartial({
            owner: admin.publicKey,
            pool,
            vault,
            ownerToken: adminToken,
          })
          .rpc(),
        "ExposureLimit",
      );
      await updatePool();
    });

    it("only the agent can attest, and observed_ts must be recent", async () => {
      await expectFail(
        attest(HEADPHONES, 5_375, start1 + 1, mallory),
        "UnauthorizedAgent",
      );
      await expectFail(attest(HEADPHONES, 0, start1 + 1), "ZeroAmount");
      // Allowed window: [now - 3600, now + 60].
      const now = await chainNow();
      await expectFail(attest(HEADPHONES, 5_375, now + 120), "BadObservedTs");
      await expectFail(attest(HEADPHONES, 5_375, now - 3_700), "BadObservedTs");
    });

    let a1: PublicKey, a2: PublicKey, a3: PublicKey;
    let aBefore: PublicKey, aNoDrop: PublicKey, aOther: PublicKey;

    it("stores attestations", async () => {
      aBefore = await attest(HEADPHONES, 5_375, start1 - 5); // before the policy started
      a1 = await attest(HEADPHONES, 5_375, start1 + 1); // $53.75
      a2 = await attest(HEADPHONES, 5_375, start1 + 2);
      a3 = await attest(HEADPHONES, 5_375, start1 + 3);
      aNoDrop = await attest(HEADPHONES, 6_000, start1 + 4);
      aOther = await attest(KEYBOARD, 10_000, start1 + 5); // different product
      const a = await program.account.priceAttestation.fetch(a1);
      expect(a.agent.toBase58()).to.eq(agent.publicKey.toBase58());
      expect(a.price.toNumber()).to.eq(5_375);
      expect(a.observedTs.toNumber()).to.eq(start1 + 1);
    });

    it("rejects claims that break the rules", async () => {
      await expectFail(claim(policy1, a1, a2), "AttestationGapTooShort"); // 1s < 2s
      await expectFail(claim(policy1, a3, a1), "AttestationGapTooShort"); // wrong order
      await expectFail(claim(policy1, a1, a1), "AttestationGapTooShort"); // same one twice
      await expectFail(claim(policy1, aBefore, a3), "AttestationOutsideWindow");
      await expectFail(claim(policy1, a1, aNoDrop), "NoPriceDrop");
      await expectFail(claim(policy1, a1, aOther), "AttestationMismatch");
      // The same checks apply to the first attestation.
      await expectFail(claim(policy1, aOther, a3), "AttestationMismatch");
      await expectFail(claim(policy1, aNoDrop, a3), "NoPriceDrop");
    });

    it("rejects a payout to someone else's token account", async () => {
      await expectFail(
        claim(policy1, a1, a3, agent, lp2Token),
        "ConstraintTokenOwner",
      );
    });

    it("rejects a wrong vault and a token account of another mint", async () => {
      await expectFail(
        claim(policy1, a1, a3, agent, undefined, adminToken),
        "ConstraintAddress",
      );
      await expectFail(
        claim(policy1, a1, a3, agent, userOtherToken),
        "ConstraintTokenMint",
      );
      expect((await policyState(policy1)).status).to.deep.eq({ active: {} });
    });

    it("lets only the agent or the policy's user claim", async () => {
      await expectFail(claim(policy1, a1, a3, mallory), "UnauthorizedClaimer");
    });

    it("rejects attestations signed by a replaced agent", async () => {
      await updatePool({ agent: mallory.publicKey });
      await expectFail(claim(policy1, a1, a3, user), "AttestationMismatch");
      await updatePool();
    });

    it("pays min(difference, cap) to the user and closes the policy", async () => {
      const before = await poolState();
      await claim(policy1, a1, a3); // signed by the agent
      // The 625-cent difference is limited to the configured 500-cent cap.
      expect(await balance(userToken)).to.eq(USDC(5));
      const pol = await policyState(policy1);
      expect(pol.status).to.deep.eq({ paid: {} });
      expect(pol.payoutUsdc.toNumber()).to.eq(USDC(5));
      const p = await poolState();
      expect(p.reserves.toNumber()).to.eq(before.reserves.toNumber() - USDC(5));
      expect(p.outstandingExposure.toNumber()).to.eq(0);
      expect(p.totalPaid.toNumber()).to.eq(USDC(5));
      expect(await balance(vault)).to.eq(p.reserves.toNumber());
    });

    it("can't be claimed twice", async () => {
      await expectFail(claim(policy1, a1, a3), "PolicyNotActive");
    });

    it("pays the exact converted difference below the cap", async () => {
      const policy2 = await createPolicy(KEYBOARD, "demo", "order-2", 1_250); // $12.50
      const start = (await policyState(policy2)).startTs.toNumber();
      const a = await attest(KEYBOARD, 1_225, start + 10);
      const b = await attest(KEYBOARD, 1_200, start + 12);
      const before = await balance(userToken);
      await claim(policy2, a, b, user); // the user can claim for themselves
      // Pays on the higher lower price: the 25-cent difference is $0.25.
      expect((await balance(userToken)) - before).to.eq(USDC(0.25));
    });

    it("lets only the agent close an attestation and reclaim its rent", async () => {
      await expectFail(
        program.methods
          .closeAttestation()
          .accountsPartial({ pool, agent: mallory.publicKey, attestation: a2 })
          .signers([mallory])
          .rpc(),
        "UnauthorizedAgent",
      );
      const before = await conn.getBalance(agent.publicKey);
      await program.methods
        .closeAttestation()
        .accountsPartial({ pool, agent: agent.publicKey, attestation: a2 })
        .signers([agent])
        .rpc();
      expect(await conn.getAccountInfo(a2)).to.eq(null);
      expect(await conn.getBalance(agent.publicKey)).to.be.greaterThan(before);
    });

    it("withdraws at the current share price after contributions and payouts", async () => {
      // Reserves are 110 - 5 - 0.25 = 104.75 USDC for 99,000,000 shares.
      let p = await poolState();
      expect(p.reserves.toNumber()).to.eq(104_750_000);
      expect(p.totalShares.toNumber()).to.eq(99_000_000);
      const before = await balance(lp2Token);
      await program.methods
        .withdraw(new BN(9_000_000))
        .accountsPartial({
          owner: lp2.publicKey,
          pool,
          vault,
          ownerToken: lp2Token,
        })
        .signers([lp2])
        .rpc();
      // 9,000,000 * 104,750,000 / 99,000,000 = 9,522,727.27, rounded down.
      expect((await balance(lp2Token)) - before).to.eq(9_522_727);
      p = await poolState();
      expect(p.reserves.toNumber()).to.eq(95_227_273);
      expect(p.totalShares.toNumber()).to.eq(2_21_250);
      expect(await balance(vault)).to.eq(p.reserves.toNumber());
    });

    it("keeps a policy's cap and gap when the pool config changes later", async () => {
      const pol = await createPolicy(HEADPHONES, "demo", "order-cap", 6_000);
      const start = (await policyState(pol)).startTs.toNumber();
      await updatePool({
        capCents: new BN(100),
        minAttestationGapSecs: new BN(1),
      });
      const a = await attest(HEADPHONES, 5_375, start + 1);
      const b1 = await attest(HEADPHONES, 5_375, start + 2);
      const b2 = await attest(HEADPHONES, 5_375, start + 3);
      // The pool gap is now 1s, but this policy was created with 2s.
      await expectFail(claim(pol, a, b1), "AttestationGapTooShort");
      const exposureBefore = (await poolState()).outstandingExposure.toNumber();
      const before = await balance(userToken);
      await claim(pol, a, b2);
      expect((await balance(userToken)) - before).to.eq(USDC(5)); // not the new $1 cap
      expect((await poolState()).outstandingExposure.toNumber()).to.eq(
        exposureBefore - USDC(5),
      );
      await updatePool();
    });

    // From here on, tests assert changes (deltas), not totals.

    it("needs the first attestation after the start, not at it", async () => {
      const pol = await createPolicy(U("w1"), "demo", "order-w1", 2_500);
      const s = (await policyState(pol)).startTs.toNumber();
      const atStart = await attest(U("w1"), 2_250, s);
      const a = await attest(U("w1"), 2_250, s + 1);
      const b = await attest(U("w1"), 2_250, s + 3);
      // Both gaps (3s and 2s) meet the 2s minimum, so only the window check can fail here.
      await expectFail(claim(pol, atStart, b), "AttestationOutsideWindow");
      const before = await balance(userToken);
      await claim(pol, a, b);
      expect((await balance(userToken)) - before).to.eq(USDC(2.5)); // $2.50 price drop / baisse de 2,50 $
    });

    it("accepts a second attestation at expiry, not a second later", async () => {
      await updatePool({ policyDurationSecs: new BN(3) });
      const pol = await createPolicy(U("w2"), "demo", "order-w2", 2_500);
      const s = (await policyState(pol)).startTs.toNumber();
      const a = await attest(U("w2"), 2_250, s + 1);
      const atExpiry = await attest(U("w2"), 2_250, s + 3);
      const afterExpiry = await attest(U("w2"), 2_250, s + 4);
      await expectFail(claim(pol, a, afterExpiry), "AttestationOutsideWindow");
      const before = await balance(userToken);
      await claim(pol, a, atExpiry);
      expect((await balance(userToken)) - before).to.eq(USDC(2.5));
      await updatePool();
    });

    it("converts USD cents to micro-USDC exactly", async () => {
      const pol = await createPolicy(U("r1"), "demo", "order-r1", 1_250);
      const s = (await policyState(pol)).startTs.toNumber();
      const a = await attest(U("r1"), 1_150, s + 1);
      const b = await attest(U("r1"), 1_150, s + 3);
      const before = await balance(userToken);
      await claim(pol, a, b);
      expect((await balance(userToken)) - before).to.eq(USDC(1));
    });

    it("lets one pair of attestations pay every policy on that product, once each", async () => {
      const exposureBefore = (await poolState()).outstandingExposure.toNumber();
      const p1 = await createPolicy(U("dup"), "demo", "order-dup-1", 1_250);
      const p2 = await createPolicy(U("dup"), "demo", "order-dup-2", 1_250);
      const s = Math.max(
        (await policyState(p1)).startTs.toNumber(),
        (await policyState(p2)).startTs.toNumber(),
      );
      const a = await attest(U("dup"), 1_225, s + 1);
      const b = await attest(U("dup"), 1_225, s + 3);
      const before = await poolState();
      const userBefore = await balance(userToken);
      await claim(p1, a, b);
      await claim(p2, a, b, user);
      // A $0.25 price drop pays $0.25 USDC per policy. / Une baisse de 0,25 $ verse 0,25 USDC par police.
      expect((await balance(userToken)) - userBefore).to.eq(USDC(0.5));
      const after = await poolState();
      expect(after.totalPaid.toNumber() - before.totalPaid.toNumber()).to.eq(
        USDC(0.5),
      );
      expect(before.reserves.toNumber() - after.reserves.toNumber()).to.eq(
        USDC(0.5),
      );
      expect(after.outstandingExposure.toNumber()).to.eq(exposureBefore);
      await expectFail(claim(p1, a, b), "PolicyNotActive");
    });

    it("rejects a duplicate attestation and a closed one, and uses a resubmitted price", async () => {
      const pol = await createPolicy(U("c1"), "demo", "order-c1", 6_000);
      const s = (await policyState(pol)).startTs.toNumber();
      const a = await attest(U("c1"), 5_375, s + 1);
      const b = await attest(U("c1"), 5_375, s + 3);
      await expectFail(attest(U("c1"), 5_375, s + 3), "already in use");

      await program.methods
        .closeAttestation()
        .accountsPartial({ pool, agent: agent.publicKey, attestation: b })
        .signers([agent])
        .rpc();
      const exposureBefore = (await poolState()).outstandingExposure.toNumber();
      await expectFail(claim(pol, a, b), "AccountNotInitialized");
      expect((await poolState()).outstandingExposure.toNumber()).to.eq(
        exposureBefore,
      );
      expect((await policyState(pol)).status).to.deep.eq({ active: {} });

      // The agent can post that timestamp again after the price went back up.
      const b2 = await attest(U("c1"), 5_750, s + 3);
      expect(b2.toBase58()).to.eq(b.toBase58());
      expect(
        (await program.account.priceAttestation.fetch(b2)).price.toNumber(),
      ).to.eq(5_750);
      const before = await balance(userToken);
      await claim(pol, a, b2);
      // Pays on the higher price: $60.00 - $57.50 = $2.50 USDC.
      // Verse sur le prix le plus élevé : 60,00 $ - 57,50 $ = 2,50 USDC.
      expect((await balance(userToken)) - before).to.eq(USDC(2.5));
    });

    it("allows exposure up to exactly the limit, and expiry gives the room back", async () => {
      const p0 = await poolState();
      const R = p0.reserves.toNumber();
      const E = p0.outstandingExposure.toNumber();
      // A 100% limit makes the limit exactly the reserves. Short windows so expiry is quick.
      const T = {
        maxExposureRatioBps: 10_000,
        policyDurationSecs: new BN(1),
        claimGraceSecs: new BN(1),
      };

      await updatePool({
        ...T,
        capCents: new BN(Math.floor((R - E) / 10_000) + 1),
      });
      await expectFail(
        createPolicy(U("x1"), "demo", "order-x-over", 2_500),
        "ExposureLimit",
      );

      await updatePool({
        ...T,
        capCents: new BN(Math.floor((R - E) / 10_000)),
      });
      const big = await createPolicy(U("x1"), "demo", "order-x-big", 2_500);
      expect((await poolState()).outstandingExposure.toNumber()).to.eq(R);

      // At the limit: no new policy, and no withdrawal.
      await updatePool({ ...T, capCents: new BN(1) });
      await expectFail(
        createPolicy(U("x1"), "demo", "order-x-full", 2_500),
        "ExposureLimit",
      );
      await expectFail(withdraw(USDC(1)), "ExposureLimit");

      // Even an over-exposed pool can expire a policy. It releases the policy's own cap.
      await updatePool({ ...T, maxExposureRatioBps: 1 });
      await waitPast((await policyState(big)).expiryTs.toNumber() + 1);
      await expire(big);
      expect((await poolState()).outstandingExposure.toNumber()).to.eq(E);

      // The room is back.
      await updatePool({ ...T, capCents: new BN(100) });
      const small = await createPolicy(U("x1"), "demo", "order-x-small", 2_500);
      await waitPast((await policyState(small)).expiryTs.toNumber() + 1);
      await expire(small);
      expect((await poolState()).outstandingExposure.toNumber()).to.eq(E);
      await updatePool();
    });
  });

  describe("expiry", () => {
    it("can't expire a policy inside its window or grace period", async () => {
      const pol = await createPolicy(MOUSE, "demo", "order-3", 2_500);
      await expectFail(expire(pol), "PolicyNotExpired");
    });

    it("can still be claimed, and not expired, during the grace period", async () => {
      await updatePool({
        policyDurationSecs: new BN(3),
        claimGraceSecs: new BN(3_600),
      });
      const pol = await createPolicy(LAMP, "demo", "order-5", 2_500);
      const start = (await policyState(pol)).startTs.toNumber();
      const a = await attest(LAMP, 2_250, start + 1);
      const b = await attest(LAMP, 2_250, start + 3);
      while ((await chainNow()) <= start + 3) await sleep(500);
      await expectFail(expire(pol), "PolicyNotExpired");
      const before = await balance(userToken);
      await claim(pol, a, b);
      // A $2.50 USD-cent drop pays $2.50 USDC. / Une baisse de 250 cents USD verse 2,50 USDC.
      expect((await balance(userToken)) - before).to.eq(USDC(2.5));
      await updatePool();
    });

    it("expires after the window plus grace, and releases exposure", async () => {
      await updatePool({
        policyDurationSecs: new BN(1),
        claimGraceSecs: new BN(1),
      });
      const pol = await createPolicy(MOUSE, "demo", "order-4", 2_500);
      const start = (await policyState(pol)).startTs.toNumber();
      const a = await attest(MOUSE, 2_250, start + 1);
      const exposureBefore = (await poolState()).outstandingExposure.toNumber();

      // Wait until the chain clock is past expiry (start + 1) plus grace (1s).
      while ((await chainNow()) <= start + 2) await sleep(500);
      const late = await attest(MOUSE, 2_250, await chainNow());
      await expectFail(claim(pol, a, late), "AttestationOutsideWindow");

      await expire(pol);
      expect((await policyState(pol)).status).to.deep.eq({ expired: {} });
      expect((await poolState()).outstandingExposure.toNumber()).to.eq(
        exposureBefore - USDC(5),
      );
      await expectFail(expire(pol), "PolicyNotActive");
      await expectFail(claim(pol, a, late), "PolicyNotActive");
      await updatePool();
    });

    it("can still be claimed after the grace period until someone expires it, then not expired", async () => {
      // INTERFACES §4: a claim stays possible until expire_policy is called.
      await updatePool({
        policyDurationSecs: new BN(3),
        claimGraceSecs: new BN(1),
      });
      const pol = await createPolicy(U("e1"), "demo", "order-6", 2_500);
      const s = (await policyState(pol)).startTs.toNumber();
      const a = await attest(U("e1"), 2_250, s + 1);
      const b = await attest(U("e1"), 2_250, s + 3);
      await waitPast(s + 3 + 1); // past expiry plus grace

      const exposureBefore = (await poolState()).outstandingExposure.toNumber();
      const before = await balance(userToken);
      await claim(pol, a, b);
      expect((await balance(userToken)) - before).to.eq(USDC(2.5));
      expect((await policyState(pol)).status).to.deep.eq({ paid: {} });
      expect((await poolState()).outstandingExposure.toNumber()).to.eq(
        exposureBefore - USDC(5),
      );

      // A paid policy can't be expired, so its exposure isn't released twice.
      await expectFail(expire(pol), "PolicyNotActive");
      expect((await poolState()).outstandingExposure.toNumber()).to.eq(
        exposureBefore - USDC(5),
      );
      expect((await policyState(pol)).status).to.deep.eq({ paid: {} });
      await updatePool();
    });
  });

  // Runs last: it empties the pool.
  describe("drained pool", () => {
    it("refuses deposits while shares exist but reserves are zero, until money comes back", async () => {
      // Pay out the last active policy (order-3, from the expiry tests) so exposure is 0.
      const order3 = policyPda("demo", "order-3");
      const now = await chainNow();
      const a = await attest(MOUSE, 1_000, now + 1);
      const b = await attest(MOUSE, 1_000, now + 3);
      await claim(order3, a, b);
      expect((await poolState()).outstandingExposure.toNumber()).to.eq(0);

      // One policy that pays out everything in the pool.
      const R = (await poolState()).reserves.toNumber();
      await updatePool({
        maxExposureRatioBps: 10_000,
        capCents: new BN(Math.floor(R / 10_000)),
      });
      const pol = await createPolicy(
        U("drain"),
        "demo",
        "order-drain",
        100_000,
      );
      const s = (await policyState(pol)).startTs.toNumber();
      const da = await attest(U("drain"), 2_500, s + 1);
      const db = await attest(U("drain"), 2_500, s + 3);
      await claim(pol, da, db);
      let p = await poolState();
      expect(p.reserves.toNumber()).to.eq(0);
      expect(p.totalShares.toNumber()).to.be.greaterThan(0);
      expect(await balance(vault)).to.eq(0);

      // A new LP would share their deposit with worthless shares, so it's refused.
      await expectFail(deposit(USDC(1), lp2), "PoolDepleted");

      // A contribution gives the shares value again, and deposits work at that price.
      await contribute(USDC(10));
      const S = (await poolState()).totalShares.toNumber();
      const lp2Before = (
        await program.account.lpPosition.fetch(lpPosition(lp2.publicKey))
      ).shares.toNumber();
      await deposit(USDC(1), lp2);
      const lp2After = (
        await program.account.lpPosition.fetch(lpPosition(lp2.publicKey))
      ).shares.toNumber();
      expect(lp2After - lp2Before).to.eq(Math.floor((USDC(1) * S) / USDC(10)));
      p = await poolState();
      expect(p.reserves.toNumber()).to.eq(USDC(11));
      expect(await balance(vault)).to.eq(USDC(11));
      await updatePool();
    });
  });

  // Runs after "drained pool": every LP leaves, then the pool starts over.
  describe("empty pool", () => {
    const shares = async (owner: Keypair) =>
      (
        await program.account.lpPosition.fetch(lpPosition(owner.publicKey))
      ).shares.toNumber();

    it("takes everything out with the last withdrawal, then refuses contributions and tiny first deposits", async () => {
      expect((await poolState()).outstandingExposure.toNumber()).to.eq(0);
      await withdraw(await shares(admin), admin);
      await withdraw(await shares(lp2), lp2);
      let p = await poolState();
      expect(p.totalShares.toNumber()).to.eq(0);
      expect(p.reserves.toNumber()).to.eq(0);
      expect(await balance(vault)).to.eq(0);

      // Nobody holds shares, so a contribution would go to whoever deposits next.
      await expectFail(contribute(USDC(5)), "NoShares");
      // A first share of 1 micro-USDC could be inflated by a contribution afterwards.
      await expectFail(deposit(1, lp2), "DepositTooSmall");
      await expectFail(deposit(USDC(1) - 1, lp2), "DepositTooSmall");
      p = await poolState();
      expect(p.totalShares.toNumber()).to.eq(0);
      expect(p.reserves.toNumber()).to.eq(0);
    });

    it("mints 1:1 for a first deposit of at least 1 USDC, and takes contributions again", async () => {
      await deposit(USDC(1), lp2);
      expect(await shares(lp2)).to.eq(USDC(1));
      await deposit(USDC(19), admin);
      expect(await shares(admin)).to.eq(USDC(19));
      await contribute(USDC(5));
      const p = await poolState();
      expect(p.totalShares.toNumber()).to.eq(USDC(20));
      expect(p.reserves.toNumber()).to.eq(USDC(25));
      expect(await balance(vault)).to.eq(USDC(25));
    });

    it("pays the cap when the drop is too large to convert", async () => {
      // 1e17 USD cents * 10,000 micro-USDC/cent exceeds u64::MAX, so conversion would overflow.
      // 1e17 cents USD * 10 000 micro-USDC/cent dépasse u64::MAX et ferait déborder la conversion.
      const pol = await createPolicy(
        U("huge"),
        "demo",
        "order-huge",
        new BN("100000000000000000"),
      );
      const s = (await policyState(pol)).startTs.toNumber();
      const a = await attest(U("huge"), 1, s + 1);
      const b = await attest(U("huge"), 1, s + 3);
      const before = await balance(userToken);
      await claim(pol, a, b);
      expect((await balance(userToken)) - before).to.eq(USDC(5));
      const pol2 = await policyState(pol);
      expect(pol2.status).to.deep.eq({ paid: {} });
      expect(pol2.payoutUsdc.toNumber()).to.eq(USDC(5));
      expect((await poolState()).reserves.toNumber()).to.eq(USDC(20));
    });
  });
});
