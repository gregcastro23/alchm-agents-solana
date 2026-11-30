use anchor_lang::prelude::*;
use anchor_lang::solana_program::keccak::hash as sol_keccak_hash;
use anchor_spl::{
    token_2022::{self, MintTo, Token2022},
    token_interface::{Mint, TokenAccount, TokenInterface, TransferChecked},
};

use super::ed25519::verify_preceding_ed25519_instruction;
use crate::{
    constants::{
        ESMS_MINT_COUNT, ESMS_MINT_SEED, MAX_LEDGER_ATOMS, MAX_STAR_PROOF_DEPTH,
        MAX_YIELD_RATE_PER_USDC_DAY, PROGRAM_AUTHORITY_SEED, STAKE_POSITION_SEED, STAR_POOL_SEED,
        STAR_VAULT_SEED, STATE_VERSION, USDC_DECIMALS,
    },
    errors::AsolError,
    state::{
        checkpoint_yield, current_yield_index, ProgramConfig, StakePosition, StarActivated,
        StarPool, StarStaked, StarUnstaked, StarVaultState, StarYieldClaimed,
    },
    vectors::{openzeppelin_star_leaf, star_yield_authorization_message},
};

pub fn validate_vault_usdc_mint<'info>(mint: &AccountInfo<'info>) -> Result<()> {
    if *mint.owner == anchor_spl::token::ID {
        return Ok(());
    }
    require_keys_eq!(
        *mint.owner,
        anchor_spl::token_2022::spl_token_2022::ID,
        AsolError::InvalidTokenProgram
    );
    let data = mint.try_borrow_data()?;
    if data.len() > 166 {
        let mut cursor = 166;
        while cursor + 4 <= data.len() {
            let extension_type = u16::from_le_bytes([data[cursor], data[cursor + 1]]);
            let extension_len = u16::from_le_bytes([data[cursor + 2], data[cursor + 3]]) as usize;
            if extension_type == 0 && extension_len == 0 {
                break;
            }
            // Reject TransferFeeConfig (1), PermanentDelegate (12), TransferHook (14)
            if extension_type == 1 || extension_type == 12 || extension_type == 14 {
                return err!(AsolError::InvalidVaultMintExtensions);
            }
            cursor = cursor + 4 + extension_len;
        }
    }
    Ok(())
}

pub fn initialize_star_vault(
    ctx: Context<InitializeStarVault>,
    star_root: [u8; 32],
    max_yield_rate_per_usdc_day: u64,
) -> Result<()> {
    require_keys_eq!(
        ctx.accounts.admin.key(),
        ctx.accounts.program_config.admin,
        AsolError::Unauthorized
    );
    require!(star_root != [0u8; 32], AsolError::StarRootUnset);
    require!(
        max_yield_rate_per_usdc_day <= MAX_YIELD_RATE_PER_USDC_DAY,
        AsolError::RateExceedsCeiling
    );
    validate_vault_usdc_mint(&ctx.accounts.usdc_mint.to_account_info())?;

    let now = Clock::get()?.unix_timestamp;
    ctx.accounts.star_vault_state.set_inner(StarVaultState {
        version: STATE_VERSION,
        usdc_mint: ctx.accounts.usdc_mint.key(),
        vault_usdc_ata: ctx.accounts.vault_usdc_ata.key(),
        total_principal: 0,
        star_root,
        max_yield_rate_per_usdc_day,
        yield_index: 0,
        index_updated_at: now,
        bump: ctx.bumps.star_vault_state,
    });
    Ok(())
}

pub fn set_star_vault_config(
    ctx: Context<SetStarVaultConfig>,
    star_root: Option<[u8; 32]>,
    max_yield_rate_per_usdc_day: Option<u64>,
) -> Result<()> {
    require_keys_eq!(
        ctx.accounts.admin.key(),
        ctx.accounts.program_config.admin,
        AsolError::Unauthorized
    );

    let now = Clock::get()?.unix_timestamp;
    let vault = &mut ctx.accounts.star_vault_state;
    // Settle the global yield index at the old rate before applying any new rate
    // so rate updates are strictly forward-only.
    vault.yield_index = current_yield_index(vault, now);
    vault.index_updated_at = now.max(vault.index_updated_at);

    if let Some(root) = star_root {
        require!(root != [0u8; 32], AsolError::StarRootUnset);
        vault.star_root = root;
    }
    if let Some(rate) = max_yield_rate_per_usdc_day {
        require!(
            rate <= MAX_YIELD_RATE_PER_USDC_DAY,
            AsolError::RateExceedsCeiling
        );
        vault.max_yield_rate_per_usdc_day = rate;
    }
    Ok(())
}

