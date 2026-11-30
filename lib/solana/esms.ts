import { PublicKey } from '@solana/web3.js'

export const ASOL_SOLANA_PROGRAM_ID = new PublicKey('5QheuqaicKvPPRFEoEXwaE5xaFp7gauvJCfsjpQv8WzD')
export const AAE_SOLANA_PROGRAM_ID = ASOL_SOLANA_PROGRAM_ID
export const TOKEN_2022_PROGRAM_ID = new PublicKey('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb')
export const ESMS_DECIMALS = 4
export const ESMS_RAW_SCALE = 10_000n
export const REDEEM_AUTHORIZATION_DOMAIN = Buffer.from('ASOL_ESMS_REDEEM_V1')

export const ASOL_SOLANA_SEEDS = {
  programAuthority: Buffer.from('program_authority'),
  esmsMint: Buffer.from('esms_mint'),
  personaCommitment: Buffer.from('persona_commitment'),
  claimReceipt: Buffer.from('claim_receipt'),
  orderReceipt: Buffer.from('order_receipt'),
} as const
export const AAE_SOLANA_SEEDS = ASOL_SOLANA_SEEDS

export function getProgramConfigAddress(programId = ASOL_SOLANA_PROGRAM_ID): PublicKey {
  return PublicKey.findProgramAddressSync([ASOL_SOLANA_SEEDS.programAuthority], programId)[0]
}

export function getEsmsMintAddresses(programId = ASOL_SOLANA_PROGRAM_ID): PublicKey[] {
  return [0, 1, 2, 3].map(
    mintId =>
      PublicKey.findProgramAddressSync(
        [ASOL_SOLANA_SEEDS.esmsMint, Buffer.from([mintId])],
        programId
      )[0]
  )
}

/** Pinned deterministic Devnet ESMS PDA mint addresses derived from AAE_SOLANA_PROGRAM_ID */
export const ESMS_DEVNET_MINTS = {
  Spirit: new PublicKey('K5kwwomtWYydxJacA7bC5yUEW9TtEuVqBKBoqAWLmhQ'),
  Essence: new PublicKey('3FcpToU7bj4sLD687uecbesEjzjxBfqYn2EcBXJKPaCf'),
  Matter: new PublicKey('7naJZozLrknDF3dguAdEWn7Z4MviUkXitjhaAt57Vkb4'),
  Substance: new PublicKey('6RY6ZG1eJQ2uEvpyA6XK74WyF1MpTYbw97hdhELqDUsa'),
} as const

export function getReceiptAddress(
  kind: 'claim' | 'order',
  id: Uint8Array,
  programId = ASOL_SOLANA_PROGRAM_ID
): PublicKey {
  if (id.length !== 32) throw new Error('Receipt IDs must be exactly 32 bytes')
  const seed = kind === 'claim' ? ASOL_SOLANA_SEEDS.claimReceipt : ASOL_SOLANA_SEEDS.orderReceipt
  return PublicKey.findProgramAddressSync([seed, Buffer.from(id)], programId)[0]
}

export function getPersonaCommitmentAddress(
  agentId: Uint8Array,
  programId = ASOL_SOLANA_PROGRAM_ID
): PublicKey {
  if (agentId.length !== 32) throw new Error('Agent IDs must be exactly 32 bytes')
  return PublicKey.findProgramAddressSync(
    [ASOL_SOLANA_SEEDS.personaCommitment, Buffer.from(agentId)],
    programId
  )[0]
}

/**
 * Convert a hex claim/order id (`0x…`) to a 32-byte array.
 *
 * Lives here rather than in `solana-minter.ts` because the shop's client hook
 * needs it: that module reaches for `node:fs`/`node:os` to load a payer keypair
 * from disk, and importing it from a `'use client'` file pulled those built-ins
 * into the browser bundle and broke every Next.js production build.
 */
export function claimIdToBytes32(claimId: string): Uint8Array {
  const clean = claimId.startsWith('0x') ? claimId.slice(2) : claimId
  if (clean.length !== 64) throw new Error('claimId must be a 32-byte hex string')
  return Uint8Array.from(Buffer.from(clean, 'hex'))
}

/** Format Token-2022 raw units without ever crossing JavaScript's Number boundary. */
export function formatEsmsRawAmount(raw: bigint): string {
  if (raw < 0n) throw new RangeError('ESMS token balances cannot be negative')
  const whole = raw / ESMS_RAW_SCALE
  const fraction = (raw % ESMS_RAW_SCALE).toString().padStart(ESMS_DECIMALS, '0')
  return `${whole}.${fraction}`
}

export function buildRedeemAuthorizationMessage(args: {
  programId?: PublicKey
  clusterDomain: Uint8Array
  holder: PublicKey
  orderId: Uint8Array
  amounts: readonly bigint[]
  deadline: bigint
}): Buffer {
  const {
    programId = ASOL_SOLANA_PROGRAM_ID,
    clusterDomain,
    holder,
    orderId,
    amounts,
    deadline,
  } = args
  if (clusterDomain.length !== 32 || orderId.length !== 32 || amounts.length !== 4) {
    throw new Error('Authorization requires 32-byte domains/IDs and exactly four amounts')
  }
  const values = Buffer.alloc(8 * 5)
  amounts.forEach((amount, index) => values.writeBigUInt64LE(amount, index * 8))
  values.writeBigInt64LE(deadline, 32)
  return Buffer.concat([
    REDEEM_AUTHORIZATION_DOMAIN,
    programId.toBuffer(),
    Buffer.from(clusterDomain),
    holder.toBuffer(),
    Buffer.from(orderId),
    values,
  ])
}

