//! Wax: automatic price-drop refunds paid in USDC.
//!
//! Liquidity providers fund a pool. The price agent co-signs each policy with the
//! price it observed at purchase time and later submits signed price attestations.
//! The agent (or the policy's user) calls `claim` with two attestations at least
//! `min_attestation_gap_secs` apart that show a lower price; the pool pays the
//! USD-cent difference up to the policy cap, converted to micro-USDC.
//!
//! The contract with the agent, web app and extension is docs/INTERFACES.md.

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

pub mod error;
pub mod state;

use error::WaxError;
use state::*;

declare_id!("Hqz7VhfujcK97uDEcspPab7TDUXMYLmsv68PLwkRTauu");

pub const POOL_SEED: &[u8] = b"pool";
pub const VAULT_SEED: &[u8] = b"vault";
pub const LP_SEED: &[u8] = b"lp";
pub const POLICY_SEED: &[u8] = b"policy";
pub const ATTESTATION_SEED: &[u8] = b"attestation";

/// How far in the future an attestation's `observed_ts` may be (clock skew).
pub const MAX_FUTURE_SKEW_SECS: i64 = 60;
/// How old an attestation's `observed_ts` may be when it is submitted. This keeps
/// the gap between two attestations close to real elapsed time.
pub const MAX_ATTESTATION_AGE_SECS: i64 = 3_600;
/// Smallest first deposit into a pool with no shares: 1 USDC, so the first shares are
/// too many to inflate with a contribution and round later depositors down to nothing.
pub const MIN_FIRST_DEPOSIT: u64 = 1_000_000;

#[program]
pub mod wax {
    use super::*;

    /// One-time setup. Only the program's upgrade authority can call it.
    pub fn initialize_pool(ctx: Context<InitializePool>, params: PoolParams) -> Result<()> {
        params.validate()?;
        let pool = &mut ctx.accounts.pool;
        pool.admin = ctx.accounts.admin.key();
        pool.usdc_mint = ctx.accounts.usdc_mint.key();
        pool.vault = ctx.accounts.vault.key();
        pool.apply(&params);
        pool.total_shares = 0;
        pool.reserves = 0;
        pool.outstanding_exposure = 0;
        pool.total_paid = 0;
        pool.policy_count = 0;
        pool.bump = ctx.bumps.pool;
        pool.vault_bump = ctx.bumps.vault;
        Ok(())
    }

    /// Admin updates the config (agent key, cap, windows, exposure ratio).
    /// Existing policies keep the cap, expiry and attestation gap they were created with.
    pub fn update_pool(ctx: Context<UpdatePool>, params: PoolParams) -> Result<()> {
        params.validate()?;
        let pool = &mut ctx.accounts.pool;
        pool.apply(&params);
        Ok(())
    }

