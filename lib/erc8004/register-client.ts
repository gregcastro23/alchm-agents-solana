/**
 * ERC-8004 register() client — mints an agent NFT on the IdentityRegistry by
 * calling `register(agentURI)`, where agentURI is the agent's registration file
 * encoded as a `data:` URI. Defaults to **Arc testnet** (registry pre-deployed at
 * 0x8004A818…, gas paid in USDC) to anchor the Circle/Arc bounty.
 *
 * Signing mirrors lib/esms-chain/minter.ts: prefer a Privy server wallet
 * (PRIVY_MINTER_WALLET_ID, no raw key), fall back to a viem private key
 * (ERC8004_DEPLOYER_PRIVATE_KEY or MINTER_PRIVATE_KEY) for local/testnet.
 *
 * After the tx confirms, the `agentId` (ERC-721 tokenId) is read from the
 * `Registered` event — feed it into the ENSIP-25 `agent-registration` record
 * (see lib/erc8004/ensip.ts → agentRegistrationKey).
 *
 * ⚠️ Set ARC_TESTNET_CHAIN_ID before any live Arc send — the chainId was not
 * confirmed during research (RPC https://rpc.testnet.arc.io/).
 */

import { alchemyWalletTransport, createSmartWalletClient } from '@alchemy/wallet-apis'
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  decodeEventLog,
  encodeFunctionData,
  fallback,
  getAddress,
  http,
  type Address,
  type Chain,
  type Hex,
} from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { base, baseSepolia, mainnet, sepolia } from 'viem/chains'
import { getPrivyClient } from '@/lib/privy/server'
import {
  ARC_TESTNET,
  ERC8004_ADDRESSES,
  IDENTITY_REGISTRY_ABI,
  TOPIC0,
  globalAgentId,
} from './registry'
import {
  buildRegistrationFile,
  toDataUri,
  type BuildRegistrationFileInput,
  type Erc8004RegistrationFile,
} from './registration-file'

export type Erc8004Network = 'mainnet' | 'testnet' | 'arcTestnet' | 'base' | 'baseSepolia'

/** viem chain for the Arc testnet (chainId via env — confirm before signing). */
export function arcTestnetChain(): Chain {
  const id = Number(process.env.ARC_TESTNET_CHAIN_ID ?? ARC_TESTNET.id)
  if (!id) {
    throw new Error('ARC_TESTNET_CHAIN_ID is not set — confirm Arc testnet chainId before signing')
  }
  return defineChain({
    id,
    name: ARC_TESTNET.name,
    // Arc gas is paid in USDC-TESTNET; decimals here are for display only.
    nativeCurrency: { name: 'USDC', symbol: 'USDC', decimals: 6 },
    rpcUrls: { default: { http: [process.env.ARC_TESTNET_RPC_URL ?? ARC_TESTNET.rpcUrl] } },
    blockExplorers: { default: { name: 'Arcscan', url: ARC_TESTNET.explorer } },
  })
}

export function chainFor(network: Erc8004Network): Chain {
  switch (network) {
    case 'mainnet':
      return mainnet
    case 'base':
      return base
    case 'baseSepolia':
      return baseSepolia
    case 'testnet':
      return sepolia
    case 'arcTestnet':
    default:
      return arcTestnetChain()
  }
}

export function registryFor(network: Erc8004Network): Address {
  return ERC8004_ADDRESSES[network].identity
}

const ALCHEMY_CHAIN_BASE_URLS: Partial<Record<number, string>> = {
  1: 'https://eth-mainnet.g.alchemy.com/v2',
  8453: 'https://base-mainnet.g.alchemy.com/v2',
  84532: 'https://base-sepolia.g.alchemy.com/v2',
  11155111: 'https://eth-sepolia.g.alchemy.com/v2',
  5042002: 'https://arc-testnet.g.alchemy.com/v2',
}

export function resolveAlchemyGasPolicyId(network: Erc8004Network): string | undefined {
  if (network === 'mainnet' || network === 'base') {
    return process.env.ALCHEMY_GAS_POLICY_ID_MAINNET?.trim() || undefined
  }
  return (
    process.env.ALCHEMY_GAS_POLICY_ID_TESTNET?.trim() ||
    process.env.ALCHEMY_GAS_POLICY_ID?.trim() ||
    undefined
  )
}

export function isAlchemyBsoSupportedNetwork(network: Erc8004Network): boolean {
  if (network === 'arcTestnet') {
    return process.env.ALCHEMY_ARC_BSO_ENABLED === 'true'
  }
  return true
}

function explicitRpcOverride(network?: Erc8004Network): string | undefined {
  if (process.env.ERC8004_RPC_URL) return process.env.ERC8004_RPC_URL
  if (network === 'base' && process.env.BASE_RPC_URL) return process.env.BASE_RPC_URL
  if (network === 'baseSepolia' && process.env.BASE_SEPOLIA_RPC_URL) {
    return process.env.BASE_SEPOLIA_RPC_URL
  }
  if (network === 'arcTestnet' && process.env.ARC_TESTNET_RPC_URL) {
    return process.env.ARC_TESTNET_RPC_URL
  }
  return undefined
}

