import { createHash } from 'node:crypto'
import { Connection, PublicKey } from '@solana/web3.js'
import { createPublicClient, http, type Address, type Hex } from 'viem'
import type { CraftedAgent } from '@/lib/agent-types'
import { extractSunSign } from '@/lib/agents/forged-privacy'
import { prisma } from '@/lib/db'
import {
  buildAgentTextRecords,
  buildRegistrationFile,
  ensLabel,
  type Erc8004RegistrationFile,
} from '@/lib/erc8004'
import {
  chainFor,
  decodeRegisteredEventFromLogs,
  prepareRegisterAgentTx,
  registerAgent,
  rpcFor,
  type Erc8004Network,
  type PreparedRegisterAgentTx,
} from '@/lib/erc8004/register-client'
import { ARC_TESTNET, globalAgentId } from '@/lib/erc8004/registry'
import { anchorPersonaState, buildPersonaCommitments } from '@/lib/jepa/onchain-sync'
import { mergeSetSubname } from '@/lib/namestone'
import { buildSolanaAgentMetadata } from '@/lib/solana/agent-metadata'
import { PUBLIC_SOLANA_DEVNET_RPC, resolveSolanaRpcUrls } from '@/lib/solana/rpc-failover'
import { snapshotCraftedAgentToWalrus } from '@/lib/walrus/persona-snapshot'

export type AnchorTargetLeg = 'solana' | 'evm' | 'ens' | 'walrus'
export type AnchorExecutionMode = 'relay' | 'prepare_wallet' | 'confirm_wallet'

export const MAINNET_EVM_NETWORKS = new Set<Erc8004Network>(['mainnet', 'base'])

const KNOWN_ERC4337_ENTRYPOINTS = new Set([
  '0x0000000071727de22e5e9d8baf0edac6f37da032', // EntryPoint v0.7
  '0x4337084d9e255ff0702461cf8895ce9e3b5ff108', // EntryPoint v0.8
  '0x43370900c883f7e728b1ea8816c835674a77d976', // EntryPoint v0.9
  '0x5ff137d4b0fdcd49dca30c7cf57e578a026d2789', // EntryPoint v0.6
])

const PERSONA_COMMITMENT_MIN_BYTES = 154
const PERSONA_COMMITMENT_DISCRIMINATOR = createHash('sha256')
  .update('account:PersonaCommitment')
  .digest()
  .subarray(0, 8)

export interface SolanaAnchorReceipt {
  status: 'submitted' | 'skipped' | 'failed'
  cluster: 'devnet'
  programId: string
  personaPda: string
  transactionHash?: string
  explorerUrl?: string
  reason?: string
}

export interface EvmAnchorReceipt {
  status: 'submitted' | 'skipped' | 'failed'
  network: Erc8004Network
  chainId: number
  registry: Address
  agentId?: string
  globalId?: string
  txHash?: Hex
  explorerUrl?: string
  planetaryRegistryTxHash?: string
  preparedTx?: PreparedRegisterAgentTx
  reason?: string
}

export interface WalrusAnchorReceipt {
  status: 'submitted' | 'skipped' | 'failed'
  backend?: 'memwal' | 'walrus-http'
  blobId?: string
  url?: string
  encrypted?: boolean
  reason?: string
}

export interface EnsAnchorReceipt {
  status: 'submitted' | 'skipped' | 'failed'
  ensName?: string
  registrationAgentId?: string
  memoryUrl?: string
  reason?: string
}

export interface OmnichainAnchorReceipt {
  agentId: string
  anchoredAt: string
  commitments: {
    agentIdHex: Hex
    targetPersonaHashHex: Hex
    epochHashHex: Hex
  }
  solana?: SolanaAnchorReceipt
  evm?: EvmAnchorReceipt
  walrus?: WalrusAnchorReceipt
  ens?: EnsAnchorReceipt
  prepared?: {
    evm?: PreparedRegisterAgentTx
    solana?: {
      programId: string
      personaPda: string
      agentIdHex: Hex
      targetPersonaHashHex: Hex
      epochHashHex: Hex
      cluster: 'devnet'
    }
  }
}