    /// LP deposit: mints shares at the current share price (1:1 for the first deposit).
    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        require!(amount > 0, WaxError::ZeroAmount);
        let pool = &mut ctx.accounts.pool;
        let shares = if pool.total_shares == 0 {
            // Can't happen while `contribute` needs shares (the last withdrawal takes all
            // reserves), but 1:1 shares here would hand the depositor money that isn't theirs.
            require!(pool.reserves == 0, WaxError::PoolNotEmpty);
            require!(amount >= MIN_FIRST_DEPOSIT, WaxError::DepositTooSmall);
            amount
        } else {
            // Shares exist but are worth nothing: a new deposit would be shared with them.
            require!(pool.reserves > 0, WaxError::PoolDepleted);
            mul_div(amount, pool.total_shares, pool.reserves)?
        };
        require!(shares > 0, WaxError::ZeroShares);

        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.depositor_token.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.depositor.to_account_info(),
                },
            ),
            amount,
        )?;

        let position = &mut ctx.accounts.position;
        position.pool = pool.key();
        position.owner = ctx.accounts.depositor.key();
        position.bump = ctx.bumps.position;
        position.shares = add(position.shares, shares)?;
        pool.total_shares = add(pool.total_shares, shares)?;
        pool.reserves = add(pool.reserves, amount)?;

        emit!(PoolFunded {
            from: ctx.accounts.depositor.key(),
            amount,
            shares,
            reserves: pool.reserves,
        });
        Ok(())
    }

    /// LP withdrawal: burns shares for their USDC value, if the exposure limit still holds.
    pub fn withdraw(ctx: Context<Withdraw>, shares: u64) -> Result<()> {
        require!(shares > 0, WaxError::ZeroAmount);
        let position = &mut ctx.accounts.position;
        require!(position.shares >= shares, WaxError::InsufficientShares);

        let pool = &mut ctx.accounts.pool;
        let amount = mul_div(shares, pool.reserves, pool.total_shares)?;
        let new_reserves = sub(pool.reserves, amount)?;
        require!(
            pool.exposure_ok(pool.outstanding_exposure, new_reserves),
            WaxError::ExposureLimit
        );

        position.shares = sub(position.shares, shares)?;
        pool.total_shares = sub(pool.total_shares, shares)?;
        pool.reserves = new_reserves;

        pay_from_vault(
            pool,
            &ctx.accounts.vault,
            &ctx.accounts.owner_token,
            &ctx.accounts.token_program,
            amount,
        )?;

        emit!(PoolWithdrawn {
            to: ctx.accounts.owner.key(),
            amount,
            shares,
            reserves: pool.reserves,
        });
        Ok(())
    }

    /// Adds USDC to the pool without minting shares (e.g. affiliate commissions).
    /// This raises the value of existing LP shares. With no shares there's no one to
    /// raise it for, and the next depositor's 1:1 shares would take it, so it's refused.
    pub fn contribute(ctx: Context<Contribute>, amount: u64) -> Result<()> {
        require!(amount > 0, WaxError::ZeroAmount);
        require!(ctx.accounts.pool.total_shares > 0, WaxError::NoShares);
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.contributor_token.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.contributor.to_account_info(),
                },
            ),
            amount,
        )?;
        let pool = &mut ctx.accounts.pool;
        pool.reserves = add(pool.reserves, amount)?;
        emit!(PoolFunded {
            from: ctx.accounts.contributor.key(),
            amount,
            shares: 0,
            reserves: pool.reserves,
        });
        Ok(())
    }

    /// Creates a policy. The agent signs, using the price it observed at purchase time.
    /// `user` only receives the payout and doesn't sign.
    /// Prices are integer USD cents; one cent equals 10,000 micro-USDC.
    pub fn create_policy(
        ctx: Context<CreatePolicy>,
        user: Pubkey,
        product_hash: [u8; 32],
        order_ref_hash: [u8; 32],
        purchase_price: u64,
    ) -> Result<()> {
        require!(purchase_price > 0, WaxError::ZeroAmount);
        let pool = &mut ctx.accounts.pool;
        let cap_cents = pool.cap_for_purchase(purchase_price)?;
        let cap_usdc = cents_to_micro_usdc(cap_cents)?;
        let new_exposure = add(pool.outstanding_exposure, cap_usdc)?;
        require!(
            pool.exposure_ok(new_exposure, pool.reserves),
            WaxError::ExposureLimit
        );

        let now = Clock::get()?.unix_timestamp;
        let policy = &mut ctx.accounts.policy;
        policy.user = user;
        policy.product_hash = product_hash;
        policy.order_ref_hash = order_ref_hash;
        policy.purchase_price = purchase_price;
        policy.cap_cents = cap_cents;
        policy.premium = 0;
        policy.start_ts = now;
        policy.expiry_ts = now
            .checked_add(pool.policy_duration_secs)
            .ok_or(WaxError::MathOverflow)?;
        policy.min_attestation_gap_secs = pool.min_attestation_gap_secs;
        policy.status = PolicyStatus::Active;
        policy.payout_usdc = 0;
        policy.bump = ctx.bumps.policy;

        pool.outstanding_exposure = new_exposure;
        pool.policy_count = add(pool.policy_count, 1)?;

        emit!(PolicyCreated {
            policy: policy.key(),
            user,
            product_hash,
            order_ref_hash,
            purchase_price,
            cap_cents,
            start_ts: policy.start_ts,
            expiry_ts: policy.expiry_ts,
        });
        Ok(())
    }

    /// Stores an agent-signed price observation on-chain.
    pub fn submit_attestation(
        ctx: Context<SubmitAttestation>,
        product_hash: [u8; 32],
        price: u64,
        observed_ts: i64,
    ) -> Result<()> {
        require!(price > 0, WaxError::ZeroAmount);
        let now = Clock::get()?.unix_timestamp;
        require!(
            observed_ts <= now + MAX_FUTURE_SKEW_SECS
                && observed_ts >= now - MAX_ATTESTATION_AGE_SECS,
            WaxError::BadObservedTs
        );

        let a = &mut ctx.accounts.attestation;
        a.agent = ctx.accounts.agent.key();
        a.product_hash = product_hash;
        a.price = price;
        a.observed_ts = observed_ts;
        a.bump = ctx.bumps.attestation;

        emit!(AttestationSubmitted {
            attestation: a.key(),
            product_hash,
            price,
            observed_ts,
        });
        Ok(())
    }

    /// Pays the price difference for two attestations that show a lower price at least
    /// the policy's gap apart. Only the agent or the policy's user can call it, so a
    /// third party can't settle a policy on a worse pair than the one the user is owed.
    /// The program can't see what the price did between the two attestations: the agent
    /// closes stale attestations when a price recovers (docs/INTERFACES.md section 4).
    pub fn claim(ctx: Context<Claim>) -> Result<()> {
        let pool = &mut ctx.accounts.pool;
        let policy = &mut ctx.accounts.policy;
        let a = &ctx.accounts.attestation_a;
        let b = &ctx.accounts.attestation_b;

        require!(policy.status == PolicyStatus::Active, WaxError::PolicyNotActive);
        for att in [a, b] {
            require!(
                att.product_hash == policy.product_hash && att.agent == pool.agent,
                WaxError::AttestationMismatch
            );
            require!(att.price < policy.purchase_price, WaxError::NoPriceDrop);
        }
        require!(
            a.observed_ts > policy.start_ts && b.observed_ts <= policy.expiry_ts,
            WaxError::AttestationOutsideWindow
        );
        // Checked, not plain subtraction: b may be earlier than a.
        let gap = b
            .observed_ts
            .checked_sub(a.observed_ts)
            .ok_or(WaxError::MathOverflow)?;
        require!(
            gap >= policy.min_attestation_gap_secs,
            WaxError::AttestationGapTooShort
        );

        // Pay on the higher of the two lower prices: the drop that held for the whole gap.
        let attested_price = a.price.max(b.price);
        let diff = policy.purchase_price - attested_price;
        let payout_usdc = cents_to_micro_usdc(diff.min(policy.cap_cents))?;
        require!(payout_usdc > 0, WaxError::NoPriceDrop);

        policy.status = PolicyStatus::Paid;
        policy.payout_usdc = payout_usdc;
        pool.outstanding_exposure = sub(pool.outstanding_exposure, cents_to_micro_usdc(policy.cap_cents)?)?;
        pool.reserves = sub(pool.reserves, payout_usdc)?;
        pool.total_paid = add(pool.total_paid, payout_usdc)?;

        pay_from_vault(
            pool,
            &ctx.accounts.vault,
            &ctx.accounts.user_token,
            &ctx.accounts.token_program,
            payout_usdc,
        )?;

        emit!(ClaimPaid {
            policy: policy.key(),
            user: policy.user,
            attestation_a: a.key(),
            attestation_b: b.key(),
            attested_price,
            payout_usdc,
        });
        Ok(())
    }

    /// Closes out a policy whose window and claim grace period have passed, and
    /// releases its exposure. Permissionless.
    pub fn expire_policy(ctx: Context<ExpirePolicy>) -> Result<()> {
        let pool = &mut ctx.accounts.pool;
        let policy = &mut ctx.accounts.policy;
        require!(policy.status == PolicyStatus::Active, WaxError::PolicyNotActive);
        let expirable_at = policy
            .expiry_ts
            .checked_add(pool.claim_grace_secs)
            .ok_or(WaxError::MathOverflow)?;
        require!(
            Clock::get()?.unix_timestamp > expirable_at,
            WaxError::PolicyNotExpired
        );
        policy.status = PolicyStatus::Expired;
        pool.outstanding_exposure =
            sub(pool.outstanding_exposure, cents_to_micro_usdc(policy.cap_cents)?)?;
        emit!(PolicyExpired {
            policy: policy.key(),
            user: policy.user,
        });
        Ok(())
    }

    /// Agent closes an attestation and gets the rent back: either one no active policy
    /// needs any more, or a stale one after the price went back up.
    pub fn close_attestation(_ctx: Context<CloseAttestation>) -> Result<()> {
        Ok(())
    }
}

