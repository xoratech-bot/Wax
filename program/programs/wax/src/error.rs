use anchor_lang::prelude::*;

#[error_code]
pub enum WaxError {
    #[msg("Invalid pool parameters")]
    InvalidParams,
    #[msg("Only the program's upgrade authority can initialize the pool")]
    NotUpgradeAuthority,
    #[msg("The USDC mint must have 6 decimals")]
    BadMintDecimals,
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Arithmetic overflow")]
    MathOverflow,
    #[msg("Not enough shares")]
    InsufficientShares,
    #[msg("Deposit too small to mint any shares")]
    ZeroShares,
    #[msg("Pool has shares but no reserves; deposits are closed")]
    PoolDepleted,
    #[msg("Pool exposure limit would be exceeded")]
    ExposureLimit,
    #[msg("Signer is not the pool agent")]
    UnauthorizedAgent,
    #[msg("Only the agent or the policy's user can claim")]
    UnauthorizedClaimer,
    #[msg("Attestation timestamp is too old or in the future")]
    BadObservedTs,
    #[msg("Policy is not active")]
    PolicyNotActive,
    #[msg("Policy can't be expired yet")]
    PolicyNotExpired,
    #[msg("Attestation does not match the policy's product or agent")]
    AttestationMismatch,
    #[msg("Attestation is outside the policy window")]
    AttestationOutsideWindow,
    #[msg("Attestations are not far enough apart")]
    AttestationGapTooShort,
    #[msg("Price did not drop below the purchase price")]
    NoPriceDrop,
    #[msg("Signer is not the pool admin")]
    UnauthorizedAdmin,
    // Empty-pool guards (docs/INTERFACES.md §3). Added last so the codes above don't change.
    #[msg("Pool has no LP shares; contributions are closed")]
    NoShares,
    #[msg("First deposit is below the minimum")]
    DepositTooSmall,
    #[msg("Pool has reserves but no shares")]
    PoolNotEmpty,
}