pub fn activate_star(ctx: Context<ActivateStar>, star_id: u32, proof: Vec<[u8; 32]>) -> Result<()> {
    if ctx.accounts.star_pool.activated {
        return Ok(());
    }

    require!(proof.len() <= MAX_STAR_PROOF_DEPTH, AsolError::ProofTooDeep);
    let root = ctx.accounts.star_vault_state.star_root;
    require!(root != [0u8; 32], AsolError::StarRootUnset);

    let leaf = openzeppelin_star_leaf(star_id);
    let valid = verify_merkle_proof(&proof, root, leaf);
    require!(valid, AsolError::InvalidStarProof);

    ctx.accounts.star_pool.set_inner(StarPool {
        version: STATE_VERSION,
        star_id,
        activated: true,
        total_principal: 0,
        total_shares: 0,
        bump: ctx.bumps.star_pool,
    });

    emit!(StarActivated {
        star_id,
        timestamp: Clock::get()?.unix_timestamp,
    });
    Ok(())
}

pub fn stake_star(ctx: Context<StakeStar>, star_id: u32, usdc_amount: u64) -> Result<()> {
    require!(usdc_amount > 0, AsolError::ZeroAmount);
    require!(
        ctx.accounts.star_pool.activated,
        AsolError::StarNotActivated
    );
    require_keys_eq!(
        ctx.accounts.vault_usdc_ata.key(),
        ctx.accounts.star_vault_state.vault_usdc_ata,
        AsolError::InvalidVault
    );

    let now = Clock::get()?.unix_timestamp;
    let position = &mut ctx.accounts.stake_position;
    if position.version == 0 {
        position.version = STATE_VERSION;
        position.staker = ctx.accounts.staker.key();
        position.star_id = star_id;
        position.shares = 0;
        position.principal = 0;
        position.accrued_cap = 0;
        position.last_checkpoint = now;
        position.index_snapshot = current_yield_index(&ctx.accounts.star_vault_state, now);
        position.claim_nonce = 0;
        position.bump = ctx.bumps.stake_position;
    } else {
        checkpoint_yield(position, &ctx.accounts.star_vault_state, now)?;
    }

    // Measure the net balance delta rather than trusting usdc_amount:
    // a mint carrying transfer fee delivers less than sent, and crediting
    // unreceived principal would compromise custody.
    let pre = ctx.accounts.vault_usdc_ata.amount;
    anchor_spl::token_interface::transfer_checked(
        CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            TransferChecked {
                from: ctx.accounts.staker_usdc_ata.to_account_info(),
                mint: ctx.accounts.usdc_mint.to_account_info(),
                to: ctx.accounts.vault_usdc_ata.to_account_info(),
                authority: ctx.accounts.staker.to_account_info(),
            },
        ),
        usdc_amount,
        USDC_DECIMALS,
    )?;
    ctx.accounts.vault_usdc_ata.reload()?;
    let net = ctx
        .accounts
        .vault_usdc_ata
        .amount
        .checked_sub(pre)
        .ok_or(AsolError::ArithmeticOverflow)?;
    require!(net > 0, AsolError::ZeroAmount);

    // Shares track principal 1:1. The pool distributes no principal yield, so
    // there is no exchange rate to drift and no rounding to exploit.
    let shares = net;

    let pool = &mut ctx.accounts.star_pool;
    pool.total_principal = pool
        .total_principal
        .checked_add(net)
        .ok_or(AsolError::ArithmeticOverflow)?;
    pool.total_shares = pool
        .total_shares
        .checked_add(shares)
        .ok_or(AsolError::ArithmeticOverflow)?;

    position.principal = position
        .principal
        .checked_add(net)
        .ok_or(AsolError::ArithmeticOverflow)?;
    position.shares = position
        .shares
        .checked_add(shares)
        .ok_or(AsolError::ArithmeticOverflow)?;

    let vault = &mut ctx.accounts.star_vault_state;
    vault.total_principal = vault
        .total_principal
        .checked_add(net)
        .ok_or(AsolError::ArithmeticOverflow)?;

    emit!(StarStaked {
        staker: ctx.accounts.staker.key(),
        star_id,
        principal_usdc: net,
        position_principal: position.principal,
        pool_principal: pool.total_principal,
        timestamp: now,
    });

    Ok(())
}

