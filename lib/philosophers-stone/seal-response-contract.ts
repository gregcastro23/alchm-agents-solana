import { z } from 'zod'
import { encodeFunctionData, sha256, toBytes } from 'viem'
import { base, baseSepolia, mainnet, sepolia } from 'viem/chains'
import { ARC_TESTNET, ERC8004_ADDRESSES, IDENTITY_REGISTRY_ABI } from '@/lib/erc8004/registry'
import type { Erc8004Network } from '@/lib/erc8004/register-client'
import type { AnchorTargetLeg } from './omnichain-anchor'

const Nonempty = z.string().trim().min(1)
const Status = z.enum(['submitted', 'skipped', 'failed'])
const Network = z.enum(['arcTestnet', 'baseSepolia', 'base', 'mainnet', 'testnet'])
const ChainId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER)
export const EvmAddressSchema = z.custom<`0x${string}`>(
  value => typeof value === 'string' && /^0x[0-9a-fA-F]{40}$/.test(value)
)
export const TxHashSchema = z.custom<`0x${string}`>(
  value => typeof value === 'string' && /^0x[0-9a-fA-F]{64}$/.test(value)
)
const CalldataSchema = z.custom<`0x${string}`>(
  value => typeof value === 'string' && /^0x(?:[0-9a-fA-F]{2})+$/.test(value)
)
export const SolanaAddressSchema = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/)
export const SolanaSignatureSchema = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{64,88}$/)
const HttpUrl = z.string().refine(value => {
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password
  } catch {
    return false
  }
})
const Commitments = z.object({
  agentIdHex: TxHashSchema,
  targetPersonaHashHex: TxHashSchema,
  epochHashHex: TxHashSchema,
})
const PreparedEvm = z.object({
  network: Network,
  chainId: ChainId,
  chainName: Nonempty,
  rpcUrl: HttpUrl,
  explorerUrl: HttpUrl,
  registry: EvmAddressSchema,
  agentURI: Nonempty,
  data: CalldataSchema,
  nativeCurrency: z.object({
    name: Nonempty,
    symbol: Nonempty,
    decimals: z.number().int().min(0).max(255),
  }),
})
const PreparedSolana = Commitments.extend({
  cluster: z.literal('devnet'),
  programId: SolanaAddressSchema,
  personaPda: SolanaAddressSchema,
})
const Prepared = z.object({ evm: PreparedEvm.optional(), solana: PreparedSolana.optional() })

const SolanaReceipt = z.object({
  status: Status,
  cluster: z.literal('devnet'),
  programId: SolanaAddressSchema,
  personaPda: SolanaAddressSchema,
  transactionHash: SolanaSignatureSchema.optional(),
  explorerUrl: HttpUrl.optional(),
  reason: z.string().optional(),
})
const EvmReceipt = z.object({
  status: Status,
  network: Network,
  chainId: ChainId,
  registry: EvmAddressSchema,
  agentId: z.string().regex(/^\d+$/).optional(),
  globalId: Nonempty.optional(),
  txHash: TxHashSchema.optional(),
  explorerUrl: HttpUrl.optional(),
  planetaryRegistryTxHash: TxHashSchema.optional(),
  preparedTx: PreparedEvm.optional(),
  reason: z.string().optional(),
})
const WalrusReceipt = z.object({
  status: Status,
  backend: z.enum(['memwal', 'walrus-http']).optional(),
  blobId: Nonempty.optional(),
  url: HttpUrl.optional(),
  encrypted: z.boolean().optional(),
  reason: z.string().optional(),
})
const EnsReceipt = z.object({
  status: Status,
  ensName: Nonempty.optional(),
  registrationAgentId: z.string().regex(/^\d+$/).optional(),
  memoryUrl: HttpUrl.optional(),
  reason: z.string().optional(),
})
export const SealReceiptSchema = z.object({
  agentId: Nonempty,
  anchoredAt: z.string().datetime({ offset: true }),
  commitments: Commitments,
  solana: SolanaReceipt.optional(),
  evm: EvmReceipt.optional(),
  ens: EnsReceipt.optional(),
  walrus: WalrusReceipt.optional(),
  prepared: Prepared.optional(),
})
export const SealInspectionResponseSchema = z.object({
  success: z.literal(true),
  agentId: Nonempty,
  solana: z.object({
    program_id: SolanaAddressSchema,
    persona_pda: SolanaAddressSchema,
    cluster: z.literal('devnet'),
  }),
  onchain: SealReceiptSchema.partial().nullable(),
})
export const SealResultResponseSchema = z.object({
  success: z.literal(true),
  result: SealReceiptSchema,
})
export const WalletPreparationReceiptSchema = SealReceiptSchema.extend({ prepared: Prepared })
export const WalletPreparationResponseSchema = z.object({
  success: z.literal(true),
  result: WalletPreparationReceiptSchema,
})

export async function readSealResponse<T>(
  response: Response,
  schema: z.ZodType<T>,
  label: string
): Promise<T> {
  const body: unknown = await response.json().catch(() => null)
  const parsed = schema.safeParse(body)
  if (response.ok && parsed.success) return parsed.data
  const error = z.object({ error: Nonempty }).safeParse(body)
  throw new Error(
    error.success ? error.data.error : `Invalid ${label} response (${response.status})`
  )
}

