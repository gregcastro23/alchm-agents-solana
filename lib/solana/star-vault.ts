import { sha256 } from '@noble/hashes/sha256'
import { getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from '@solana/spl-token'
import {
  Ed25519Program,
  PublicKey,
  SYSVAR_INSTRUCTIONS_PUBKEY,
  SystemProgram,
  TransactionInstruction,
} from '@solana/web3.js'
import { keccak256 } from 'viem'

import {
  ASOL_SOLANA_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  getEsmsMintAddresses,
  getProgramConfigAddress,
} from '@/lib/solana/esms'
import {
  STAR_YIELD_AUTHORIZATION_DOMAIN,
  buildStarYieldAuthorizationVector,
  openZeppelinStarLeaf,
} from '@/lib/solana/vectors'

export { ASOL_SOLANA_PROGRAM_ID, STAR_YIELD_AUTHORIZATION_DOMAIN, TOKEN_2022_PROGRAM_ID }

export const STAR_VAULT_SEEDS = {
  starVault: Buffer.from('star-vault'),
  starPool: Buffer.from('star-pool'),
  stakePosition: Buffer.from('stake'),
} as const

export const USDC_DECIMALS = 6
export const USDC_RAW_SCALE = 1_000_000n
export const SECONDS_PER_DAY = 86_400n
export const ACCUMULATOR_SCALE = 1_000_000_000_000n
export const MAX_YIELD_RATE_PER_USDC_DAY = 1_000_000_0000n
export const DEFAULT_STAR_VAULT_MAX_RATE_ATOMS_PER_USDC_DAY = 500n
export const MAX_STAR_PROOF_DEPTH = 32

function anchorDiscriminator(prefix: 'global' | 'event', name: string): Buffer {
  return Buffer.from(sha256(`${prefix}:${name}`)).subarray(0, 8)
}

export const STAR_VAULT_IX_DISCRIMINATORS = {
  activateStar: anchorDiscriminator('global', 'activate_star'),
  stakeStar: anchorDiscriminator('global', 'stake_star'),
  unstakeStar: anchorDiscriminator('global', 'unstake_star'),
  closeStakePosition: anchorDiscriminator('global', 'close_stake_position'),
  claimStarYield: anchorDiscriminator('global', 'claim_star_yield'),
} as const

/** Pinned Anchor event discriminators (sha256("event:<Name>")[0..8]) matching Pentacles. */
export const STAR_VAULT_EVENT_DISCRIMINATORS = {
  StarActivated: [242, 179, 139, 209, 85, 255, 232, 202] as const,
  StarStaked: [196, 97, 37, 231, 187, 111, 123, 3] as const,
  StarUnstaked: [162, 83, 72, 193, 72, 117, 207, 119] as const,
  StarYieldClaimed: [214, 128, 70, 132, 225, 201, 232, 250] as const,
} as const

export function getStarVaultAddress(programId = ASOL_SOLANA_PROGRAM_ID): [PublicKey, number] {
  return PublicKey.findProgramAddressSync([STAR_VAULT_SEEDS.starVault], programId)
}

export function getStarPoolAddress(
  starId: number,
  programId = ASOL_SOLANA_PROGRAM_ID
): [PublicKey, number] {
  const starIdBuf = Buffer.alloc(4)
  starIdBuf.writeUInt32LE(starId, 0)
  return PublicKey.findProgramAddressSync([STAR_VAULT_SEEDS.starPool, starIdBuf], programId)
}

export function getStakePositionAddress(
  starId: number,
  staker: PublicKey,
  programId = ASOL_SOLANA_PROGRAM_ID
): [PublicKey, number] {
  const starIdBuf = Buffer.alloc(4)
  starIdBuf.writeUInt32LE(starId, 0)
  return PublicKey.findProgramAddressSync(
    [STAR_VAULT_SEEDS.stakePosition, starIdBuf, staker.toBuffer()],
    programId
  )
}

export interface YieldCapParams {
  principal: bigint
  maxRatePerUsdcDay: bigint
  elapsedSeconds: bigint
}

/**
 * Deterministically computes the yield accrual cap in ESMS atoms.
 * Formula: (principal * maxRatePerUsdcDay * elapsedSeconds) / (10^6 * 86400)
 */
export function calculateYieldCap({
  principal,
  maxRatePerUsdcDay,
  elapsedSeconds,
}: YieldCapParams): bigint {
  if (principal <= 0n || maxRatePerUsdcDay <= 0n || elapsedSeconds <= 0n) {
    return 0n
  }
  const numerator = principal * maxRatePerUsdcDay * elapsedSeconds
  const denominator = USDC_RAW_SCALE * SECONDS_PER_DAY
  return numerator / denominator
}

export interface CheckpointParams {
  currentPrincipal: bigint
  maxRatePerUsdcDay: bigint
  lastCheckpoint: bigint
  now: bigint
  accruedCap: bigint
}

export interface CheckpointResult {
  accruedCap: bigint
  lastCheckpoint: bigint
}

/**
 * Checkpoints position yield prior to any principal change.
 * Prevents retroactive yield accrual on fresh top-up capital.
 */
export function checkpointYield({
  currentPrincipal,
  maxRatePerUsdcDay,
  lastCheckpoint,
  now,
  accruedCap,
}: CheckpointParams): CheckpointResult {
  const elapsed = now > lastCheckpoint ? now - lastCheckpoint : 0n
  const updatedCheckpoint = now > lastCheckpoint ? now : lastCheckpoint
  if (elapsed <= 0n) {
    return {
      accruedCap,
      lastCheckpoint: updatedCheckpoint,
    }
  }
  if (currentPrincipal > 0n && maxRatePerUsdcDay > 0n) {
    const delta = calculateYieldCap({
      principal: currentPrincipal,
      maxRatePerUsdcDay,
      elapsedSeconds: elapsed,
    })
    return {
      accruedCap: accruedCap + delta,
      lastCheckpoint: updatedCheckpoint,
    }
  }
  return {
    accruedCap,
    lastCheckpoint: updatedCheckpoint,
  }
}

/**
 * Computes the forward-only global yield index at `now`.
 * Mirrors `state/staking.rs::current_yield_index` and Pentacles' `current_yield_index`.
 */
export function currentYieldIndex(args: {
  yieldIndex: bigint
  indexUpdatedAt: bigint
  maxRatePerUsdcDay: bigint
  now: bigint
}): bigint {
  const elapsed = args.now > args.indexUpdatedAt ? args.now - args.indexUpdatedAt : 0n
  if (elapsed <= 0n || args.maxRatePerUsdcDay <= 0n) {
    return args.yieldIndex
  }
  const delta =
    (args.maxRatePerUsdcDay * elapsed * ACCUMULATOR_SCALE) / (USDC_RAW_SCALE * SECONDS_PER_DAY)
  return args.yieldIndex + delta
}

/**
 * Checkpoints a stake position against the forward-only global yield index so
 * admin rate adjustments cannot apply retroactively.
 */
export function checkpointYieldWithIndex(args: {
  currentPrincipal: bigint
  accruedCap: bigint
  lastCheckpoint: bigint
  indexSnapshot: bigint
  yieldIndex: bigint
  indexUpdatedAt: bigint
  maxRatePerUsdcDay: bigint
  now: bigint
}): { accruedCap: bigint; lastCheckpoint: bigint; indexSnapshot: bigint } {
  const indexNow = currentYieldIndex({
    yieldIndex: args.yieldIndex,
    indexUpdatedAt: args.indexUpdatedAt,
    maxRatePerUsdcDay: args.maxRatePerUsdcDay,
    now: args.now,
  })
  const indexDiff = indexNow > args.indexSnapshot ? indexNow - args.indexSnapshot : 0n
  let nextCap = args.accruedCap
  if (args.currentPrincipal > 0n && indexDiff > 0n) {
    const delta = (args.currentPrincipal * indexDiff) / ACCUMULATOR_SCALE
    nextCap += delta
  }
  return {
    accruedCap: nextCap,
    lastCheckpoint: args.now > args.lastCheckpoint ? args.now : args.lastCheckpoint,
    indexSnapshot: indexNow,
  }
}

export interface StarYieldAuthorizationArgs {
  programId?: PublicKey
  clusterDomain: Uint8Array
  staker: PublicKey
  starId: number
  elementId: number
  amount: bigint
  nonce: bigint
  deadline: bigint
}

/**
 * Serializes the canonical Ed25519 authorization message for StarVault yield claims.
 */
export function buildStarYieldAuthorizationMessage(args: StarYieldAuthorizationArgs): Buffer {
  const {
    programId = ASOL_SOLANA_PROGRAM_ID,
    clusterDomain,
    staker,
    starId,
    elementId,
    amount,
    nonce,
    deadline,
  } = args

  if (clusterDomain.length !== 32) {
    throw new Error('clusterDomain must be exactly 32 bytes')
  }
  if (elementId < 0 || elementId > 3) {
    throw new RangeError('elementId must be between 0 and 3')
  }

  return Buffer.from(
    buildStarYieldAuthorizationVector({
      programId: programId.toBytes(),
      clusterDomain,
      staker: staker.toBytes(),
      starId,
      elementId,
      amount,
      nonce,
      deadline,
    }),
    'hex'
  )
}

function normalizeProofNode(node: string | Uint8Array): Buffer {
  if (typeof node === 'string') {
    const clean = node.startsWith('0x') ? node.slice(2) : node
    if (!/^[0-9a-fA-F]{64}$/.test(clean)) {
      throw new Error('Merkle proof node hex must be exactly 32 bytes')
    }
    return Buffer.from(clean, 'hex')
  }
  if (node.length !== 32) {
    throw new Error('Merkle proof node must be exactly 32 bytes')
  }
  return Buffer.from(node)
}

export function buildActivateStarInstruction(args: {
  payer: PublicKey
  starId: number
  proof: ReadonlyArray<string | Uint8Array>
  programId?: PublicKey
}): TransactionInstruction {
  const programId = args.programId ?? ASOL_SOLANA_PROGRAM_ID
  if (args.proof.length > MAX_STAR_PROOF_DEPTH) {
    throw new RangeError(`Merkle proof exceeds max depth ${MAX_STAR_PROOF_DEPTH}`)
  }
  const [starVaultState] = getStarVaultAddress(programId)
  const [starPool] = getStarPoolAddress(args.starId, programId)
  const proofNodes = args.proof.map(normalizeProofNode)

  const header = Buffer.alloc(8 + 4 + 4)
  STAR_VAULT_IX_DISCRIMINATORS.activateStar.copy(header, 0)
  header.writeUInt32LE(args.starId, 8)
  header.writeUInt32LE(proofNodes.length, 12)

  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: starVaultState, isSigner: false, isWritable: false },
      { pubkey: starPool, isSigner: false, isWritable: true },
      { pubkey: args.payer, isSigner: true, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([header, ...proofNodes]),
  })
}