export interface ExecuteOmnichainAnchorArgs {
  agent: CraftedAgent
  isRestrictedVessel: boolean
  mode: AnchorExecutionMode
  evmNetwork?: Erc8004Network
  targets?: AnchorTargetLeg[]
  originUrl: string
  walletAddress?: string
  solanaWalletAddress?: string
  evmTxHash?: Hex
  solanaTxSignature?: string
  walrusBlobUrl?: string
  allowMainnetRelay?: boolean
}

function deterministicPersonaVector(agent: CraftedAgent): Float64Array {
  const digest = createHash('sha256')
    .update(
      JSON.stringify({
        id: agent.id,
        name: agent.name,
        monicaConstant: agent.consciousness?.monicaConstant ?? null,
        dominantElement: agent.consciousness?.dominantElement ?? 'Fire',
        sunSign: extractSunSign(agent.consciousness?.natalChart) ?? 'Unknown',
        sacredStats: agent.sacredStats ?? null,
      })
    )
    .digest()
  const vec = new Float64Array(64)
  for (let i = 0; i < 64; i += 1) {
    vec[i] = (digest[i % digest.length]! / 255) * 2 - 1
  }
  return vec
}

function evmExplorerTxUrl(network: Erc8004Network, txHash: string): string {
  if (network === 'arcTestnet') return `${ARC_TESTNET.explorer}/tx/${txHash}`
  const chain = chainFor(network)
  const baseUrl = chain.blockExplorers?.default.url ?? 'https://etherscan.io'
  return `${baseUrl.replace(/\/$/, '')}/tx/${txHash}`
}

function solanaExplorerTxUrl(signature: string): string {
  return `https://explorer.solana.com/tx/${encodeURIComponent(signature)}?cluster=devnet`
}

/**
 * Privacy-safe ERC-8004 registration document: ONLY allow-listed public metadata
 * (name, title, Sun sign, element, A2A/Web endpoints, ENS, Solana PDA, and SHA-256
 * commitment hash). Never includes birth dates, times, coordinates, non-Sun signs,
 * degrees, or owner free text.
 */
export function buildPrivacySafeAgentRegistration(args: {
  agent: CraftedAgent
  originUrl: string
  ensName?: string
  personaCommitmentHex: string
  solanaPersonaPda: string
}): Erc8004RegistrationFile {
  const origin = args.originUrl.replace(/\/$/, '')
  const sunSign = extractSunSign(args.agent.consciousness?.natalChart)
  const element = args.agent.consciousness?.dominantElement
  const qualifier = [sunSign ? `${sunSign} Sun` : null, element ? `${element} Vessel` : null]
    .filter(Boolean)
    .join(' · ')
  const description = qualifier
    ? `${args.agent.name} — ${args.agent.title} (${qualifier})`
    : `${args.agent.name} — ${args.agent.title}`

  const baseFile = buildRegistrationFile({
    name: args.agent.name,
    description,
    ensName: args.ensName,
    a2aCardUrl: `${origin}/a2a/${encodeURIComponent(args.agent.id)}/.well-known/agent-card.json`,
    webUrl: `${origin}/agent/${encodeURIComponent(args.agent.id)}`,
    x402Support: true,
    active: true,
    supportedTrust: ['reputation', 'crypto-economic'],
  })

  return {
    ...baseFile,
    endpoints: {
      solanaPersonaPda: args.solanaPersonaPda,
      personaCommitment: args.personaCommitmentHex,
    },
  }
}

function readExistingOnchainReceipt(background: unknown): Partial<OmnichainAnchorReceipt> {
  if (!background || typeof background !== 'object' || Array.isArray(background)) return {}
  const oc = (background as Record<string, unknown>).onchain
  return oc && typeof oc === 'object' && !Array.isArray(oc)
    ? (oc as Partial<OmnichainAnchorReceipt>)
    : {}
}

function mergeLegReceipt<T extends { status: 'submitted' | 'skipped' | 'failed' }>(
  prevLeg: T | undefined,
  nextLeg: T | undefined
): T | undefined {
  if (!nextLeg) return prevLeg
  if (nextLeg.status === 'submitted') return nextLeg
  if (prevLeg?.status === 'submitted') return prevLeg
  return nextLeg
}

