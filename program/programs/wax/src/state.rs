use anchor_lang::prelude::*;

use crate::error::WaxError;

pub const BPS_DENOM: u64 = 10_000;
pub const MICRO_USDC_PER_CENT: u64 = 10_000;
pub const USDC_DECIMALS: u8 = 6;

/// The single price-protection pool: config plus accounting.
#[account]
#[derive(InitSpace)]
pub struct Pool {
    pub admin: Pubkey,
    /// Only key allowed to co-sign policies and submit price attestations.
    pub agent: Pubkey,
    pub usdc_mint: Pubkey,
    pub vault: Pubkey,
    /// Maximum payout for a policy, in USD cents.
    pub cap_cents: u64,
    /// When enabled, each policy cap is min(cap_cents, 3% of its purchase price).
    pub proportional_cap_enabled: bool,
    pub policy_duration_secs: i64,
    /// Minimum time between the two attestations a claim needs (the 24h rule).
    pub min_attestation_gap_secs: i64,
    /// How long after expiry a policy can still be claimed before anyone may expire it.
    pub claim_grace_secs: i64,
    /// outstanding_exposure must stay <= reserves * max_exposure_ratio_bps / 10_000.
    pub max_exposure_ratio_bps: u16,
    pub total_shares: u64,
    /// Micro-USDC owned by the pool, tracked here rather than read from the vault.
    pub reserves: u64,
    /// Sum of caps of active policies, micro-USDC.
    pub outstanding_exposure: u64,
    pub total_paid: u64,
    pub policy_count: u64,
    pub bump: u8,
    pub vault_bump: u8,
}

impl Pool {
    /// True if `exposure` is allowed with `reserves` in the pool.
    pub fn exposure_ok(&self, exposure: u64, reserves: u64) -> bool {
        (exposure as u128) * (BPS_DENOM as u128)
            <= (reserves as u128) * (self.max_exposure_ratio_bps as u128)
    }

    pub fn cap_for_purchase(&self, purchase_price_cents: u64) -> Result<u64> {
        let configured_cap = self.cap_cents;
        if !self.proportional_cap_enabled {
            return Ok(configured_cap);
        }
        let proportional = (purchase_price_cents as u128)
            .checked_mul(300)
            .ok_or(error!(WaxError::MathOverflow))?
            / BPS_DENOM as u128;
        let cap = configured_cap.min(
            u64::try_from(proportional).map_err(|_| error!(WaxError::MathOverflow))?,
        );
        require!(cap > 0, WaxError::InvalidParams);
        Ok(cap)
    }

    pub fn apply(&mut self, p: &PoolParams) {
        self.agent = p.agent;
        self.cap_cents = p.cap_cents;
        self.proportional_cap_enabled = p.proportional_cap_enabled;
        self.policy_duration_secs = p.policy_duration_secs;
        self.min_attestation_gap_secs = p.min_attestation_gap_secs;
        self.claim_grace_secs = p.claim_grace_secs;
        self.max_exposure_ratio_bps = p.max_exposure_ratio_bps;
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct PoolParams {
    pub agent: Pubkey,
    pub cap_cents: u64,
    pub proportional_cap_enabled: bool,
    pub policy_duration_secs: i64,
    pub min_attestation_gap_secs: i64,
    pub claim_grace_secs: i64,
    pub max_exposure_ratio_bps: u16,
}

impl PoolParams {
    pub fn validate(&self) -> Result<()> {
        require!(self.cap_cents > 0, WaxError::InvalidParams);
        require!(self.policy_duration_secs > 0, WaxError::InvalidParams);
        require!(self.min_attestation_gap_secs > 0, WaxError::InvalidParams);
        require!(self.claim_grace_secs >= 0, WaxError::InvalidParams);
        require!(
            self.max_exposure_ratio_bps > 0 && self.max_exposure_ratio_bps as u64 <= BPS_DENOM,
            WaxError::InvalidParams
        );
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pool(cap_cents: u64, proportional_cap_enabled: bool) -> Pool {
        Pool {
            admin: Pubkey::default(),
            agent: Pubkey::default(),
            usdc_mint: Pubkey::default(),
            vault: Pubkey::default(),
            cap_cents,
            proportional_cap_enabled,
            policy_duration_secs: 1,
            min_attestation_gap_secs: 1,
            claim_grace_secs: 0,
            max_exposure_ratio_bps: BPS_DENOM as u16,
            total_shares: 0,
            reserves: 0,
            outstanding_exposure: 0,
            total_paid: 0,
            policy_count: 0,
            bump: 0,
            vault_bump: 0,
        }
    }

    #[test]
    fn fixed_cap_is_used_by_default() {
        assert_eq!(pool(500, false).cap_for_purchase(10_000).unwrap(), 500);
    }

    #[test]
    fn proportional_cap_is_three_percent_and_never_exceeds_configured_cap() {
        let configured = pool(500, true);
        assert_eq!(configured.cap_for_purchase(10_000).unwrap(), 300);
        assert_eq!(configured.cap_for_purchase(100_000).unwrap(), 500);
    }

    #[test]
    fn proportional_cap_rejects_prices_that_round_below_one_cent() {
        assert!(pool(500, true).cap_for_purchase(33).is_err());
    }
}

/// A liquidity provider's share of the pool.
#[account]
#[derive(InitSpace)]
pub struct LpPosition {
    pub pool: Pubkey,
    pub owner: Pubkey,
    pub shares: u64,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum PolicyStatus {
    Active,
    Paid,
    Expired,
}

/// One protected purchase.
#[account]
#[derive(InitSpace)]
pub struct Policy {
    /// Wallet that gets paid. Not a signer: the agent creates the policy.
    pub user: Pubkey,
    /// sha256(normalized product URL).
    pub product_hash: [u8; 32],
    /// sha256(store + ":" + order_id).
    pub order_ref_hash: [u8; 32],
    /// USD cents, as observed by the agent at purchase time.
    pub purchase_price: u64,
    /// Maximum payout, in USD cents.
    pub cap_cents: u64,
    /// Always 0 for now (no premiums).
    pub premium: u64,
    pub start_ts: i64,
    pub expiry_ts: i64,
    /// The 24h rule for this policy, copied from the pool at creation.
    pub min_attestation_gap_secs: i64,
    pub status: PolicyStatus,
    /// Micro-USDC paid out (0 until paid).
    pub payout_usdc: u64,
    pub bump: u8,
}

/// A price observation signed by the agent.
#[account]
#[derive(InitSpace)]
pub struct PriceAttestation {
    pub agent: Pubkey,
    pub product_hash: [u8; 32],
    /// USD cents.
    pub price: u64,
    pub observed_ts: i64,
    pub bump: u8,
}