export function buildStakeStarInstruction(args: {
  staker: PublicKey
  starId: number
  amount: bigint
  usdcMint: PublicKey
  stakerUsdcAta?: PublicKey
  vaultUsdcAta?: PublicKey
  tokenProgramId?: PublicKey
  programId?: PublicKey
}): TransactionInstruction {
  if (args.amount <= 0n) throw new RangeError('Stake amount must be greater than zero')
  const programId = args.programId ?? ASOL_SOLANA_PROGRAM_ID
  const tokenProgramId = args.tokenProgramId ?? TOKEN_PROGRAM_ID
  const [starVaultState] = getStarVaultAddress(programId)
  const [starPool] = getStarPoolAddress(args.starId, programId)
  const [stakePosition] = getStakePositionAddress(args.starId, args.staker, programId)
  const stakerUsdcAta =
    args.stakerUsdcAta ??
    getAssociatedTokenAddressSync(args.usdcMint, args.staker, false, tokenProgramId)
  const vaultUsdcAta =
    args.vaultUsdcAta ??
    getAssociatedTokenAddressSync(args.usdcMint, starVaultState, true, tokenProgramId)

  const data = Buffer.alloc(8 + 4 + 8)
  STAR_VAULT_IX_DISCRIMINATORS.stakeStar.copy(data, 0)
  data.writeUInt32LE(args.starId, 8)
  data.writeBigUInt64LE(args.amount, 12)

  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: starVaultState, isSigner: false, isWritable: true },
      { pubkey: starPool, isSigner: false, isWritable: true },
      { pubkey: stakePosition, isSigner: false, isWritable: true },
      { pubkey: args.staker, isSigner: true, isWritable: true },
      { pubkey: args.usdcMint, isSigner: false, isWritable: false },
      { pubkey: stakerUsdcAta, isSigner: false, isWritable: true },
      { pubkey: vaultUsdcAta, isSigner: false, isWritable: true },
      { pubkey: tokenProgramId, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  })
}