function serverTransportFor(chain: Chain, network?: Erc8004Network) {
  const override = explicitRpcOverride(network)
  if (override) return http(override)
  const publicUrl = rpcFor(chain, network) ?? chain.rpcUrls.default.http[0]
  const apiKey = process.env.ALCHEMY_API_KEY?.trim()
  const alchemyBase = ALCHEMY_CHAIN_BASE_URLS[chain.id]
  if (apiKey && alchemyBase) {
    return fallback([http(`${alchemyBase}/${apiKey}`), http(publicUrl)])
  }
  return http(publicUrl)
}

export function rpcFor(chain: Chain, network?: Erc8004Network): string | undefined {
  return explicitRpcOverride(network) ?? chain.rpcUrls.default.http[0]
}

export interface RegisterAgentOptions {
  /** Target chain (default: arcTestnet). */
  network?: Erc8004Network
  /** A prebuilt registration file, OR `agent` fields to build one. */
  file?: Erc8004RegistrationFile
  agent?: BuildRegistrationFileInput
  /** Override the signing private key (else env). */
  privateKey?: Hex
}

export interface RegisterAgentResult {
  agentId: bigint
  globalId: string
  txHash: Hex
  /** The data: URI registered as the agent's tokenURI. */
  agentURI: string
  registry: Address
  chainId: number
  owner?: Address
  sponsored?: boolean
}

function resolveDeployerPrivateKey(explicit?: Hex): Hex | undefined {
  return (
    explicit ??
    ((process.env.ERC8004_DEPLOYER_PRIVATE_KEY as Hex | undefined) ||
      (process.env.MINTER_PRIVATE_KEY as Hex | undefined))
  )
}

/** Send the register() tx via Privy server wallet (preferred) or a viem key. */
async function sendRegisterTx(args: {
  chain: Chain
  network: Erc8004Network
  to: Address
  data: Hex
  privateKey?: Hex
}): Promise<Hex> {
  const { chain, network, to, data } = args

  // Preferred: Privy server wallet (no raw key, gas-sponsorable).
  const walletId = process.env.ERC8004_AGENT_WALLET_ID ?? process.env.PRIVY_MINTER_WALLET_ID
  const pk = resolveDeployerPrivateKey(args.privateKey)

  if (walletId && !args.privateKey) {
    const privy = getPrivyClient()
    // NOTE: verify the exact input shape against @privy-io/server-auth on first run.
    const res = (await (privy as any).walletApi.ethereum.sendTransaction({
      walletId,
      caip2: `eip155:${chain.id}`,
      transaction: { to, data },
    })) as { hash?: Hex; transactionHash?: Hex }
    const hash = res.hash ?? res.transactionHash
    if (!hash) throw new Error('Privy sendTransaction returned no hash')
    return hash
  }

  if (pk) {
    const account = privateKeyToAccount(pk)
    const client = createWalletClient({
      account,
      chain,
      transport: serverTransportFor(chain, network),
    })
    return client.sendTransaction({ to, data, account, chain })
  }

  throw new Error(
    'No signer configured: set ERC8004_AGENT_WALLET_ID / PRIVY_MINTER_WALLET_ID, or ERC8004_DEPLOYER_PRIVATE_KEY'
  )
}

export interface DecodedRegisteredEvent {
  agentId: bigint
  agentURI: string
  owner: Address
}

/** Decode `{ agentId, agentURI, owner }` from a register() receipt's `Registered` event. */
export function decodeRegisteredEventFromLogs(
  logs: readonly { address: string; topics: readonly string[]; data: string }[],
  registry: Address
): DecodedRegisteredEvent {
  for (const log of logs) {
    if (log.address.toLowerCase() !== registry.toLowerCase()) continue
    if (log.topics[0]?.toLowerCase() !== TOPIC0.Registered.toLowerCase()) continue
    const { args } = decodeEventLog({
      abi: IDENTITY_REGISTRY_ABI,
      eventName: 'Registered',
      data: log.data as Hex,
      topics: log.topics as [Hex, ...Hex[]],
    }) as { args: { agentId: bigint; agentURI: string; owner: Address } }
    return {
      agentId: args.agentId,
      agentURI: args.agentURI,
      owner: getAddress(args.owner),
    }
  }
  throw new Error('Registered event not found in tx receipt')
}

/** Decode the `agentId` from a register() receipt's `Registered` event. */
export function extractAgentIdFromLogs(
  logs: readonly { address: string; topics: readonly string[]; data: string }[],
  registry: Address
): bigint {
  return decodeRegisteredEventFromLogs(logs, registry).agentId
}

export interface PreparedRegisterAgentTx {
  network: Erc8004Network
  chainId: number
  chainName: string
  rpcUrl: string
  explorerUrl: string
  registry: Address
  agentURI: string
  data: Hex
  nativeCurrency: Chain['nativeCurrency']
}