// ---------- helpers ----------

fn add(a: u64, b: u64) -> Result<u64> {
    a.checked_add(b).ok_or(error!(WaxError::MathOverflow))
}

fn sub(a: u64, b: u64) -> Result<u64> {
    a.checked_sub(b).ok_or(error!(WaxError::MathOverflow))
}

fn cents_to_micro_usdc(cents: u64) -> Result<u64> {
    cents
        .checked_mul(MICRO_USDC_PER_CENT)
        .ok_or(error!(WaxError::MathOverflow))
}

/// a * b / c, rounded down.
fn mul_div(a: u64, b: u64, c: u64) -> Result<u64> {
    require!(c > 0, WaxError::MathOverflow);
    let v = (a as u128) * (b as u128) / (c as u128);
    u64::try_from(v).map_err(|_| error!(WaxError::MathOverflow))
}

fn pay_from_vault<'info>(
    pool: &Account<'info, Pool>,
    vault: &Account<'info, TokenAccount>,
    to: &Account<'info, TokenAccount>,
    token_program: &Program<'info, Token>,
    amount: u64,
) -> Result<()> {
    let seeds: &[&[u8]] = &[POOL_SEED, &[pool.bump]];
    token::transfer(
        CpiContext::new_with_signer(
            token_program.to_account_info(),
            Transfer {
                from: vault.to_account_info(),
                to: to.to_account_info(),
                authority: pool.to_account_info(),
            },
            &[seeds],
        ),
        amount,
    )
}