/** Merge new rail receipts onto an existing persisted omnichain receipt without clobbering submitted legs. */
export function mergeOmnichainReceipts(
  prev: Partial<OmnichainAnchorReceipt> | null | undefined,
  next: OmnichainAnchorReceipt
): OmnichainAnchorReceipt {
  if (!prev) return next
  return {
    ...prev,
    ...next,
    commitments: next.commitments ?? prev.commitments,
    solana: mergeLegReceipt(prev.solana, next.solana),
    evm: mergeLegReceipt(prev.evm, next.evm),
    walrus: mergeLegReceipt(prev.walrus, next.walrus),
    ens: mergeLegReceipt(prev.ens, next.ens),
  }
}

function doesRegisteredUriMatchVessel(args: {
  agentURI: string
  expectedAgentURI: string
  expectedPersonaPda: string
}): boolean {
  if (args.agentURI === args.expectedAgentURI) return true
  const prefix = 'data:application/json;base64,'
  if (!args.agentURI.startsWith(prefix)) return false
  try {
    const decoded = Buffer.from(args.agentURI.slice(prefix.length), 'base64').toString('utf8')
    const parsed = JSON.parse(decoded) as { endpoints?: { solanaPersonaPda?: unknown } }
    return parsed?.endpoints?.solanaPersonaPda === args.expectedPersonaPda
  } catch {
    return false
  }
}

function collectSolanaTxAccountKeys(tx: {
  transaction?: { message?: unknown }
  meta?: { loadedAddresses?: { writable?: PublicKey[]; readonly?: PublicKey[] } | null } | null
}): Set<string> {
  const keys = new Set<string>()
  const addKey = (k: unknown) => {
    if (!k) return
    if (typeof k === 'string') keys.add(k)
    else if (typeof (k as { toBase58?: () => string }).toBase58 === 'function') {
      keys.add((k as { toBase58: () => string }).toBase58())
    }
  }
  const msg = tx.transaction?.message as
    | {
        accountKeys?: unknown[]
        staticAccountKeys?: unknown[]
        getAccountKeys?: (opts?: unknown) => { keySegments?: () => unknown[][] }
      }
    | undefined
  if (Array.isArray(msg?.accountKeys)) msg.accountKeys.forEach(addKey)
  if (Array.isArray(msg?.staticAccountKeys)) msg.staticAccountKeys.forEach(addKey)
  if (typeof msg?.getAccountKeys === 'function') {
    try {
      const resolved = msg.getAccountKeys({
        accountKeysFromLookups: tx.meta?.loadedAddresses ?? undefined,
      })
      if (typeof resolved?.keySegments === 'function') {
        for (const seg of resolved.keySegments()) seg.forEach(addKey)
      }
    } catch {
      // Static keys fallback already collected above.
    }
  }
  tx.meta?.loadedAddresses?.writable?.forEach(addKey)
  tx.meta?.loadedAddresses?.readonly?.forEach(addKey)
  return keys
}

export async function readPersistedOnchainReceipt(
  agentId: string
): Promise<Partial<OmnichainAnchorReceipt> | null> {
  try {
    const row = await prisma?.historical_agents?.findUnique?.({
      where: { agentId },
      select: { background: true },
    })
    if (row?.background) {
      const parsed = readExistingOnchainReceipt(row.background)
      if (Object.keys(parsed).length > 0) return parsed
    }
  } catch {
    // Non-fatal if DB unavailable in unit tests
  }

  try {
    const ledgerRows = await prisma?.created_agents?.findMany?.({
      where: {
        blueprint: {
          path: ['agentId'],
          equals: agentId,
        },
      },
      select: { blueprint: true },
      take: 3,
    })
    if (Array.isArray(ledgerRows)) {
      for (const row of ledgerRows) {
        const parsed = readExistingOnchainReceipt(row.blueprint)
        if (Object.keys(parsed).length > 0) return parsed
      }
    }
  } catch {
    // Non-fatal if DB unavailable in unit tests
  }
  return null
}