export type SealReceipt = z.infer<typeof SealReceiptSchema>
export type WalletPreparationReceipt = z.infer<typeof WalletPreparationReceiptSchema>

export function validateAnchorResult(
  result: SealReceipt,
  agentId: string,
  network: Erc8004Network,
  targets: AnchorTargetLeg[],
  signed?: { evmTxHash?: string; solanaTxSignature?: string }
): void {
  const agentHash = sha256(toBytes(agentId.trim()))
  if (
    result.agentId !== agentId ||
    result.commitments.agentIdHex.toLowerCase() !== agentHash.toLowerCase()
  ) {
    throw new Error('Anchor response does not match the selected agent.')
  }
  if (targets.some(target => !result[target]))
    throw new Error('Anchor response missing selected rails.')
  if (targets.includes('evm') && result.evm && !matchesEvmNetwork(result.evm, network)) {
    throw new Error('Anchor response does not match the selected EVM network or registry.')
  }
  if (
    (signed?.evmTxHash && result.evm?.txHash?.toLowerCase() !== signed.evmTxHash.toLowerCase()) ||
    (signed?.solanaTxSignature && result.solana?.transactionHash !== signed.solanaTxSignature)
  ) {
    throw new Error('Confirmation response does not match the signed transactions.')
  }
}

const CHAIN_IDS: Record<Erc8004Network, number> = {
  arcTestnet: ARC_TESTNET.id,
  baseSepolia: baseSepolia.id,
  base: base.id,
  mainnet: mainnet.id,
  testnet: sepolia.id,
}
function matchesEvmNetwork(
  evm: { network: Erc8004Network; chainId: number; registry: string },
  network: Erc8004Network
): boolean {
  return (
    evm.network === network &&
    evm.chainId === CHAIN_IDS[network] &&
    evm.registry.toLowerCase() === ERC8004_ADDRESSES[network].identity.toLowerCase()
  )
}

const RegistrationEndpoints = z.object({
  endpoints: z.object({ solanaPersonaPda: SolanaAddressSchema, personaCommitment: TxHashSchema }),
})
function readRegistrationEndpoints(uri: string) {
  const prefix = 'data:application/json;base64,'
  if (!uri.startsWith(prefix))
    throw new Error('Wallet preparation contains an invalid registration URI.')
  const binary = atob(uri.slice(prefix.length))
  const decoded: unknown = JSON.parse(
    new TextDecoder().decode(Uint8Array.from(binary, character => character.charCodeAt(0)))
  )
  return RegistrationEndpoints.safeParse(decoded)
}

/** Validate the exact transaction targets before any browser wallet prompts. */
export async function validateWalletPreparation(
  result: WalletPreparationReceipt,
  agentId: string,
  network: Erc8004Network,
  targets: AnchorTargetLeg[]
): Promise<void> {
  const { commitments, prepared } = result
  const agentHash = sha256(toBytes(agentId.trim()))
  if (
    result.agentId !== agentId ||
    commitments.agentIdHex.toLowerCase() !== agentHash.toLowerCase()
  ) {
    throw new Error('Wallet preparation does not match the selected agent.')
  }
  if (
    Boolean(prepared.evm) !== targets.includes('evm') ||
    Boolean(prepared.solana) !== targets.includes('solana')
  ) {
    throw new Error('Wallet preparation does not match the selected signing rails.')
  }
  if (!prepared.evm && !prepared.solana) return
  const { ASOL_SOLANA_PROGRAM_ID, getPersonaCommitmentAddress } = await import('@/lib/solana/esms')
  const personaPda = getPersonaCommitmentAddress(toBytes(agentHash)).toBase58()
  if (prepared.solana) {
    const solana = prepared.solana
    if (
      solana.programId !== ASOL_SOLANA_PROGRAM_ID.toBase58() ||
      solana.personaPda !== personaPda ||
      solana.agentIdHex.toLowerCase() !== commitments.agentIdHex.toLowerCase() ||
      solana.targetPersonaHashHex.toLowerCase() !==
        commitments.targetPersonaHashHex.toLowerCase() ||
      solana.epochHashHex.toLowerCase() !== commitments.epochHashHex.toLowerCase()
    ) {
      throw new Error('Wallet preparation contains inconsistent Solana commitments.')
    }
  }
  if (prepared.evm) {
    const evm = prepared.evm
    if (!matchesEvmNetwork(evm, network)) {
      throw new Error('Wallet preparation does not match the selected EVM network or registry.')
    }
    const expectedData = encodeFunctionData({
      abi: IDENTITY_REGISTRY_ABI,
      functionName: 'register',
      args: [evm.agentURI],
    })
    if (evm.data.toLowerCase() !== expectedData.toLowerCase())
      throw new Error('Wallet preparation contains unexpected EVM calldata.')
    let registration: ReturnType<typeof readRegistrationEndpoints>
    try {
      registration = readRegistrationEndpoints(evm.agentURI)
    } catch {
      throw new Error('Wallet preparation contains an invalid registration URI.')
    }
    if (
      !registration.success ||
      registration.data.endpoints.solanaPersonaPda !== personaPda ||
      registration.data.endpoints.personaCommitment.toLowerCase() !==
        commitments.targetPersonaHashHex.toLowerCase()
    ) {
      throw new Error('Wallet preparation contains inconsistent registration commitments.')
    }
  }
}