pub fn unstake_star(ctx: Context<UnstakeStar>, star_id: u32, amount: u64) -> Result<()> {
    require!(amount > 0, AsolError::ZeroAmount);
    require_keys_eq!(
        ctx.accounts.vault_usdc_ata.key(),
        ctx.accounts.star_vault_state.vault_usdc_ata,
        AsolError::InvalidVault
    );

    let position = &mut ctx.accounts.stake_position;
    require_eq!(position.star_id, star_id, AsolError::InvalidVault);
    require!(position.principal >= amount, AsolError::InsufficientShares);

    let now = Clock::get()?.unix_timestamp;
    checkpoint_yield(position, &ctx.accounts.star_vault_state, now)?;

    position.principal -= amount;
    position.shares = position.shares.saturating_sub(amount);

    let pool = &mut ctx.accounts.star_pool;
    let pool_pre = pool.total_principal;
    pool.total_principal = pool.total_principal.saturating_sub(amount);
    let pool_delta = pool_pre.saturating_sub(pool.total_principal);
    pool.total_shares = pool.total_shares.saturating_sub(amount);

    let vault = &mut ctx.accounts.star_vault_state;
    vault.total_principal = vault.total_principal.saturating_sub(amount);

    let bump = vault.bump;
    let signer_seeds: &[&[&[u8]]] = &[&[STAR_VAULT_SEED, &[bump]]];

    anchor_spl::token_interface::transfer_checked(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            TransferChecked {
                from: ctx.accounts.vault_usdc_ata.to_account_info(),
                mint: ctx.accounts.usdc_mint.to_account_info(),
                to: ctx.accounts.staker_usdc_ata.to_account_info(),
                authority: ctx.accounts.star_vault_state.to_account_info(),
            },
            signer_seeds,
        ),
        amount,
        USDC_DECIMALS,
    )?;

    emit!(StarUnstaked {
        staker: ctx.accounts.staker.key(),
        star_id,
        principal_usdc: amount,
        position_principal: position.principal,
        accrued_cap: position.accrued_cap,
        pool_delta,
        timestamp: now,
    });

    Ok(())
}

pub fn close_stake_position(ctx: Context<CloseStakePosition>, _star_id: u32) -> Result<()> {
    let position = &ctx.accounts.stake_position;
    require!(
        position.principal == 0 && position.accrued_cap == 0,
        AsolError::PositionNotEmpty
    );
    Ok(())
}

pub fn claim_star_yield(
    ctx: Context<ClaimStarYield>,
    star_id: u32,
    element_id: u8,
    amount: u64,
    nonce: u64,
    deadline: i64,
) -> Result<()> {
    let config = &ctx.accounts.program_config;
    require!(!config.pause_claims, AsolError::ClaimsPaused);
    require!(
        element_id < ESMS_MINT_COUNT as u8,
        AsolError::InvalidElement
    );
    require!(amount > 0, AsolError::EmptyAmounts);
    require!(amount <= MAX_LEDGER_ATOMS, AsolError::AmountOutOfRange);

    let now = Clock::get()?.unix_timestamp;
    require!(now <= deadline, AsolError::AuthorizationExpired);

    let position = &mut ctx.accounts.stake_position;
    require_keys_eq!(
        position.staker,
        ctx.accounts.staker.key(),
        AsolError::Unauthorized
    );
    require_eq!(position.star_id, star_id, AsolError::InvalidVault);
    require_eq!(position.claim_nonce, nonce, AsolError::InvalidYieldNonce);

    let expected_message = star_yield_authorization_message(
        &crate::ID.to_bytes(),
        &config.cluster_domain,
        &ctx.accounts.staker.key().to_bytes(),
        star_id,
        element_id,
        amount,
        nonce,
        deadline,
    );

    verify_preceding_ed25519_instruction(
        &ctx.accounts.instructions.to_account_info(),
        &config.attestor,
        &expected_message,
    )?;

    checkpoint_yield(position, &ctx.accounts.star_vault_state, now)?;
    require!(amount <= position.accrued_cap, AsolError::YieldExceedsCap);

    position.claim_nonce = position
        .claim_nonce
        .checked_add(1)
        .ok_or(AsolError::ArithmeticOverflow)?;
    position.accrued_cap = position.accrued_cap.saturating_sub(amount);

    let config_bump = [config.bump];
    let config_signer = [PROGRAM_AUTHORITY_SEED, config_bump.as_ref()];

    token_2022::mint_to(
        CpiContext::new_with_signer(
            ctx.accounts.token_2022_program.to_account_info(),
            MintTo {
                mint: ctx.accounts.element_mint.to_account_info(),
                to: ctx.accounts.staker_element_ata.to_account_info(),
                authority: ctx.accounts.program_config.to_account_info(),
            },
            &[&config_signer],
        ),
        amount,
    )?;

    emit!(StarYieldClaimed {
        staker: ctx.accounts.staker.key(),
        star_id,
        element_id,
        amount,
        nonce,
        accrued_cap_remaining: position.accrued_cap,
        timestamp: now,
    });

    Ok(())
}