async function persistOnchainReceipt(
  agentId: string,
  receipt: OmnichainAnchorReceipt
): Promise<void> {
  try {
    const existingRow = await prisma?.historical_agents?.findUnique?.({
      where: { agentId },
      select: { background: true },
    })
    if (existingRow && prisma?.historical_agents?.update) {
      const prevBg =
        existingRow.background &&
        typeof existingRow.background === 'object' &&
        !Array.isArray(existingRow.background)
          ? (existingRow.background as Record<string, unknown>)
          : {}
      const prevOnchain = readExistingOnchainReceipt(prevBg)
      const merged = mergeOmnichainReceipts(prevOnchain, receipt)
      await prisma.historical_agents.update({
        where: { agentId },
        data: {
          background: {
            ...prevBg,
            onchain: merged as unknown as Record<string, never>,
          },
        },
      })
    }
  } catch (err) {
    console.warn('[omnichain-anchor] failed to persist historical_agents receipt:', err)
  }

  try {
    const ledgerRows = await prisma?.created_agents?.findMany?.({
      where: {
        blueprint: {
          path: ['agentId'],
          equals: agentId,
        },
      },
      select: { id: true, blueprint: true },
      take: 3,
    })
    if (Array.isArray(ledgerRows) && prisma?.created_agents?.update) {
      for (const row of ledgerRows) {
        const bp =
          row.blueprint && typeof row.blueprint === 'object' && !Array.isArray(row.blueprint)
            ? (row.blueprint as Record<string, unknown>)
            : {}
        const prevOnchain = readExistingOnchainReceipt(bp)
        const merged = mergeOmnichainReceipts(prevOnchain, receipt)
        await prisma.created_agents.update({
          where: { id: row.id },
          data: {
            blueprint: {
              ...bp,
              onchain: merged as unknown as Record<string, never>,
            },
          },
        })
      }
    }
  } catch (err) {
    console.warn('[omnichain-anchor] failed to persist created_agents receipt:', err)
  }
}

