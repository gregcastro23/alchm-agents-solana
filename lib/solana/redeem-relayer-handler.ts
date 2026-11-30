import { Connection, PublicKey } from '@solana/web3.js'
import bs58 from 'bs58'
import { NextResponse } from 'next/server'
import nacl from 'tweetnacl'

import {
  AsolSolanaClient,
  solanaExplorerTransactionUrl,
  type AsolSolanaWallet,
  type EsmsAmounts,
} from '@/lib/solana/asol-solana-client'
import {
  ASOL_SOLANA_PROGRAM_ID,
  assertU64,
  buildRedeemAuthorizationMessage,
  getEsmsMintAddresses,
} from '@/lib/solana/esms'
import { getSolanaServiceSigner } from '@/lib/solana/kms-signer'
import { getSolanaNetworkConfig, SQUADS_V4_PROGRAM_ID_STR } from '@/lib/solana/network-config'
import { resolveSolanaRpcUrls } from '@/lib/solana/rpc-failover'
import { DEFAULT_STAR_VAULT_MAX_RATE_ATOMS_PER_USDC_DAY } from '@/lib/solana/star-vault'
import { MAX_LEDGER_ATOMS } from '@/lib/solana/vectors'

const NO_STORE = { 'Cache-Control': 'no-store' }

export interface RedeemRelayerClient {
  programId: PublicKey
  fetchClusterDomain(): Promise<Uint8Array>
  hasOrderReceipt(orderId: Uint8Array): Promise<boolean>
  readEsmsBalances(owner: PublicKey | string): Promise<EsmsAmounts>
  redeemForEsms(args: {
    orderId: Uint8Array
    amounts: EsmsAmounts
    holder: PublicKey
    holderSignature: Uint8Array
    clusterDomain: Uint8Array
    deadline: bigint
    sponsor?: PublicKey
  }): Promise<string>
}

export interface RedeemRelayerDeps {
  createClient?: (wallet: AsolSolanaWallet) => RedeemRelayerClient
  getSigner?: () => AsolSolanaWallet | null
  nowMs?: () => number
  networkConfig?: () => ReturnType<typeof getSolanaNetworkConfig>
}

function defaultNetworkConfig() {
  try {
    return getSolanaNetworkConfig()
  } catch {
    return getSolanaNetworkConfig({
      NODE_ENV: 'development',
      SOLANA_NETWORK: 'devnet',
    })
  }
}

function defaultCreateClient(wallet: AsolSolanaWallet): RedeemRelayerClient {
  const rpcUrls = resolveSolanaRpcUrls()
  const connection = new Connection(
    rpcUrls[0] ?? process.env.SOLANA_RPC_URL ?? 'https://api.devnet.solana.com',
    'confirmed'
  )
  return new AsolSolanaClient({ connection, wallet })
}

function parseBytes32Hex(value: unknown, label: string): { hex: string; bytes: Uint8Array } {
  if (typeof value !== 'string') {
    throw new Error(`${label} must be a 32-byte hex string`)
  }
  const clean = value.trim().replace(/^0x/i, '').toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(clean)) {
    throw new Error(`${label} must be a 32-byte hex string`)
  }
  const bytes = Uint8Array.from(Buffer.from(clean, 'hex'))
  if (bytes.every(b => b === 0)) {
    throw new Error(`${label} must be non-zero`)
  }
  return { hex: `0x${clean}`, bytes }
}

function parseEd25519Signature(value: unknown): Uint8Array {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error('signature must be a 64-byte base58 or hex string')
  }
  const trimmed = value.trim()
  let bytes: Uint8Array
  if (/^(0x)?[0-9a-fA-F]{128}$/.test(trimmed)) {
    const clean = trimmed.replace(/^0x/i, '')
    bytes = Uint8Array.from(Buffer.from(clean, 'hex'))
  } else {
    bytes = bs58.decode(trimmed)
  }
  if (bytes.length !== 64) {
    throw new Error('signature must decode to exactly 64 bytes')
  }
  return bytes
}

function parseEsmsAmounts(raw: unknown): EsmsAmounts {
  if (!Array.isArray(raw) || raw.length !== 4) {
    throw new Error('amounts must be a 4-element array of integer strings')
  }
  const parsed = raw.map((item, idx) => {
    const amount = assertU64(item, `amounts[${idx}]`)
    if (amount > MAX_LEDGER_ATOMS) {
      throw new RangeError(`amounts[${idx}] exceeds MAX_LEDGER_ATOMS`)
    }
    return amount
  }) as unknown as EsmsAmounts
  if (parsed.every(a => a === 0n)) {
    throw new Error('at least one ESMS amount must be greater than zero')
  }
  return parsed
}

export async function handleSolanaRedeemGet(deps: RedeemRelayerDeps = {}): Promise<Response> {
  const cfg = (deps.networkConfig ?? defaultNetworkConfig)()
  const mints = getEsmsMintAddresses(ASOL_SOLANA_PROGRAM_ID)
  let clusterDomain = cfg.clusterDomainHex

  try {
    const readWallet: AsolSolanaWallet = {
      publicKey: ASOL_SOLANA_PROGRAM_ID,
      signTransaction: async tx => tx,
      signAllTransactions: async txs => txs,
    }
    const client = (deps.createClient ?? defaultCreateClient)(readWallet)
    const onChainDomain = await client.fetchClusterDomain()
    if (onChainDomain.length === 32 && !onChainDomain.every(b => b === 0)) {
      clusterDomain = Buffer.from(onChainDomain).toString('hex')
    }
  } catch {
    // Fall back to static clusterDomainHex from networkConfig when RPC is offline/unconfigured.
  }

  return NextResponse.json(
    {
      programId: ASOL_SOLANA_PROGRAM_ID.toBase58(),
      cluster: cfg.network,
      caip2: cfg.caip2,
      clusterDomain,
      esmsMints: {
        spirit: mints[0].toBase58(),
        essence: mints[1].toBase58(),
        matter: mints[2].toBase58(),
        substance: mints[3].toBase58(),
      },
      squadsProgramId: SQUADS_V4_PROGRAM_ID_STR,
      defaultStarVaultMaxRateAtomsPerUsdcDay: DEFAULT_STAR_VAULT_MAX_RATE_ATOMS_PER_USDC_DAY.toString(),
    },
    { status: 200, headers: NO_STORE }
  )
}