pub fn verify_merkle_proof(proof: &[[u8; 32]], root: [u8; 32], leaf: [u8; 32]) -> bool {
    let mut computed = leaf;
    let mut pair = [0u8; 64];
    for element in proof {
        if computed <= *element {
            pair[..32].copy_from_slice(&computed);
            pair[32..].copy_from_slice(element);
        } else {
            pair[..32].copy_from_slice(element);
            pair[32..].copy_from_slice(&computed);
        }
        computed = sol_keccak_hash(&pair).to_bytes();
    }
    computed == root
}

#[derive(Accounts)]

pub struct InitializeStarVault<'info> {
    #[account(
        init,
        payer = admin,
        space = 8 + StarVaultState::INIT_SPACE,
        seeds = [STAR_VAULT_SEED],
        bump
    )]
    pub star_vault_state: Account<'info, StarVaultState>,
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(
        seeds = [PROGRAM_AUTHORITY_SEED],
        bump = program_config.bump
    )]
    pub program_config: Account<'info, ProgramConfig>,
    pub usdc_mint: InterfaceAccount<'info, Mint>,
    #[account(
        token::mint = usdc_mint,
        token::authority = star_vault_state
    )]
    pub vault_usdc_ata: InterfaceAccount<'info, TokenAccount>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SetStarVaultConfig<'info> {
    #[account(
        mut,
        seeds = [STAR_VAULT_SEED],
        bump = star_vault_state.bump
    )]
    pub star_vault_state: Account<'info, StarVaultState>,
    #[account(
        seeds = [PROGRAM_AUTHORITY_SEED],
        bump = program_config.bump
    )]
    pub program_config: Account<'info, ProgramConfig>,
    pub admin: Signer<'info>,
}

#[derive(Accounts)]
#[instruction(star_id: u32)]
pub struct ActivateStar<'info> {
    #[account(
        seeds = [STAR_VAULT_SEED],
        bump = star_vault_state.bump
    )]
    pub star_vault_state: Account<'info, StarVaultState>,
    #[account(
        init_if_needed,
        payer = payer,
        space = 8 + StarPool::INIT_SPACE,
        seeds = [STAR_POOL_SEED, &star_id.to_le_bytes()],
        bump
    )]
    pub star_pool: Account<'info, StarPool>,
    #[account(mut)]
    pub payer: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(star_id: u32)]
pub struct StakeStar<'info> {
    #[account(
        mut,
        seeds = [STAR_VAULT_SEED],
        bump = star_vault_state.bump
    )]
    pub star_vault_state: Account<'info, StarVaultState>,
    #[account(
        mut,
        seeds = [STAR_POOL_SEED, &star_id.to_le_bytes()],
        bump = star_pool.bump
    )]
    pub star_pool: Account<'info, StarPool>,
    #[account(
        init_if_needed,
        payer = staker,
        space = 8 + StakePosition::INIT_SPACE,
        seeds = [STAKE_POSITION_SEED, &star_id.to_le_bytes(), staker.key().as_ref()],
        bump
    )]
    pub stake_position: Account<'info, StakePosition>,
    #[account(mut)]
    pub staker: Signer<'info>,
    pub usdc_mint: InterfaceAccount<'info, Mint>,
    #[account(
        mut,
        token::mint = usdc_mint,
        token::authority = staker
    )]
    pub staker_usdc_ata: InterfaceAccount<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = usdc_mint,
        token::authority = star_vault_state
    )]
    pub vault_usdc_ata: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(star_id: u32)]