export function buildUnstakeStarInstruction(args: {
  staker: PublicKey
  starId: number
  amount: bigint
  usdcMint: PublicKey
  stakerUsdcAta?: PublicKey
  vaultUsdcAta?: PublicKey
  tokenProgramId?: PublicKey
  programId?: PublicKey
}): TransactionInstruction {
  if (args.amount <= 0n) throw new RangeError('Unstake amount must be greater than zero')
  const programId = args.programId ?? ASOL_SOLANA_PROGRAM_ID
  const tokenProgramId = args.tokenProgramId ?? TOKEN_PROGRAM_ID
  const [starVaultState] = getStarVaultAddress(programId)
  const [starPool] = getStarPoolAddress(args.starId, programId)
  const [stakePosition] = getStakePositionAddress(args.starId, args.staker, programId)
  const stakerUsdcAta =
    args.stakerUsdcAta ??
    getAssociatedTokenAddressSync(args.usdcMint, args.staker, false, tokenProgramId)
  const vaultUsdcAta =
    args.vaultUsdcAta ??
    getAssociatedTokenAddressSync(args.usdcMint, starVaultState, true, tokenProgramId)

  const data = Buffer.alloc(8 + 4 + 8)
  STAR_VAULT_IX_DISCRIMINATORS.unstakeStar.copy(data, 0)
  data.writeUInt32LE(args.starId, 8)
  data.writeBigUInt64LE(args.amount, 12)

  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: starVaultState, isSigner: false, isWritable: true },
      { pubkey: starPool, isSigner: false, isWritable: true },
      { pubkey: stakePosition, isSigner: false, isWritable: true },
      { pubkey: args.staker, isSigner: true, isWritable: true },
      { pubkey: args.usdcMint, isSigner: false, isWritable: false },
      { pubkey: stakerUsdcAta, isSigner: false, isWritable: true },
      { pubkey: vaultUsdcAta, isSigner: false, isWritable: true },
      { pubkey: tokenProgramId, isSigner: false, isWritable: false },
    ],
    data,
  })
}