/** Build unsigned `register(agentURI)` calldata + chain metadata for browser wallets. */
export function prepareRegisterAgentTx(opts: {
  network?: Erc8004Network
  file?: Erc8004RegistrationFile
  agent?: BuildRegistrationFileInput
}): PreparedRegisterAgentTx {
  const network = opts.network ?? 'arcTestnet'
  const chain = chainFor(network)
  const registry = registryFor(network)
  const file = opts.file ?? buildRegistrationFile(requireAgent(opts.agent))
  const agentURI = toDataUri(file)
  const data = encodeFunctionData({
    abi: IDENTITY_REGISTRY_ABI,
    functionName: 'register',
    args: [agentURI],
  })
  return {
    network,
    chainId: chain.id,
    chainName: chain.name,
    rpcUrl: rpcFor(chain, network) ?? chain.rpcUrls.default.http[0],
    explorerUrl: chain.blockExplorers?.default.url ?? ARC_TESTNET.explorer,
    registry,
    agentURI,
    data,
    nativeCurrency: chain.nativeCurrency,
  }
}

/**
 * Register an agent on the ERC-8004 IdentityRegistry. Builds the registration
 * file (if `agent` fields are given), encodes it as a data: URI, sends
 * `register(agentURI)`, waits for the receipt, and returns the minted agentId.
 */
export async function registerAgent(opts: RegisterAgentOptions = {}): Promise<RegisterAgentResult> {
  const prepared = prepareRegisterAgentTx(opts)
  const chain = chainFor(prepared.network)
  const publicClient = createPublicClient({
    chain,
    transport: serverTransportFor(chain, prepared.network),
  })

  const walletId = process.env.ERC8004_AGENT_WALLET_ID ?? process.env.PRIVY_MINTER_WALLET_ID
  const pk = resolveDeployerPrivateKey(opts.privateKey)
  const apiKey = process.env.ALCHEMY_API_KEY?.trim()
  const policyId = resolveAlchemyGasPolicyId(prepared.network)

  if (
    (!walletId || opts.privateKey) &&
    pk &&
    apiKey &&
    policyId &&
    isAlchemyBsoSupportedNetwork(prepared.network)
  ) {
    const signer = privateKeyToAccount(pk)
    const smartClient = createSmartWalletClient({
      signer,
      transport: alchemyWalletTransport({ apiKey }),
      chain,
      paymaster: { policyId },
    })
    const sendRes = (await smartClient.sendCalls({
      calls: [{ to: prepared.registry, data: prepared.data, value: 0n }],
      capabilities: { paymaster: { policyId } },
    })) as { id?: Hex; preparedCallIds?: Hex[] }
    const callId = sendRes.id ?? sendRes.preparedCallIds?.[0]
    if (!callId) {
      throw new Error('Alchemy sendCalls returned no call ID')
    }
    const callStatus = await smartClient.waitForCallsStatus({
      id: callId,
      timeout: 90_000,
    })
    if (callStatus.status && callStatus.status !== 'success') {
      throw new Error(`Alchemy sponsored call bundle failed (status=${callStatus.status})`)
    }
    const receiptEntry = callStatus.receipts?.[0]
    const txHash = receiptEntry?.transactionHash as Hex | undefined
    if (!txHash) {
      throw new Error('Alchemy waitForCallsStatus returned no transactionHash receipt')
    }

    const receiptLogs = receiptEntry?.logs as
      | readonly { address: string; topics: readonly string[]; data: string }[]
      | undefined
    const hasRegisteredLog = receiptLogs?.some(
      l =>
        l.address.toLowerCase() === prepared.registry.toLowerCase() &&
        l.topics[0]?.toLowerCase() === TOPIC0.Registered.toLowerCase()
    )
    const logs = hasRegisteredLog
      ? receiptLogs!
      : (await publicClient.waitForTransactionReceipt({ hash: txHash })).logs
    const decoded = decodeRegisteredEventFromLogs(logs, prepared.registry)

    return {
      agentId: decoded.agentId,
      globalId: globalAgentId(decoded.agentId, prepared.registry, chain.id),
      txHash,
      agentURI: prepared.agentURI,
      registry: prepared.registry,
      chainId: chain.id,
      owner: decoded.owner,
      sponsored: true,
    }
  }

  const txHash = await sendRegisterTx({
    chain,
    network: prepared.network,
    to: prepared.registry,
    data: prepared.data,
    privateKey: opts.privateKey,
  })
  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash })
  const decoded = decodeRegisteredEventFromLogs(receipt.logs, prepared.registry)

  return {
    agentId: decoded.agentId,
    globalId: globalAgentId(decoded.agentId, prepared.registry, chain.id),
    txHash,
    agentURI: prepared.agentURI,
    registry: prepared.registry,
    chainId: chain.id,
    owner: decoded.owner,
    sponsored: false,
  }
}

function requireAgent(agent?: BuildRegistrationFileInput): BuildRegistrationFileInput {
  if (!agent) throw new Error('registerAgent: provide either `file` or `agent` fields')
  return agent
}
