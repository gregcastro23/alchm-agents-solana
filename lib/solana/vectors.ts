// `@noble/hashes`, not `node:crypto`: this module is client-reachable (it builds
// the authorization preimages a wallet signs), and webpack cannot bundle a
// `node:` scheme import for the browser -- it fails the production build with
// `UnhandledSchemeError`, which is how `solana-minter.ts` broke every Vercel
// deploy. Byte-identical to `createHash('sha256')`; `golden-vectors.spec.ts`
// pins the digests.
import { sha256 as nobleSha256 } from '@noble/hashes/sha256'
import { encodeAbiParameters, keccak256 } from 'viem'

export const ESMS_DECIMALS = 4 as const
export const MAX_LEDGER_ATOMS = 999_999_999_999n

export const ESMS_NAMES = ['Spirit', 'Essence', 'Matter', 'Substance'] as const
export const ESMS_SYMBOLS = ['SPIRIT', 'ESSENCE', 'MATTER', 'SUBSTANCE'] as const
export const ESMS_METADATA_URIS = [
  'https://arweave.net/BP4XXynxmnRB4ZSqTAvvjdZARPpGD6Kxgcj2YH1tXpWE',
  'https://arweave.net/HdtPTVqm9GdKFX2F7a7je1vApcXSuEcpVXMS353kDhAo',
  'https://arweave.net/5AGdZFaNba8A5Zke23j7K85oPihQzUmpn7QKoz4dGgFe',
  'https://arweave.net/3xzDcPZn1h9Ss91kaTeCWjSBsPBWczcETECFfvJe68YY',
] as const

const PERSONA_DOMAIN = Buffer.from('ASOL_PERSONA_V1', 'utf8')
const EPOCH_DOMAIN = Buffer.from('ASOL_EPOCH_V1', 'utf8')

export function ledgerUnitsToAtoms(value: string): bigint {
  const match = /^(\d{1,8})(?:\.(\d{1,4}))?$/.exec(value)
  if (!match) {
    throw new Error('ledger amount must be an unsigned Decimal(12,4) string')
  }

  const whole = BigInt(match[1])
  const fraction = BigInt((match[2] ?? '').padEnd(ESMS_DECIMALS, '0'))
  const atoms = whole * 10_000n + fraction

  if (atoms > MAX_LEDGER_ATOMS) {
    throw new Error('ledger amount exceeds Decimal(12,4)')
  }

  return atoms
}

export function hashTargetPersona(agentId: string, values: readonly number[]): string {
  if (values.length !== 64) {
    throw new Error('target persona must contain exactly 64 values')
  }

  const agentKey = sha256(Buffer.from(agentId.normalize('NFC'), 'utf8'))
  const personaBytes = Buffer.alloc(64 * Float64Array.BYTES_PER_ELEMENT)
  const view = new DataView(personaBytes.buffer, personaBytes.byteOffset, personaBytes.byteLength)

  values.forEach((value, index) => {
    if (!Number.isFinite(value)) {
      throw new Error(`target persona value ${index} is not finite`)
    }
    view.setFloat64(index * Float64Array.BYTES_PER_ELEMENT, Object.is(value, -0) ? 0 : value, true)
  })

  return sha256(Buffer.concat([PERSONA_DOMAIN, agentKey, personaBytes])).toString('hex')
}

export function canonicalizeContext(value: unknown): string {
  return canonicalJson(value)
}

export function hashEpochContext(value: unknown): string {
  return sha256(
    Buffer.concat([EPOCH_DOMAIN, Buffer.from(canonicalizeContext(value), 'utf8')])
  ).toString('hex')
}

export function openZeppelinStarLeaf(starId: number): string {
  if (!Number.isInteger(starId) || starId < 0 || starId > 0xffff_ffff) {
    throw new Error('star ID must be a uint32')
  }
  const encoded = encodeAbiParameters([{ type: 'uint32' }], [starId])
  return keccak256(keccak256(encoded))
}

export const REDEEM_AUTHORIZATION_DOMAIN = Buffer.from('ASOL_ESMS_REDEEM_V1', 'utf8')
export const AMM_VISIBILITY_AUTHORIZATION_DOMAIN = Buffer.from('ASOL_AMM_VISIBILITY_V1', 'utf8')
export const STAR_YIELD_AUTHORIZATION_DOMAIN = Buffer.from('ASOL_STAR_YIELD_V1', 'utf8')