// ---------- accounts ----------

#[derive(Accounts)]
pub struct InitializePool<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Pool::INIT_SPACE, seeds = [POOL_SEED], bump)]
    pub pool: Account<'info, Pool>,
    #[account(constraint = usdc_mint.decimals == USDC_DECIMALS @ WaxError::BadMintDecimals)]
    pub usdc_mint: Account<'info, Mint>,
    #[account(
        init, payer = admin,
        seeds = [VAULT_SEED, pool.key().as_ref()], bump,
        token::mint = usdc_mint, token::authority = pool,
    )]
    pub vault: Account<'info, TokenAccount>,
    /// This program, to find its ProgramData account.
    #[account(
        constraint = program.programdata_address()? == Some(program_data.key())
            @ WaxError::NotUpgradeAuthority
    )]
    pub program: Program<'info, crate::program::Wax>,
    /// Proves `admin` is the upgrade authority, so nobody can front-run the setup.
    #[account(
        constraint = program_data.upgrade_authority_address == Some(admin.key())
            @ WaxError::NotUpgradeAuthority
    )]
    pub program_data: Account<'info, ProgramData>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct UpdatePool<'info> {
    pub admin: Signer<'info>,
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump, has_one = admin)]
    pub pool: Account<'info, Pool>,
}

#[derive(Accounts)]
pub struct Deposit<'info> {
    #[account(mut)]
    pub depositor: Signer<'info>,
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump)]
    pub pool: Account<'info, Pool>,
    #[account(mut, address = pool.vault)]
    pub vault: Account<'info, TokenAccount>,
    #[account(
        init_if_needed, payer = depositor, space = 8 + LpPosition::INIT_SPACE,
        seeds = [LP_SEED, pool.key().as_ref(), depositor.key().as_ref()], bump,
    )]
    pub position: Account<'info, LpPosition>,
    #[account(mut, token::mint = pool.usdc_mint, token::authority = depositor)]
    pub depositor_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Withdraw<'info> {
    pub owner: Signer<'info>,
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump)]
    pub pool: Account<'info, Pool>,
    #[account(mut, address = pool.vault)]
    pub vault: Account<'info, TokenAccount>,
    #[account(
        mut,
        seeds = [LP_SEED, pool.key().as_ref(), owner.key().as_ref()], bump = position.bump,
    )]
    pub position: Account<'info, LpPosition>,
    #[account(mut, token::mint = pool.usdc_mint, token::authority = owner)]
    pub owner_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Contribute<'info> {
    pub contributor: Signer<'info>,
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump)]
    pub pool: Account<'info, Pool>,
    #[account(mut, address = pool.vault)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = pool.usdc_mint, token::authority = contributor)]
    pub contributor_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