pub struct UnstakeStar<'info> {
    #[account(
        mut,
        seeds = [STAR_VAULT_SEED],
        bump = star_vault_state.bump
    )]
    pub star_vault_state: Account<'info, StarVaultState>,
    #[account(
        mut,
        seeds = [STAR_POOL_SEED, &star_id.to_le_bytes()],
        bump = star_pool.bump
    )]
    pub star_pool: Account<'info, StarPool>,
    #[account(
        mut,
        seeds = [STAKE_POSITION_SEED, &star_id.to_le_bytes(), staker.key().as_ref()],
        bump = stake_position.bump
    )]
    pub stake_position: Account<'info, StakePosition>,
    #[account(mut)]
    pub staker: Signer<'info>,
    pub usdc_mint: InterfaceAccount<'info, Mint>,
    #[account(
        mut,
        token::mint = usdc_mint,
        token::authority = staker
    )]
    pub staker_usdc_ata: InterfaceAccount<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = usdc_mint,
        token::authority = star_vault_state
    )]
    pub vault_usdc_ata: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
#[instruction(star_id: u32)]
pub struct CloseStakePosition<'info> {
    #[account(mut)]
    pub staker: Signer<'info>,
    #[account(
        mut,
        seeds = [STAKE_POSITION_SEED, &star_id.to_le_bytes(), staker.key().as_ref()],
        bump = stake_position.bump,
        has_one = staker,
        close = staker
    )]
    pub stake_position: Account<'info, StakePosition>,
}