export async function executeOmnichainAnchor(
  args: ExecuteOmnichainAnchorArgs
): Promise<OmnichainAnchorReceipt> {
  const evmNetwork: Erc8004Network = args.evmNetwork ?? 'arcTestnet'
  const targets = new Set<AnchorTargetLeg>(
    args.targets?.length ? args.targets : ['solana', 'evm', 'walrus', 'ens']
  )

  const solanaMeta = buildSolanaAgentMetadata(args.agent.id)
  const label = ensLabel(args.agent.id)
  const ensDomain = process.env.NAMESTONE_DOMAIN
  const ensName = ensDomain ? `${label}.${ensDomain}` : undefined

  const commitments = buildPersonaCommitments({
    agentId: args.agent.id,
    targetPersona: deterministicPersonaVector(args.agent),
    epochHash: `forge:${args.agent.id}:${args.agent.consciousness?.monicaConstant ?? 'unmeasured'}`,
  })

  const registrationFile = buildPrivacySafeAgentRegistration({
    agent: args.agent,
    originUrl: args.originUrl,
    ensName,
    personaCommitmentHex: commitments.targetPersonaHashHex,
    solanaPersonaPda: solanaMeta.persona_pda,
  })
  const preparedEvmTx = prepareRegisterAgentTx({
    network: evmNetwork,
    file: registrationFile,
  })

  if (args.mode === 'prepare_wallet') {
    return {
      agentId: args.agent.id,
      anchoredAt: new Date().toISOString(),
      commitments: {
        agentIdHex: commitments.agentNode,
        targetPersonaHashHex: commitments.targetPersonaHashHex,
        epochHashHex: commitments.epochHashHex,
      },
      prepared: {
        ...(targets.has('evm') ? { evm: preparedEvmTx } : {}),
        ...(targets.has('solana')
          ? {
              solana: {
                programId: solanaMeta.program_id,
                personaPda: solanaMeta.persona_pda,
                agentIdHex: commitments.agentNode,
                targetPersonaHashHex: commitments.targetPersonaHashHex,
                epochHashHex: commitments.epochHashHex,
                cluster: solanaMeta.cluster,
              },
            }
          : {}),
      },
    }
  }

  const receipt: OmnichainAnchorReceipt = {
    agentId: args.agent.id,
    anchoredAt: new Date().toISOString(),
    commitments: {
      agentIdHex: commitments.agentNode,
      targetPersonaHashHex: commitments.targetPersonaHashHex,
      epochHashHex: commitments.epochHashHex,
    },
  }

  let persistChain = Promise.resolve()
  const saveProgress = () => {
    const snapshot: OmnichainAnchorReceipt = {
      ...receipt,
      anchoredAt: new Date().toISOString(),
    }
    persistChain = persistChain.then(() => persistOnchainReceipt(args.agent.id, snapshot))
    return persistChain
  }

  if (args.mode === 'confirm_wallet') {
    let verifiedEvmOwner: Address | undefined

    if (args.evmTxHash) {
      try {
        const chain = chainFor(evmNetwork)
        const client = createPublicClient({
          chain,
          transport: http(rpcFor(chain, evmNetwork)),
        })
        const txReceipt = await client.waitForTransactionReceipt({ hash: args.evmTxHash })
        if (txReceipt.status !== 'success') {
          throw new Error(`EVM transaction did not succeed (status=${String(txReceipt.status)})`)
        }
        const txTo = txReceipt.to?.toLowerCase()
        const isDirectRegistryCall = txTo === preparedEvmTx.registry.toLowerCase()
        const isEntryPointCall = Boolean(txTo && KNOWN_ERC4337_ENTRYPOINTS.has(txTo))
        if (!isDirectRegistryCall && !isEntryPointCall) {
          throw new Error(
            `EVM tx target (${txReceipt.to ?? 'none'}) does not match ERC-8004 IdentityRegistry (${preparedEvmTx.registry})`
          )
        }
        const decoded = decodeRegisteredEventFromLogs(txReceipt.logs, preparedEvmTx.registry)
        if (args.walletAddress) {
          const expectedWallet = args.walletAddress.toLowerCase()
          if (isDirectRegistryCall && txReceipt.from?.toLowerCase() !== expectedWallet) {
            throw new Error(
              `EVM tx sender (${txReceipt.from ?? 'unknown'}) does not match walletAddress (${args.walletAddress})`
            )
          }
          if (decoded.owner.toLowerCase() !== expectedWallet) {
            throw new Error(
              `ERC-8004 Registered owner (${decoded.owner}) does not match walletAddress (${args.walletAddress})`
            )
          }
        }
        if (
          !doesRegisteredUriMatchVessel({
            agentURI: decoded.agentURI,
            expectedAgentURI: preparedEvmTx.agentURI,
            expectedPersonaPda: solanaMeta.persona_pda,
          })
        ) {
          throw new Error('ERC-8004 Registered.agentURI does not match this agent vessel')
        }
        verifiedEvmOwner = decoded.owner
        receipt.evm = {
          status: 'submitted',
          network: evmNetwork,
          chainId: preparedEvmTx.chainId,
          registry: preparedEvmTx.registry,
          agentId: decoded.agentId.toString(),
          globalId: globalAgentId(decoded.agentId, preparedEvmTx.registry, preparedEvmTx.chainId),
          txHash: args.evmTxHash,
          explorerUrl: evmExplorerTxUrl(evmNetwork, args.evmTxHash),
        }
      } catch (err) {
        receipt.evm = {
          status: 'failed',
          network: evmNetwork,
          chainId: preparedEvmTx.chainId,
          registry: preparedEvmTx.registry,
          txHash: args.evmTxHash,
          explorerUrl: evmExplorerTxUrl(evmNetwork, args.evmTxHash),
          reason: err instanceof Error ? err.message : String(err),
        }
      }
      await saveProgress()
    }

    if (args.solanaTxSignature) {
      try {
        const rpcUrl = resolveSolanaRpcUrls()[0] ?? PUBLIC_SOLANA_DEVNET_RPC
        const conn = new Connection(rpcUrl, 'confirmed')
        const tx = await conn.getTransaction(args.solanaTxSignature, {
          commitment: 'confirmed',
          maxSupportedTransactionVersion: 0,
        })
        if (!tx) {
          throw new Error('Solana transaction not found or not yet confirmed on cluster')
        }
        if (tx.meta?.err) {
          throw new Error(`Solana tx failed: ${JSON.stringify(tx.meta.err)}`)
        }
        const txAccountKeys = collectSolanaTxAccountKeys(tx)
        if (!txAccountKeys.has(solanaMeta.program_id)) {
          throw new Error(
            `Solana transaction does not reference ASOL program (${solanaMeta.program_id})`
          )
        }
        if (!txAccountKeys.has(solanaMeta.persona_pda)) {
          throw new Error(
            `Solana transaction does not reference PersonaCommitment PDA (${solanaMeta.persona_pda})`
          )
        }

        const pdaInfo = await conn.getAccountInfo(
          new PublicKey(solanaMeta.persona_pda),
          'confirmed'
        )
        if (!pdaInfo) {
          throw new Error(`PersonaCommitment PDA ${solanaMeta.persona_pda} not found on-chain`)
        }
        if (pdaInfo.owner.toBase58() !== solanaMeta.program_id) {
          throw new Error(
            `PersonaCommitment PDA owner mismatch: expected ${solanaMeta.program_id}, got ${pdaInfo.owner.toBase58()}`
          )
        }
        if (pdaInfo.data.length < PERSONA_COMMITMENT_MIN_BYTES) {
          throw new Error(
            `PersonaCommitment PDA data truncated (${pdaInfo.data.length} bytes < ${PERSONA_COMMITMENT_MIN_BYTES})`
          )
        }
        const data = Buffer.from(pdaInfo.data)
        if (!data.subarray(0, 8).equals(PERSONA_COMMITMENT_DISCRIMINATOR)) {
          throw new Error('PersonaCommitment PDA discriminator mismatch')
        }
        const expectedAgentIdBytes = Buffer.from(commitments.agentNode.slice(2), 'hex')
        if (!data.subarray(9, 41).equals(expectedAgentIdBytes)) {
          throw new Error('PersonaCommitment PDA agent_id mismatch')
        }
        const expectedTargetHashBytes = Buffer.from(
          commitments.targetPersonaHashHex.slice(2),
          'hex'
        )
        if (!data.subarray(41, 73).equals(expectedTargetHashBytes)) {
          throw new Error('PersonaCommitment PDA target_persona_hash mismatch')
        }
        if (args.solanaWalletAddress) {
          const pdaWriter = new PublicKey(data.subarray(113, 145)).toBase58()
          const expectedWriter = new PublicKey(args.solanaWalletAddress).toBase58()
          if (pdaWriter !== expectedWriter) {
            throw new Error(
              `PersonaCommitment writer (${pdaWriter}) does not match solanaWalletAddress (${expectedWriter})`
            )
          }
        }

        receipt.solana = {
          status: 'submitted',
          cluster: 'devnet',
          programId: solanaMeta.program_id,
          personaPda: solanaMeta.persona_pda,
          transactionHash: args.solanaTxSignature,
          explorerUrl: solanaExplorerTxUrl(args.solanaTxSignature),
        }
      } catch (err) {
        receipt.solana = {
          status: 'failed',
          cluster: 'devnet',
          programId: solanaMeta.program_id,
          personaPda: solanaMeta.persona_pda,
          transactionHash: args.solanaTxSignature,
          explorerUrl: solanaExplorerTxUrl(args.solanaTxSignature),
          reason: err instanceof Error ? err.message : String(err),
        }
      }
      await saveProgress()
    }

    if (targets.has('walrus')) {
      try {
        const walrusRes = await snapshotCraftedAgentToWalrus(args.agent, {
          isRestrictedVessel: args.isRestrictedVessel,
        })
        receipt.walrus = {
          status: 'submitted',
          backend: walrusRes.memory.backend,
          blobId: walrusRes.memory.blobId,
          url: walrusRes.memory.url,
          encrypted: walrusRes.memory.encrypted,
        }
      } catch (err) {
        receipt.walrus = {
          status: 'failed',
          reason: err instanceof Error ? err.message : String(err),
        }
      }
      await saveProgress()
    }

    if (targets.has('ens')) {
      const priorReceipt = await readPersistedOnchainReceipt(args.agent.id)
      const effectiveEvm = receipt.evm ?? priorReceipt?.evm
      const effectiveWalrusUrl =
        receipt.walrus?.url ?? args.walrusBlobUrl ?? priorReceipt?.walrus?.url
      receipt.ens = await anchorEnsLeg({
        label,
        ensName,
        description: registrationFile.description,
        originUrl: args.originUrl,
        agentId: args.agent.id,
        solanaPersonaPda: solanaMeta.persona_pda,
        memoryUrl: effectiveWalrusUrl,
        evmReceipt: effectiveEvm,
        walletAddress: verifiedEvmOwner ?? args.walletAddress,
      })
      await saveProgress()
    }

    await persistChain
    return receipt
  }

  // Default mode: 'relay' — enforce mainnet guardrail & per-agent rail idempotency.
  if (targets.has('evm') && MAINNET_EVM_NETWORKS.has(evmNetwork) && !args.allowMainnetRelay) {
    throw new Error(
      `Server relay is blocked on ${evmNetwork} unless allowMainnetRelay is enabled — use Wallet Sign mode`
    )
  }

  const existingReceipt = await readPersistedOnchainReceipt(args.agent.id)
  const samePersonaCommit =
    existingReceipt?.commitments?.targetPersonaHashHex === commitments.targetPersonaHashHex

  const canReuseSolana =
    targets.has('solana') && existingReceipt?.solana?.status === 'submitted' && samePersonaCommit
  const canReuseWalrus =
    targets.has('walrus') && existingReceipt?.walrus?.status === 'submitted' && samePersonaCommit
  const canReuseEvm =
    targets.has('evm') &&
    existingReceipt?.evm?.status === 'submitted' &&
    existingReceipt.evm.network === evmNetwork

  const needsDualSyncSolana = targets.has('solana') && !canReuseSolana
  const needsDualSyncEvm = targets.has('evm') && evmNetwork === 'baseSepolia' && !canReuseEvm

  const [dualSync, walrusResult, evmResult] = await Promise.all([
    needsDualSyncSolana || needsDualSyncEvm
      ? anchorPersonaState(args.agent.id, {
          state: { targetPersona: deterministicPersonaVector(args.agent) },
          context: { epochHash: commitments.epochHashHex.slice(2) },
          ...(!targets.has('solana') || canReuseSolana
            ? {
                anchorSolana: async () => existingReceipt?.solana?.transactionHash ?? null,
              }
            : {}),
          ...(canReuseEvm
            ? {
                anchorEvm: async () => null,
              }
            : {}),
        })
      : Promise.resolve(null),
    !targets.has('walrus')
      ? Promise.resolve(undefined)
      : canReuseWalrus
        ? Promise.resolve(existingReceipt.walrus)
        : snapshotCraftedAgentToWalrus(args.agent, {
            isRestrictedVessel: args.isRestrictedVessel,
          })
            .then(async res => {
              const leg: WalrusAnchorReceipt = {
                status: 'submitted',
                backend: res.memory.backend,
                blobId: res.memory.blobId,
                url: res.memory.url,
                encrypted: res.memory.encrypted,
              }
              receipt.walrus = leg
              await saveProgress()
              return leg
            })
            .catch(async err => {
              const leg: WalrusAnchorReceipt = {
                status: 'failed',
                reason: err instanceof Error ? err.message : String(err),
              }
              receipt.walrus = leg
              await saveProgress()
              return leg
            }),
    !targets.has('evm')
      ? Promise.resolve(undefined)
      : canReuseEvm
        ? Promise.resolve(existingReceipt.evm)
        : registerAgent({ network: evmNetwork, file: registrationFile })
            .then(async res => {
              const leg: EvmAnchorReceipt = {
                status: 'submitted',
                network: evmNetwork,
                chainId: res.chainId,
                registry: res.registry,
                agentId: res.agentId.toString(),
                globalId: res.globalId,
                txHash: res.txHash,
                explorerUrl: evmExplorerTxUrl(evmNetwork, res.txHash),
              }
              receipt.evm = leg
              await saveProgress()
              return leg
            })
            .catch(async err => {
              const msg = err instanceof Error ? err.message : String(err)
              const isMissingSigner = msg.includes('No signer configured')
              const leg: EvmAnchorReceipt = {
                status: isMissingSigner ? 'skipped' : 'failed',
                network: evmNetwork,
                chainId: preparedEvmTx.chainId,
                registry: preparedEvmTx.registry,
                preparedTx: preparedEvmTx,
                reason: isMissingSigner
                  ? 'No server EVM signer configured — use Wallet Sign mode'
                  : msg,
              }
              receipt.evm = leg
              await saveProgress()
              return leg
            }),
  ])

  if (targets.has('solana')) {
    if (canReuseSolana && existingReceipt?.solana) {
      receipt.solana = existingReceipt.solana
    } else {
      const sol = dualSync?.solana
      receipt.solana = {
        status: sol?.status ?? 'skipped',
        cluster: 'devnet',
        programId: solanaMeta.program_id,
        personaPda: solanaMeta.persona_pda,
        ...(sol?.transactionHash
          ? {
              transactionHash: sol.transactionHash,
              explorerUrl: solanaExplorerTxUrl(sol.transactionHash),
            }
          : {}),
        ...(sol?.reason ? { reason: sol.reason } : {}),
      }
      await saveProgress()
    }
  }

  if (evmResult) {
    receipt.evm = {
      ...evmResult,
      ...(dualSync?.evm?.transactionHash
        ? { planetaryRegistryTxHash: dualSync.evm.transactionHash }
        : {}),
    }
    if (!canReuseEvm) {
      await saveProgress()
    }
  }

  if (walrusResult) {
    receipt.walrus = walrusResult
  }

  if (targets.has('ens')) {
    const effectiveEvm = receipt.evm ?? existingReceipt?.evm
    const effectiveWalrusUrl =
      receipt.walrus?.url ?? args.walrusBlobUrl ?? existingReceipt?.walrus?.url
    const previousEnsRegId =
      existingReceipt?.ens?.registrationAgentId ?? existingReceipt?.evm?.agentId
    const previousEnsMemUrl = existingReceipt?.ens?.memoryUrl ?? existingReceipt?.walrus?.url
    const canReuseEns =
      existingReceipt?.ens?.status === 'submitted' &&
      existingReceipt.ens.ensName === ensName &&
      effectiveEvm?.agentId === previousEnsRegId &&
      effectiveWalrusUrl === previousEnsMemUrl

    if (canReuseEns && existingReceipt?.ens) {
      receipt.ens = existingReceipt.ens
    } else {
      receipt.ens = await anchorEnsLeg({
        label,
        ensName,
        description: registrationFile.description,
        originUrl: args.originUrl,
        agentId: args.agent.id,
        solanaPersonaPda: solanaMeta.persona_pda,
        memoryUrl: effectiveWalrusUrl,
        evmReceipt: effectiveEvm,
        walletAddress: args.walletAddress,
      })
      await saveProgress()
    }
  }

  await persistChain
  return receipt
}