export function buildRedeemAuthorizationVector(args: {
  programId: Uint8Array
  clusterDomain: Uint8Array
  holder: Uint8Array
  orderId: Uint8Array
  amounts: readonly [bigint, bigint, bigint, bigint]
  deadline: bigint
}): string {
  if (
    args.programId.length !== 32 ||
    args.clusterDomain.length !== 32 ||
    args.holder.length !== 32 ||
    args.orderId.length !== 32 ||
    args.amounts.length !== 4
  ) {
    throw new Error('All authorization vector identifiers must be 32 bytes with exactly 4 amounts')
  }
  const values = Buffer.alloc(8 * 5)
  args.amounts.forEach((amount, index) => values.writeBigUInt64LE(amount, index * 8))
  values.writeBigInt64LE(args.deadline, 32)
  const buffer = Buffer.concat([
    REDEEM_AUTHORIZATION_DOMAIN,
    Buffer.from(args.programId),
    Buffer.from(args.clusterDomain),
    Buffer.from(args.holder),
    Buffer.from(args.orderId),
    values,
  ])
  return buffer.toString('hex')
}

/**
 * The canonical 170-byte `ASOL_AMM_VISIBILITY_V1` preimage.
 *
 * Byte-for-byte mirror of `amm_visibility_authorization_message` in
 * `programs/asol_program/src/vectors.rs`; both are asserted against the same pinned
 * hex vector in `test/solana/constellation-amm.spec.ts`. This is the only place the
 * layout is written in TypeScript -- `lib/solana/constellation-amm.ts` wraps it
 * with a typed, validating interface rather than re-serialising it.
 */
export function buildAmmVisibilityAuthorizationVector(args: {
  programId: Uint8Array
  clusterDomain: Uint8Array
  trader: Uint8Array
  poolId: number
  op: number
  regionCommit: Uint8Array
  visibleStars: number
  nonce: bigint
  deadline: bigint
}): Buffer {
  if (
    args.programId.length !== 32 ||
    args.clusterDomain.length !== 32 ||
    args.trader.length !== 32 ||
    args.regionCommit.length !== 32
  ) {
    throw new Error(
      '32-byte buffers required for programId, clusterDomain, trader, and regionCommit'
    )
  }

  const poolIdBuf = Buffer.alloc(2)
  poolIdBuf.writeUInt16LE(args.poolId, 0)

  const opBuf = Buffer.from([args.op])
  const visibleStarsBuf = Buffer.from([args.visibleStars])

  const nonceAndDeadline = Buffer.alloc(16)
  nonceAndDeadline.writeBigUInt64LE(args.nonce, 0)
  nonceAndDeadline.writeBigInt64LE(args.deadline, 8)

  return Buffer.concat([
    AMM_VISIBILITY_AUTHORIZATION_DOMAIN,
    Buffer.from(args.programId),
    Buffer.from(args.clusterDomain),
    Buffer.from(args.trader),
    poolIdBuf,
    opBuf,
    Buffer.from(args.regionCommit),
    visibleStarsBuf,
    nonceAndDeadline,
  ])
}

/**
 * The canonical 143-byte `ASOL_STAR_YIELD_V1` preimage as a lowercase hex string.
 * Byte-for-byte mirror of `star_yield_authorization_message` in
 * `programs/asol_program/src/vectors.rs`.
 */
export function buildStarYieldAuthorizationVector(args: {
  programId: Uint8Array
  clusterDomain: Uint8Array
  staker: Uint8Array
  starId: number
  elementId: number
  amount: bigint
  nonce: bigint
  deadline: bigint
}): string {
  if (
    args.programId.length !== 32 ||
    args.clusterDomain.length !== 32 ||
    args.staker.length !== 32
  ) {
    throw new Error('programId, clusterDomain, and staker must each be exactly 32 bytes')
  }
  if (!Number.isInteger(args.starId) || args.starId < 0 || args.starId > 0xffff_ffff) {
    throw new RangeError('starId must be a uint32')
  }
  if (!Number.isInteger(args.elementId) || args.elementId < 0 || args.elementId > 3) {
    throw new RangeError('elementId must be between 0 and 3')
  }

  const starIdBuf = Buffer.alloc(4)
  starIdBuf.writeUInt32LE(args.starId, 0)
  const elementBuf = Buffer.from([args.elementId])
  const valuesBuf = Buffer.alloc(24)
  valuesBuf.writeBigUInt64LE(args.amount, 0)
  valuesBuf.writeBigUInt64LE(args.nonce, 8)
  valuesBuf.writeBigInt64LE(args.deadline, 16)

  return Buffer.concat([
    STAR_YIELD_AUTHORIZATION_DOMAIN,
    Buffer.from(args.programId),
    Buffer.from(args.clusterDomain),
    Buffer.from(args.staker),
    starIdBuf,
    elementBuf,
    valuesBuf,
  ]).toString('hex')
}

function sha256(value: Uint8Array): Buffer {
  return Buffer.from(nobleSha256(value))
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value)
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error('context numbers must be finite')
    }
    return JSON.stringify(Object.is(value, -0) ? 0 : value)
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(',')}]`
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>
    return `{${Object.keys(record)
      .sort()
      .map(key => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(',')}}`
  }
  throw new Error(`unsupported context value: ${typeof value}`)
}