export function buildCloseStakePositionInstruction(args: {
  staker: PublicKey
  starId: number
  programId?: PublicKey
}): TransactionInstruction {
  const programId = args.programId ?? ASOL_SOLANA_PROGRAM_ID
  const [stakePosition] = getStakePositionAddress(args.starId, args.staker, programId)

  const data = Buffer.alloc(8 + 4)
  STAR_VAULT_IX_DISCRIMINATORS.closeStakePosition.copy(data, 0)
  data.writeUInt32LE(args.starId, 8)

  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: args.staker, isSigner: true, isWritable: true },
      { pubkey: stakePosition, isSigner: false, isWritable: true },
    ],
    data,
  })
}

/**
 * Builds the adjacent `[Ed25519Program, claim_star_yield]` instruction pair so
 * `claim_star_yield` can introspect the preceding Ed25519 verification at `index - 1`.
 */
export function buildClaimStarYieldInstructions(args: {
  staker: PublicKey
  attestor: PublicKey
  attestorSignature: Uint8Array
  clusterDomain: Uint8Array
  starId: number
  elementId: number
  amount: bigint
  nonce: bigint
  deadline: bigint
  stakerElementAta?: PublicKey
  programId?: PublicKey
}): readonly [TransactionInstruction, TransactionInstruction] {
  if (args.attestorSignature.length !== 64) {
    throw new Error('attestorSignature must be exactly 64 bytes')
  }
  const programId = args.programId ?? ASOL_SOLANA_PROGRAM_ID
  const message = buildStarYieldAuthorizationMessage({
    programId,
    clusterDomain: args.clusterDomain,
    staker: args.staker,
    starId: args.starId,
    elementId: args.elementId,
    amount: args.amount,
    nonce: args.nonce,
    deadline: args.deadline,
  })

  const ed25519Ix = Ed25519Program.createInstructionWithPublicKey({
    publicKey: args.attestor.toBytes(),
    message,
    signature: args.attestorSignature,
  })

  const programConfig = getProgramConfigAddress(programId)
  const [starVaultState] = getStarVaultAddress(programId)
  const [stakePosition] = getStakePositionAddress(args.starId, args.staker, programId)
  const elementMint = getEsmsMintAddresses(programId)[args.elementId]
  const stakerElementAta =
    args.stakerElementAta ??
    getAssociatedTokenAddressSync(elementMint, args.staker, false, TOKEN_2022_PROGRAM_ID)

  const data = Buffer.alloc(8 + 4 + 1 + 8 + 8 + 8)
  STAR_VAULT_IX_DISCRIMINATORS.claimStarYield.copy(data, 0)
  data.writeUInt32LE(args.starId, 8)
  data.writeUInt8(args.elementId, 12)
  data.writeBigUInt64LE(args.amount, 13)
  data.writeBigUInt64LE(args.nonce, 21)
  data.writeBigInt64LE(args.deadline, 29)

  const claimIx = new TransactionInstruction({
    programId,
    keys: [
      { pubkey: programConfig, isSigner: false, isWritable: false },
      { pubkey: starVaultState, isSigner: false, isWritable: false },
      { pubkey: stakePosition, isSigner: false, isWritable: true },
      { pubkey: args.staker, isSigner: true, isWritable: true },
      { pubkey: elementMint, isSigner: false, isWritable: true },
      { pubkey: stakerElementAta, isSigner: false, isWritable: true },
      { pubkey: SYSVAR_INSTRUCTIONS_PUBKEY, isSigner: false, isWritable: false },
      { pubkey: TOKEN_2022_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data,
  })

  return [ed25519Ix, claimIx]
}

/**
 * Verifies an OpenZeppelin StandardMerkleTree proof against the root.
 */

export function verifyStarMerkleProof(
  proof: readonly (string | Uint8Array)[],
  root: string,
  leaf: string
): boolean {
  let computed = (leaf.startsWith('0x') ? leaf : `0x${leaf}`) as `0x${string}`
  const normalizedRoot = (root.startsWith('0x') ? root : `0x${root}`).toLowerCase()

  for (const item of proof) {
    const itemHex = (
      typeof item === 'string'
        ? item.startsWith('0x')
          ? item
          : `0x${item}`
        : `0x${Buffer.from(item).toString('hex')}`
    ) as `0x${string}`

    const [first, second] =
      computed.toLowerCase() <= itemHex.toLowerCase() ? [computed, itemHex] : [itemHex, computed]

    const concatenated = `0x${first.slice(2)}${second.slice(2)}` as `0x${string}`
    computed = keccak256(concatenated)
  }

  return computed.toLowerCase() === normalizedRoot
}

export { openZeppelinStarLeaf }