export async function handleSolanaRedeemPost(
  req: Request,
  deps: RedeemRelayerDeps = {}
): Promise<Response> {
  let body: Record<string, unknown>
  try {
    body = (await req.json()) as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400, headers: NO_STORE })
  }

  let holderPubkey: PublicKey
  try {
    if (typeof body.holder !== 'string') throw new Error('holder is required')
    holderPubkey = new PublicKey(body.holder.trim())
  } catch {
    return NextResponse.json(
      { error: 'Valid base58 `holder` public key is required', code: 'invalid_holder' },
      { status: 400, headers: NO_STORE }
    )
  }

  let orderIdHex: string
  let orderIdBytes: Uint8Array
  try {
    const parsed = parseBytes32Hex(body.orderId, 'orderId')
    orderIdHex = parsed.hex
    orderIdBytes = parsed.bytes
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Invalid orderId',
        code: 'invalid_order_id',
      },
      { status: 400, headers: NO_STORE }
    )
  }

  let amounts: EsmsAmounts
  try {
    amounts = parseEsmsAmounts(body.amounts)
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Invalid amounts',
        code: 'invalid_amounts',
      },
      { status: 400, headers: NO_STORE }
    )
  }

  let deadline: bigint
  try {
    deadline = assertU64(body.deadline, 'deadline')
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Invalid deadline',
        code: 'invalid_deadline',
      },
      { status: 400, headers: NO_STORE }
    )
  }

  const nowSec = BigInt(Math.floor((deps.nowMs ?? Date.now)() / 1000))
  if (deadline <= nowSec) {
    return NextResponse.json(
      { error: 'Redeem authorization deadline has expired', code: 'authorization_expired' },
      { status: 400, headers: NO_STORE }
    )
  }

  let sigBytes: Uint8Array
  try {
    sigBytes = parseEd25519Signature(body.signature)
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Invalid signature',
        code: 'invalid_signature',
      },
      { status: 400, headers: NO_STORE }
    )
  }

  let signer: AsolSolanaWallet | null
  try {
    signer = (deps.getSigner ?? (() => getSolanaServiceSigner()))()
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Solana service signer misconfigured',
        code: 'signer_unavailable',
      },
      { status: 503, headers: NO_STORE }
    )
  }
  if (!signer) {
    return NextResponse.json(
      { error: 'Solana service signer is not configured', code: 'signer_unavailable' },
      { status: 503, headers: NO_STORE }
    )
  }

  const client = (deps.createClient ?? defaultCreateClient)(signer)

  let clusterDomain: Uint8Array
  try {
    clusterDomain = await client.fetchClusterDomain()
    if (clusterDomain.length !== 32 || clusterDomain.every(b => b === 0)) {
      throw new Error('ProgramConfig.cluster_domain is unset or invalid')
    }
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Failed to fetch on-chain cluster domain',
        code: 'cluster_domain_unavailable',
      },
      { status: 503, headers: NO_STORE }
    )
  }

  const clusterDomainHex = Buffer.from(clusterDomain).toString('hex')
  const message = buildRedeemAuthorizationMessage({
    programId: client.programId,
    clusterDomain,
    holder: holderPubkey,
    orderId: orderIdBytes,
    amounts,
    deadline,
  })

  if (!nacl.sign.detached.verify(message, sigBytes, holderPubkey.toBytes())) {
    return NextResponse.json(
      { error: 'Holder Ed25519 signature verification failed', code: 'bad_signature' },
      { status: 401, headers: NO_STORE }
    )
  }

  try {
    if (await client.hasOrderReceipt(orderIdBytes)) {
      return NextResponse.json(
        { ok: true, orderId: orderIdHex, alreadyProcessed: true, clusterDomain: clusterDomainHex },
        { status: 200, headers: NO_STORE }
      )
    }
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Failed to verify order receipt status',
        code: 'receipt_check_failed',
      },
      { status: 502, headers: NO_STORE }
    )
  }

  let balances: EsmsAmounts
  try {
    balances = await client.readEsmsBalances(holderPubkey)
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Failed to read holder ESMS balances',
        code: 'balance_unavailable',
      },
      { status: 502, headers: NO_STORE }
    )
  }

  for (let i = 0; i < 4; i++) {
    if (balances[i] < amounts[i]) {
      return NextResponse.json(
        {
          error: `Insufficient ESMS balance for element ${i}`,
          code: 'insufficient_esms',
        },
        { status: 400, headers: NO_STORE }
      )
    }
  }

  try {
    const txSig = await client.redeemForEsms({
      orderId: orderIdBytes,
      amounts,
      holder: holderPubkey,
      holderSignature: sigBytes,
      clusterDomain,
      deadline,
    })
    return NextResponse.json(
      {
        ok: true,
        signature: txSig,
        orderId: orderIdHex,
        explorerUrl: solanaExplorerTransactionUrl(txSig),
        clusterDomain: clusterDomainHex,
      },
      { status: 200, headers: NO_STORE }
    )
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Solana redeem_for_esms transaction failed',
        code: 'redeem_tx_failed',
      },
      { status: 502, headers: NO_STORE }
    )
  }
}
