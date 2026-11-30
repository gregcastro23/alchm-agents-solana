import { Connection, PublicKey } from '@solana/web3.js'
import { NextResponse } from 'next/server'

import { hasInternalApiSecret } from '@/lib/security/internal-auth'
import {
  AsolSolanaClient,
  solanaExplorerTransactionUrl,
  type AsolSolanaWallet,
  type EsmsAmounts,
} from '@/lib/solana/asol-solana-client'
import { assertU64 } from '@/lib/solana/esms'
import { getSolanaServiceSigner } from '@/lib/solana/kms-signer'
import { resolveSolanaRpcUrls } from '@/lib/solana/rpc-failover'
import { MAX_LEDGER_ATOMS } from '@/lib/solana/vectors'

const NO_STORE = { 'Cache-Control': 'no-store' }

export interface ClaimMintRelayerClient {
  hasClaimReceipt(claimId: Uint8Array): Promise<boolean>
  claimMintEsms(args: {
    claimId: Uint8Array
    ledgerReferenceHash: Uint8Array
    recipient: PublicKey
    amounts: EsmsAmounts
    authority?: PublicKey
  }): Promise<string>
}

export interface ClaimMintRelayerDeps {
  isAuthorized?: (req: Request) => boolean
  createClient?: (wallet: AsolSolanaWallet) => ClaimMintRelayerClient
  getSigner?: () => AsolSolanaWallet | null
}

function defaultCreateClient(wallet: AsolSolanaWallet): ClaimMintRelayerClient {
  const rpcUrls = resolveSolanaRpcUrls()
  const connection = new Connection(
    rpcUrls[0] ?? process.env.SOLANA_RPC_URL ?? 'https://api.devnet.solana.com',
    'confirmed'
  )
  return new AsolSolanaClient({ connection, wallet })
}

function parseNonZeroBytes32Hex(value: unknown, label: string): { hex: string; bytes: Uint8Array } {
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

export async function handleSolanaClaimMintPost(
  req: Request,
  deps: ClaimMintRelayerDeps = {}
): Promise<Response> {
  const authorized = (deps.isAuthorized ?? hasInternalApiSecret)(req)
  if (!authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE })
  }

  let body: Record<string, unknown>
  try {
    body = (await req.json()) as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400, headers: NO_STORE })
  }

  let claimIdHex: string
  let claimIdBytes: Uint8Array
  try {
    const parsed = parseNonZeroBytes32Hex(body.claimId, 'claimId')
    claimIdHex = parsed.hex
    claimIdBytes = parsed.bytes
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Invalid claimId', code: 'invalid_claim_id' },
      { status: 400, headers: NO_STORE }
    )
  }

  let refBytes: Uint8Array
  try {
    refBytes = parseNonZeroBytes32Hex(body.ledgerReferenceHash, 'ledgerReferenceHash').bytes
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Invalid ledgerReferenceHash',
        code: 'invalid_ledger_reference_hash',
      },
      { status: 400, headers: NO_STORE }
    )
  }

  let recipientPubkey: PublicKey
  try {
    if (typeof body.recipient !== 'string') throw new Error('recipient is required')
    recipientPubkey = new PublicKey(body.recipient.trim())
  } catch {
    return NextResponse.json(
      { error: 'Valid base58 `recipient` public key is required', code: 'invalid_recipient' },
      { status: 400, headers: NO_STORE }
    )
  }

  let amounts: EsmsAmounts
  try {
    amounts = parseEsmsAmounts(body.amounts)
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Invalid amounts', code: 'invalid_amounts' },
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

  try {
    if (await client.hasClaimReceipt(claimIdBytes)) {
      return NextResponse.json(
        { ok: true, claimId: claimIdHex, alreadyProcessed: true },
        { status: 200, headers: NO_STORE }
      )
    }
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Failed to verify claim receipt status',
        code: 'receipt_check_failed',
      },
      { status: 502, headers: NO_STORE }
    )
  }

  try {
    const txSig = await client.claimMintEsms({
      claimId: claimIdBytes,
      ledgerReferenceHash: refBytes,
      recipient: recipientPubkey,
      amounts,
      authority: signer.publicKey,
    })
    return NextResponse.json(
      {
        ok: true,
        signature: txSig,
        claimId: claimIdHex,
        explorerUrl: solanaExplorerTransactionUrl(txSig),
      },
      { status: 200, headers: NO_STORE }
    )
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Solana claim_mint_esms transaction failed',
        code: 'claim_mint_tx_failed',
      },
      { status: 502, headers: NO_STORE }
    )
  }
}