#[derive(Accounts)]
#[instruction(star_id: u32, element_id: u8)]
pub struct ClaimStarYield<'info> {
    #[account(
        seeds = [PROGRAM_AUTHORITY_SEED],
        bump = program_config.bump
    )]
    pub program_config: Account<'info, ProgramConfig>,
    #[account(
        seeds = [STAR_VAULT_SEED],
        bump = star_vault_state.bump
    )]
    pub star_vault_state: Account<'info, StarVaultState>,
    #[account(
        mut,
        seeds = [STAKE_POSITION_SEED, &star_id.to_le_bytes(), staker.key().as_ref()],
        bump = stake_position.bump
    )]
    pub stake_position: Account<'info, StakePosition>,
    #[account(mut)]
    pub staker: Signer<'info>,
    #[account(
        mut,
        seeds = [ESMS_MINT_SEED, &[element_id]],
        bump
    )]
    pub element_mint: InterfaceAccount<'info, Mint>,
    #[account(
        mut,
        token::mint = element_mint,
        token::authority = staker
    )]
    pub staker_element_ata: InterfaceAccount<'info, TokenAccount>,
    /// CHECK: Instructions sysvar account validated by declarative address constraint
    #[account(address = anchor_lang::solana_program::sysvar::instructions::ID @ AsolError::InvalidInstructionsSysvar)]
    pub instructions: UncheckedAccount<'info>,
    pub token_2022_program: Program<'info, Token2022>,
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::constants::STAR_YIELD_AUTHORIZATION_DOMAIN;
    use sha2::{Digest, Sha256};

    #[test]
    fn test_openzeppelin_merkle_leaf_and_proof_verification() {
        let star_id: u32 = 677;
        let leaf = openzeppelin_star_leaf(star_id);
        assert_eq!(leaf, openzeppelin_star_leaf(677));

        // Single element tree where leaf == root
        let root = leaf;
        let proof: Vec<[u8; 32]> = vec![];
        assert!(verify_merkle_proof(&proof, root, leaf));

        // Two element tree
        let sibling = openzeppelin_star_leaf(100);
        let mut pair = [0u8; 64];
        if leaf <= sibling {
            pair[..32].copy_from_slice(&leaf);
            pair[32..].copy_from_slice(&sibling);
        } else {
            pair[..32].copy_from_slice(&sibling);
            pair[32..].copy_from_slice(&leaf);
        }
        let two_root = sol_keccak_hash(&pair).to_bytes();
        assert!(verify_merkle_proof(&[sibling], two_root, leaf));
        assert!(verify_merkle_proof(&[leaf], two_root, sibling));
    }

    #[test]
    fn test_star_yield_authorization_serialization() {
        let program_id = Pubkey::new_from_array([1; 32]);
        let cluster_domain = [2; 32];
        let staker = Pubkey::new_from_array([3; 32]);
        let star_id = 677;
        let element_id = 1;
        let amount = 500_0000;
        let nonce = 0;
        let deadline = 1_900_000_000;

        let msg = star_yield_authorization_message(
            &program_id.to_bytes(),
            &cluster_domain,
            &staker.to_bytes(),
            star_id,
            element_id,
            amount,
            nonce,
            deadline,
        );

        assert_eq!(
            &msg[0..STAR_YIELD_AUTHORIZATION_DOMAIN.len()],
            STAR_YIELD_AUTHORIZATION_DOMAIN
        );
        assert_eq!(
            msg.len(),
            STAR_YIELD_AUTHORIZATION_DOMAIN.len() + 32 + 32 + 32 + 4 + 1 + 8 + 8 + 8
        );
    }

    #[test]
    fn test_star_vault_event_discriminators_pinned() {
        let disc = |name: &str| -> [u8; 8] {
            let hash = Sha256::digest(format!("event:{name}").as_bytes());
            let mut out = [0u8; 8];
            out.copy_from_slice(&hash[..8]);
            out
        };
        assert_eq!(disc("StarActivated"), [242, 179, 139, 209, 85, 255, 232, 202]);
        assert_eq!(disc("StarStaked"), [196, 97, 37, 231, 187, 111, 123, 3]);
        assert_eq!(disc("StarUnstaked"), [162, 83, 72, 193, 72, 117, 207, 119]);
        assert_eq!(disc("StarYieldClaimed"), [214, 128, 70, 132, 225, 201, 232, 250]);
    }

    #[test]
    fn test_vault_mint_validation_rejects_unsupported_extensions() {
        // Standard SPL Token mint info (82 bytes, owned by spl_token)
        let spl_token_program = anchor_spl::token::ID;
        let spl_mint_key = Pubkey::new_unique();
        let mut spl_mint_data = vec![0u8; 82];
        let mut spl_lamports = 1_000_000;
        let spl_mint_info = AccountInfo::new(
            &spl_mint_key,
            false,
            false,
            &mut spl_lamports,
            &mut spl_mint_data,
            &spl_token_program,
            false,
            0,
        );
        assert!(validate_vault_usdc_mint(&spl_mint_info).is_ok());

        // Token-2022 mint with TransferFeeConfig (extension type 1)
        let token_2022_program = anchor_spl::token_2022::spl_token_2022::ID;
        let token_2022_key = Pubkey::new_unique();
        let mut fee_mint_data = vec![0u8; 200];
        // Set extension header at byte 166: type = 1, length = 8
        fee_mint_data[166] = 1;
        fee_mint_data[167] = 0;
        fee_mint_data[168] = 8;
        fee_mint_data[169] = 0;
        let mut fee_lamports = 1_000_000;
        let fee_mint_info = AccountInfo::new(
            &token_2022_key,
            false,
            false,
            &mut fee_lamports,
            &mut fee_mint_data,
            &token_2022_program,
            false,
            0,
        );
        let err = validate_vault_usdc_mint(&fee_mint_info);
        assert!(err.is_err());
        assert_eq!(
            err.unwrap_err(),
            error!(AsolError::InvalidVaultMintExtensions)
        );

        // Token-2022 mint with PermanentDelegate (extension type 12)
        let mut delegate_mint_data = vec![0u8; 200];
        delegate_mint_data[166] = 12;
        delegate_mint_data[167] = 0;
        delegate_mint_data[168] = 32;
        delegate_mint_data[169] = 0;
        let mut delegate_lamports = 1_000_000;
        let delegate_mint_info = AccountInfo::new(
            &token_2022_key,
            false,
            false,
            &mut delegate_lamports,
            &mut delegate_mint_data,
            &token_2022_program,
            false,
            0,
        );
        let err = validate_vault_usdc_mint(&delegate_mint_info);
        assert!(err.is_err());
        assert_eq!(
            err.unwrap_err(),
            error!(AsolError::InvalidVaultMintExtensions)
        );

        // Token-2022 mint with TransferHook (extension type 14)
        let mut hook_mint_data = vec![0u8; 200];
        hook_mint_data[166] = 14;
        hook_mint_data[167] = 0;
        hook_mint_data[168] = 32;
        hook_mint_data[169] = 0;
        let mut hook_lamports = 1_000_000;
        let hook_mint_info = AccountInfo::new(
            &token_2022_key,
            false,
            false,
            &mut hook_lamports,
            &mut hook_mint_data,
            &token_2022_program,
            false,
            0,
        );
        let err = validate_vault_usdc_mint(&hook_mint_info);
        assert!(err.is_err());
        assert_eq!(
            err.unwrap_err(),
            error!(AsolError::InvalidVaultMintExtensions)
        );
    }

    #[test]
    fn test_proof_depth_and_rate_ceiling_bounds() {
        assert_eq!(MAX_STAR_PROOF_DEPTH, 32);
        assert_eq!(MAX_YIELD_RATE_PER_USDC_DAY, 1_000_000_0000);
    }
}
