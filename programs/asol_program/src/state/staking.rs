use anchor_lang::prelude::*;

use crate::constants::{ACCUMULATOR_SCALE, SECONDS_PER_DAY, USDC_SCALE};

#[account]
#[derive(InitSpace)]
pub struct StarVaultState {
    pub version: u8,
    pub usdc_mint: Pubkey,
    pub vault_usdc_ata: Pubkey,
    pub total_principal: u64,
    pub star_root: [u8; 32],
    pub max_yield_rate_per_usdc_day: u64,
    pub yield_index: u128,
    pub index_updated_at: i64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct StarPool {
    pub version: u8,
    pub star_id: u32,
    pub activated: bool,
    pub total_principal: u64,
    pub total_shares: u64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct StakePosition {
    pub version: u8,
    pub staker: Pubkey,
    pub star_id: u32,
    pub shares: u64,
    pub principal: u64,
    pub accrued_cap: u64,
    pub last_checkpoint: i64,
    pub index_snapshot: u128,
    pub claim_nonce: u64,
    pub bump: u8,
}

#[event]
pub struct StarActivated {
    pub star_id: u32,
    pub timestamp: i64,
}

#[event]
pub struct StarStaked {
    pub staker: Pubkey,
    pub star_id: u32,
    pub principal_usdc: u64,
    pub position_principal: u64,
    pub pool_principal: u64,
    pub timestamp: i64,
}

#[event]
pub struct StarUnstaked {
    pub staker: Pubkey,
    pub star_id: u32,
    pub principal_usdc: u64,
    pub position_principal: u64,
    pub accrued_cap: u64,
    pub pool_delta: u64,
    pub timestamp: i64,
}

#[event]
pub struct StarYieldClaimed {
    pub staker: Pubkey,
    pub star_id: u32,
    pub element_id: u8,
    pub amount: u64,
    pub nonce: u64,
    pub accrued_cap_remaining: u64,
    pub timestamp: i64,
}

/// Computes yield cap in ESMS atoms given principal (6 decimals), daily rate, and elapsed seconds.
/// Infallible and saturating: never overflows or halts custody operations.
/// Formula: (principal * max_rate * elapsed_seconds) / (10^6 * 86400) clamped to u64::MAX
pub fn calculate_accrued_yield_cap(
    principal: u64,
    max_rate_per_usdc_day: u64,
    elapsed_seconds: i64,
) -> u64 {
    if principal == 0 || max_rate_per_usdc_day == 0 || elapsed_seconds <= 0 {
        return 0;
    }
    let numerator = (principal as u128)
        .saturating_mul(max_rate_per_usdc_day as u128)
        .saturating_mul(elapsed_seconds as u128);
    let denominator = USDC_SCALE.saturating_mul(SECONDS_PER_DAY as u128);
    let cap = numerator / denominator;
    cap.min(u64::MAX as u128) as u64
}

/// Computes the live global yield index at `now`.
/// Infallible and monotonic: backwards clock never rewinds, overflow saturates at u128::MAX.
pub fn current_yield_index(vault: &StarVaultState, now: i64) -> u128 {
    let elapsed = now.saturating_sub(vault.index_updated_at);
    if elapsed <= 0 || vault.max_yield_rate_per_usdc_day == 0 {
        return vault.yield_index;
    }
    let delta = (vault.max_yield_rate_per_usdc_day as u128)
        .saturating_mul(elapsed as u128)
        .saturating_mul(ACCUMULATOR_SCALE)
        / (USDC_SCALE.saturating_mul(SECONDS_PER_DAY as u128));
    vault.yield_index.saturating_add(delta)
}

/// Updates the position's accrued yield cap using the forward-only global yield index.
/// Infallible and monotonic: backwards clock never rewinds, overflow saturates at u64::MAX.
pub fn checkpoint_yield(
    position: &mut StakePosition,
    vault: &StarVaultState,
    now: i64,
) -> Result<()> {
    let index_now = current_yield_index(vault, now);
    let index_diff = index_now.saturating_sub(position.index_snapshot);
    if position.principal > 0 && index_diff > 0 {
        let gained = (position.principal as u128).saturating_mul(index_diff) / ACCUMULATOR_SCALE;
        let delta = gained.min(u64::MAX as u128) as u64;
        position.accrued_cap = position.accrued_cap.saturating_add(delta);
    }
    position.index_snapshot = index_now;
    position.last_checkpoint = now.max(position.last_checkpoint);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vault_state(rate: u64, index: u128, updated_at: i64) -> StarVaultState {
        StarVaultState {
            version: 1,
            usdc_mint: Pubkey::default(),
            vault_usdc_ata: Pubkey::default(),
            total_principal: 0,
            star_root: [1u8; 32],
            max_yield_rate_per_usdc_day: rate,
            yield_index: index,
            index_updated_at: updated_at,
            bump: 0,
        }
    }

    #[test]
    fn test_checkpointed_yield_accrual_no_retroactive() {
        let max_rate: u64 = 5_0000; // 5.0000 ESMS atoms per USDC per day
        let day_seconds: i64 = 86_400;

        // Staked at start_time (Day 0)
        let start_time: i64 = 1_000_000;
        let vault = vault_state(max_rate, 0, start_time);
        let mut position = StakePosition {
            version: 1,
            staker: Pubkey::default(),
            star_id: 677,
            shares: 10_000_000,
            principal: 10_000_000, // 10 USDC
            accrued_cap: 0,
            last_checkpoint: start_time,
            index_snapshot: 0,
            claim_nonce: 0,
            bump: 0,
        };

        // Simulate 10 days passing
        let day_10_time = start_time + 10 * day_seconds;
        checkpoint_yield(&mut position, &vault, day_10_time).unwrap();

        // 10 USDC * 5 ESMS * 10 days = 500 ESMS atoms (500_0000 = 5_000_000)
        let expected_cap_10_days = (10_000_000_u128 * (max_rate as u128) * 10) / 1_000_000;
        assert_eq!(position.accrued_cap, expected_cap_10_days as u64);
        assert_eq!(position.last_checkpoint, day_10_time);

        // User deposits 1,000 USDC on day 10
        let top_up: u64 = 1_000_000_000;
        position.principal += top_up;
        position.shares += top_up;

        // Checkpoint 1 second later
        let day_10_plus_1 = day_10_time + 1;
        checkpoint_yield(&mut position, &vault, day_10_plus_1).unwrap();

        // 1 second of 1,010 USDC at 5 ESMS/day = (1010 * 50000 * 1) / 86400 = 584 atoms
        assert_eq!(position.accrued_cap, 5_000_584);

        // Under vulnerable Arc EVM formula (no checkpoint on top-up):
        // 1,010 USDC over 10 days + 1s = (1010 * 10^6 * 50000 * 864001) / (10^6 * 86400) = 505,000,584 atoms
        let vulnerable_evm_cap =
            calculate_accrued_yield_cap(position.principal, max_rate, day_10_plus_1 - start_time);
        assert_eq!(vulnerable_evm_cap, 505_000_584);

        // Checkpointed engine prevented an illegitimate 500,000,000 atom (100x) over-mint!
        assert_eq!(vulnerable_evm_cap - position.accrued_cap, 500_000_000);
    }

    #[test]
    fn test_rate_increase_is_forward_only_no_retroactive_accrual() {
        let t0: i64 = 1_000_000;
        let t1: i64 = t0 + 86_400; // +1 day at 5_000 atoms/USDC/day
        let t2: i64 = t1 + 86_400; // +1 day at 500_000 atoms/USDC/day (100x)

        let mut vault = vault_state(5_000, 0, t0);
        let mut position = StakePosition {
            version: 1,
            staker: Pubkey::default(),
            star_id: 677,
            shares: 1_000_000, // 1 USDC
            principal: 1_000_000,
            accrued_cap: 0,
            last_checkpoint: t0,
            index_snapshot: 0,
            claim_nonce: 0,
            bump: 0,
        };

        // At t1, admin settles old rate before applying 100x increase
        vault.yield_index = current_yield_index(&vault, t1);
        vault.index_updated_at = t1;
        vault.max_yield_rate_per_usdc_day = 500_000;

        // Checkpoint right at t1: only the 5_000 earned at old rate is credited
        checkpoint_yield(&mut position, &vault, t1).unwrap();
        assert_eq!(position.accrued_cap, 5_000);

        // Checkpoint at t2: earns 5_000 (day 1) + 500_000 (day 2) = 505_000
        checkpoint_yield(&mut position, &vault, t2).unwrap();
        assert_eq!(position.accrued_cap, 505_000);
    }

    #[test]
    fn test_zero_initial_rate_accrues_nothing_before_first_config() {
        let t0: i64 = 1_000_000;
        let t1: i64 = t0 + 10 * 86_400; // 10 days at rate = 0
        let mut vault = vault_state(0, 0, t0);
        let mut position = StakePosition {
            version: 1,
            staker: Pubkey::default(),
            star_id: 677,
            shares: 10_000_000,
            principal: 10_000_000,
            accrued_cap: 0,
            last_checkpoint: t0,
            index_snapshot: 0,
            claim_nonce: 0,
            bump: 0,
        };

        // Admin configures rate = 500 at t1 after settling index at old rate (0)
        vault.yield_index = current_yield_index(&vault, t1);
        vault.index_updated_at = t1;
        vault.max_yield_rate_per_usdc_day = 500;

        checkpoint_yield(&mut position, &vault, t1).unwrap();
        assert_eq!(position.accrued_cap, 0);
    }

    #[test]
    fn test_checkpoint_infallible_with_max_rate_100_years() {
        let max_rate: u64 = u64::MAX;
        let hundred_years_seconds: i64 = 100 * 365 * 86_400;

        let vault = vault_state(max_rate, 0, 1_000_000);
        let mut position = StakePosition {
            version: 1,
            staker: Pubkey::default(),
            star_id: 677,
            shares: 1_000_000_000_000, // 1M USDC
            principal: 1_000_000_000_000,
            accrued_cap: u64::MAX - 100,
            last_checkpoint: 1_000_000,
            index_snapshot: 0,
            claim_nonce: 0,
            bump: 0,
        };

        // Accrual must not panic or error; it saturates at u64::MAX
        let result = checkpoint_yield(&mut position, &vault, 1_000_000 + hundred_years_seconds);
        assert!(result.is_ok());
        assert_eq!(position.accrued_cap, u64::MAX);
        assert_eq!(position.last_checkpoint, 1_000_000 + hundred_years_seconds);
    }

    #[test]
    fn test_backwards_clock_never_rewinds_checkpoint() {
        let vault = vault_state(50_000, 0, 1_000_000);
        let mut position = StakePosition {
            version: 1,
            staker: Pubkey::default(),
            star_id: 677,
            shares: 10_000_000,
            principal: 10_000_000,
            accrued_cap: 100,
            last_checkpoint: 1_000_000,
            index_snapshot: 0,
            claim_nonce: 0,
            bump: 0,
        };

        // Clock moves backwards by 50 seconds
        let result = checkpoint_yield(&mut position, &vault, 1_000_000 - 50);
        assert!(result.is_ok());
        // Checkpoint must NOT be rewound
        assert_eq!(position.last_checkpoint, 1_000_000);
        // Accrued cap must not change
        assert_eq!(position.accrued_cap, 100);
    }
}