#[instruction(user: Pubkey, product_hash: [u8; 32], order_ref_hash: [u8; 32])]
pub struct CreatePolicy<'info> {
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump)]
    pub pool: Account<'info, Pool>,
    #[account(address = pool.agent @ WaxError::UnauthorizedAgent)]
    pub agent: Signer<'info>,
    /// Pays rent for the policy account. Normally the agent itself.
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(
        init, payer = payer, space = 8 + Policy::INIT_SPACE,
        seeds = [POLICY_SEED, order_ref_hash.as_ref()], bump,
    )]
    pub policy: Account<'info, Policy>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(product_hash: [u8; 32], price: u64, observed_ts: i64)]
pub struct SubmitAttestation<'info> {
    #[account(seeds = [POOL_SEED], bump = pool.bump)]
    pub pool: Account<'info, Pool>,
    #[account(mut, address = pool.agent @ WaxError::UnauthorizedAgent)]
    pub agent: Signer<'info>,
    #[account(
        init, payer = agent, space = 8 + PriceAttestation::INIT_SPACE,
        seeds = [ATTESTATION_SEED, product_hash.as_ref(), &observed_ts.to_le_bytes()], bump,
    )]
    pub attestation: Account<'info, PriceAttestation>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Claim<'info> {
    /// The pool agent or the policy's user.
    #[account(
        constraint = claimer.key() == pool.agent || claimer.key() == policy.user
            @ WaxError::UnauthorizedClaimer
    )]
    pub claimer: Signer<'info>,
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump)]
    pub pool: Account<'info, Pool>,
    #[account(mut, address = pool.vault)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut)]
    pub policy: Account<'info, Policy>,
    /// The earlier attestation.
    pub attestation_a: Account<'info, PriceAttestation>,
    /// The later attestation, at least the policy's gap after `attestation_a`.
    pub attestation_b: Account<'info, PriceAttestation>,
    /// The policy user's USDC account. Create the ATA before calling claim.
    #[account(mut, token::mint = pool.usdc_mint, token::authority = policy.user)]
    pub user_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct ExpirePolicy<'info> {
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump)]
    pub pool: Account<'info, Pool>,
    #[account(mut)]
    pub policy: Account<'info, Policy>,
}

#[derive(Accounts)]
pub struct CloseAttestation<'info> {
    #[account(seeds = [POOL_SEED], bump = pool.bump)]
    pub pool: Account<'info, Pool>,
    #[account(mut, address = pool.agent @ WaxError::UnauthorizedAgent)]
    pub agent: Signer<'info>,
    #[account(mut, close = agent)]
    pub attestation: Account<'info, PriceAttestation>,
}

// ---------- events ----------

#[event]
pub struct PoolFunded {
    pub from: Pubkey,
    pub amount: u64,
    /// 0 for contributions.
    pub shares: u64,
    pub reserves: u64,
}

#[event]
pub struct PoolWithdrawn {
    pub to: Pubkey,
    pub amount: u64,
    pub shares: u64,
    pub reserves: u64,
}

#[event]
pub struct PolicyCreated {
    pub policy: Pubkey,
    pub user: Pubkey,
    pub product_hash: [u8; 32],
    pub order_ref_hash: [u8; 32],
    pub purchase_price: u64,
    pub cap_cents: u64,
    pub start_ts: i64,
    pub expiry_ts: i64,
}

#[event]
pub struct AttestationSubmitted {
    pub attestation: Pubkey,
    pub product_hash: [u8; 32],
    pub price: u64,
    pub observed_ts: i64,
}

#[event]
pub struct ClaimPaid {
    pub policy: Pubkey,
    pub user: Pubkey,
    pub attestation_a: Pubkey,
    pub attestation_b: Pubkey,
    pub attested_price: u64,
    pub payout_usdc: u64,
}

#[event]
pub struct PolicyExpired {
    pub policy: Pubkey,
    pub user: Pubkey,
}