export const ESMS_ATOMS_PER_POOL_UNIT = 1_000n
export const LEDGER_18_DECIMALS = 18 as const
export const LEDGER_18_PER_SOLANA_ATOM = 10n ** BigInt(LEDGER_18_DECIMALS - ESMS_DECIMALS)
export const MAX_U64 = (1n << 64n) - 1n
export const MAX_U128 = (1n << 128n) - 1n

/**
 * Coerce a value to BigInt while strictly rejecting JavaScript `number` inputs
 * (even safe integers) so precision loss above 2^53 can never slip across the
 * 18-dp ledger ↔ 4-dp Solana boundary.
 */
export function toBigIntStrict(value: unknown, field = 'amount'): bigint {
  if (typeof value === 'bigint') return value
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!/^-?\d+$/.test(trimmed)) {
      throw new TypeError(`${field} must be an integer string, got ${JSON.stringify(value)}`)
    }
    return BigInt(trimmed)
  }
  if (typeof value === 'number') {
    throw new TypeError(
      `${field} must be a BigInt or integer string, not a JS number — numbers lose precision above 2^53`
    )
  }
  throw new TypeError(`${field} must be a BigInt or integer string, got ${typeof value}`)
}

export function assertU64(value: unknown, field = 'amount'): bigint {
  const amount = toBigIntStrict(value, field)
  if (amount < 0n) throw new RangeError(`${field} must not be negative`)
  if (amount > MAX_U64) throw new RangeError(`${field} exceeds the Token-2022 u64 range`)
  return amount
}

export function assertU128(value: unknown, field = 'amount'): bigint {
  const amount = toBigIntStrict(value, field)
  if (amount < 0n) throw new RangeError(`${field} must not be negative`)
  if (amount > MAX_U128) throw new RangeError(`${field} exceeds the ledger u128 range`)
  return amount
}

/**
 * Split an 18-dp ledger amount (Base ERC-1155 / Pentacles scale) into exact
 * 4-dp Solana Token-2022 atoms plus any unrepresentable sub-atom dust.
 */
export function splitLedger18ForSolana(ledgerAmount: bigint | string): {
  atoms: bigint
  dust: bigint
} {
  const amount = assertU128(ledgerAmount, 'ledgerAmount')
  const atoms = amount / LEDGER_18_PER_SOLANA_ATOM
  const dust = amount % LEDGER_18_PER_SOLANA_ATOM
  if (atoms > MAX_U64) {
    throw new RangeError(
      `ledgerAmount converts to ${atoms} Solana atoms, which exceeds the Token-2022 u64 range`
    )
  }
  return { atoms, dust }
}

/**
 * Convert an 18-dp ledger amount to 4-dp Solana atoms, refusing any value with
 * non-zero sub-atom remainder so settlement paths never silently truncate.
 */
export function toSolanaAtomsExact(ledgerAmount: bigint | string): bigint {
  const { atoms, dust } = splitLedger18ForSolana(ledgerAmount)
  if (dust !== 0n) {
    throw new RangeError(
      `ledgerAmount ${ledgerAmount} is not representable at ${ESMS_DECIMALS} decimals (${dust} base units of remainder)`
    )
  }
  return atoms
}

/** Convert 4-dp Solana Token-2022 atoms up to the 18-dp ledger scale (always exact). */
export function fromSolanaAtomsToLedger18(atoms: bigint | string): bigint {
  const raw = assertU64(atoms, 'atoms')
  return assertU128(raw * LEDGER_18_PER_SOLANA_ATOM, 'ledgerAmount')
}

/**
 * Convert Pentacles game pool units (tenths of an ESMS, f64) to Token-2022 raw atoms (u64).
 * Explicitly floors and returns any remaining sub-atom dust.
 */
export function poolUnitsToAtoms(units: number): { atoms: bigint; dustUnits: number } {
  if (!Number.isFinite(units) || units < 0) {
    throw new RangeError('pool units must be a non-negative finite number')
  }
  const rawMilli = Math.floor(units * 1_000 + 1e-9)
  const atoms = BigInt(rawMilli)
  const dustUnits = Math.max(0, Math.round((units - Number(atoms) / 1_000) * 1e9) / 1e9)
  return { atoms, dustUnits }
}

/**
 * Convert Token-2022 raw atoms (u64) to integer Pentacles game pool units (tenths of an ESMS).
 * 1 pool unit = 1,000 atoms. Any remainder (< 1,000 atoms) floors to 0 units.
 */
export function atomsToPoolUnits(atoms: bigint): number {
  if (atoms < 0n) throw new RangeError('atoms cannot be negative')
  return Number(atoms / ESMS_ATOMS_PER_POOL_UNIT)
}