async function anchorEnsLeg(args: {
  label: string
  ensName?: string
  description: string
  originUrl: string
  agentId: string
  solanaPersonaPda: string
  memoryUrl?: string
  evmReceipt?: EvmAnchorReceipt
  walletAddress?: string
}): Promise<EnsAnchorReceipt> {
  if (!process.env.NAMESTONE_API_KEY || !process.env.NAMESTONE_DOMAIN) {
    return {
      status: 'skipped',
      ...(args.ensName ? { ensName: args.ensName } : {}),
      reason: 'NAMESTONE_API_KEY or NAMESTONE_DOMAIN is unconfigured',
    }
  }
  const origin = args.originUrl.replace(/\/$/, '')
  try {
    await mergeSetSubname({
      name: args.label,
      ...(args.walletAddress ? { address: args.walletAddress } : {}),
      textRecords: buildAgentTextRecords({
        context: args.description,
        a2aUrl: `${origin}/a2a/${encodeURIComponent(args.agentId)}/.well-known/agent-card.json`,
        webUrl: `${origin}/agent/${encodeURIComponent(args.agentId)}`,
        solanaPersonaPda: args.solanaPersonaPda,
        memoryUrl: args.memoryUrl,
        ...(args.evmReceipt?.agentId
          ? {
              registration: {
                agentId: BigInt(args.evmReceipt.agentId),
                chainId: args.evmReceipt.chainId,
                registry: args.evmReceipt.registry,
              },
            }
          : {}),
      }),
    })
    return {
      status: 'submitted',
      ensName: args.ensName,
      ...(args.evmReceipt?.agentId ? { registrationAgentId: args.evmReceipt.agentId } : {}),
      ...(args.memoryUrl ? { memoryUrl: args.memoryUrl } : {}),
    }
  } catch (err) {
    return {
      status: 'failed',
      ...(args.ensName ? { ensName: args.ensName } : {}),
      reason: err instanceof Error ? err.message : String(err),
    }
  }
}
