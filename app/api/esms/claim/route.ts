import { NextRequest, NextResponse } from 'next/server'
import { keccak256, toHex, isAddress, zeroAddress, type Address, type Hex } from 'viem'
import { PublicKey } from '@solana/web3.js'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { randomUUID } from 'crypto'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { syncDebitToAlchm } from '@/lib/alchm-debit-sync'
import { mintEsmsClaim } from '@/lib/esms-chain/minter'
import { readEsmsClaimed } from '@/lib/esms-chain/contract'
import {
  mintEsmsClaimSolana,
  getSolanaClaimSettlementProof,
  toSolanaOnchainAmounts,
} from '@/lib/solana/solana-minter'
import { getSolanaNetworkConfig } from '@/lib/solana/network-config'

export const dynamic = 'force-dynamic'

const ClaimIdSchema = z.custom<Hex>(
  value => typeof value === 'string' && /^0x[0-9a-fA-F]{64}$/.test(value)
)
const AmountSchema = z
  .union([
    z.number().finite().nonnegative(),
    z
      .string()
      .regex(/^\d+(?:\.\d+)?$/)
      .max(64),
  ])
  .transform(value => new Prisma.Decimal(value))
  .refine(value => value.lte('99999999.9999'), 'Amount exceeds ledger precision')
const AmountsSchema = z
  .object({
    spirit: AmountSchema.default(0),
    essence: AmountSchema.default(0),
    matter: AmountSchema.default(0),
    substance: AmountSchema.default(0),
  })
  .strict()
const ClaimRequestSchema = z
  .object({
    amounts: AmountsSchema.optional(),
    claimId: ClaimIdSchema.optional(),
    walletAddress: z.string().trim().min(1).max(64).optional(),
    chainNamespace: z.enum(['solana', 'eip155']).optional(),
  })
  .refine(body => body.claimId !== undefined || body.amounts !== undefined)

type Wallet = { namespace: 'solana'; address: string } | { namespace: 'eip155'; address: Address }

function parseWallet(address: string): Wallet | null {
  if (isAddress(address)) return address === zeroAddress ? null : { namespace: 'eip155', address }
  try {
    return new PublicKey(address).toBase58() === address ? { namespace: 'solana', address } : null
  } catch {
    return null
  }
}

function dustResponse() {
  return NextResponse.json(
    {
      error: 'Claim amounts round down to zero on-chain atoms (minimum 0.0001 ESMS per element).',
      code: 'zero_onchain_atoms',
    },
    { status: 400 }
  )
}

/**
 * Claim off-chain ESMS to the user's Solana or Base wallet. Debit-first (authoritative
 * off-chain ledger), then mint on-chain. Both keyed by the same `claimId` →
 * idempotent end to end; a mint failure never grants free tokens (retryable).
 */
export async function POST(request: NextRequest) {
  const session = await auth()
  const userId = session?.user?.id
  const email = session?.user?.email
  if (!userId || !email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const user = await prisma.users.findUnique({
    where: { id: userId },
    select: { walletAddress: true },
  })
  if (!user?.walletAddress) {
    return NextResponse.json(
      { error: 'Connect your wallet (Privy or Solana) before claiming.' },
      { status: 400 }
    )
  }

  const parsed = ClaimRequestSchema.safeParse(await request.json().catch(() => undefined))
  if (!parsed.success) return NextResponse.json({ error: 'Invalid claim request' }, { status: 400 })
  const body = parsed.data
  const requestedClaimId = body.claimId

  const existingClaim = requestedClaimId
    ? await prisma.esms_claims.findUnique({ where: { id: requestedClaimId } })
    : null
  if (requestedClaimId && (!existingClaim || existingClaim.userId !== userId)) {
    return NextResponse.json({ error: 'Claim not found' }, { status: 404 })
  }
  if (existingClaim?.status === 'minted' && existingClaim.txHash) {
    return NextResponse.json({ ok: true, claimId: existingClaim.id, txHash: existingClaim.txHash })
  }

  const wallet = parseWallet(
    existingClaim?.walletAddress ?? body.walletAddress ?? user.walletAddress
  )
  if (!wallet) return NextResponse.json({ error: 'Invalid wallet address' }, { status: 400 })
  const isSolana = wallet.namespace === 'solana'
  const network = isSolana
    ? `solana-${getSolanaNetworkConfig().network}`
    : process.env.NEXT_PUBLIC_ESMS_CHAIN === 'base'
      ? 'base'
      : 'base-sepolia'

  if (
    existingClaim &&
    (existingClaim.network !== network ||
      (body.walletAddress !== undefined && body.walletAddress !== existingClaim.walletAddress) ||
      (body.chainNamespace !== undefined && body.chainNamespace !== wallet.namespace))
  ) {
    return NextResponse.json(
      { error: 'Claim retry must use its original wallet and network' },
      { status: 409 }
    )
  }
  if (body.chainNamespace !== undefined && body.chainNamespace !== wallet.namespace) {
    return NextResponse.json({ error: 'Wallet does not match chain namespace' }, { status: 400 })
  }

  const stored = existingClaim
    ? AmountsSchema.safeParse({
        spirit: String(existingClaim.spirit),
        essence: String(existingClaim.essence),
        matter: String(existingClaim.matter),
        substance: String(existingClaim.substance),
      })
    : null
  if (stored && !stored.success) {
    return NextResponse.json({ error: 'Stored claim amounts are invalid' }, { status: 409 })
  }
  const amounts = stored?.data ?? body.amounts
  if (!amounts || Object.values(amounts).every(amount => amount.isZero())) {
    return NextResponse.json({ error: 'Nothing to claim' }, { status: 400 })
  }
  if (
    stored &&
    body.amounts &&
    (!amounts.spirit.eq(body.amounts.spirit) ||
      !amounts.essence.eq(body.amounts.essence) ||
      !amounts.matter.eq(body.amounts.matter) ||
      !amounts.substance.eq(body.amounts.substance))
  ) {
    return NextResponse.json(
      { error: 'Claim retry must use its original amounts' },
      { status: 409 }
    )
  }
  if (isSolana && Object.values(amounts).every(amount => amount.lt('0.0001'))) return dustResponse()
  if (Object.values(amounts).some(amount => amount.decimalPlaces() > 4)) {
    return NextResponse.json(
      { error: 'Claim amounts allow at most four decimal places' },
      { status: 400 }
    )
  }
  const amountStrings = {
    spirit: amounts.spirit.toFixed(),
    essence: amounts.essence.toFixed(),
    matter: amounts.matter.toFixed(),
    substance: amounts.substance.toFixed(),
  }
  if (isSolana) {
    try {
      const onchainAtoms = toSolanaOnchainAmounts(amountStrings)
      if (onchainAtoms.every(amount => amount === 0n)) return dustResponse()
    } catch {
      return NextResponse.json({ error: 'Claim exceeds Solana amount limits' }, { status: 400 })
    }
  }

  const claimId = requestedClaimId ?? keccak256(toHex(`${userId}:${randomUUID()}`))
  if (!existingClaim) {
    await prisma.esms_claims.create({
      data: {
        id: claimId,
        userId,
        walletAddress: wallet.address,
        ...amounts,
        status: 'pending',
        network,
      },
    })
  }

  // 2) Debit off-chain FIRST (authoritative; idempotent by claimId; never throws).
  if (existingClaim?.status !== 'debited') {
    const debit = await syncDebitToAlchm({
      userEmail: email,
      amounts: amountStrings,
      operationType: 'onchain_claim',
      source: 'onchain_claim',
      idempotencyKey: claimId,
      metadata: {
        agentName: 'onchain_claim',
        actionType: 'esms_onchain_claim',
        activationScore: 0,
        triggers: [],
      },
    })
    if (!debit.ok) {
      const code = debit.reason === 'insufficient_funds' ? 402 : debit.skipped ? 503 : 502
      await prisma.esms_claims.update({
        where: { id: claimId },
        data: { status: 'failed', error: debit.error || debit.reason || 'debit failed' },
      })
      return NextResponse.json(
        {
          error:
            debit.reason === 'insufficient_funds'
              ? 'Insufficient off-chain balance'
              : debit.error || 'Off-chain debit failed',
        },
        { status: code }
      )
    }
    await prisma.esms_claims.update({
      where: { id: claimId },
      data: { status: 'debited', error: null },
    })
  }

  // 3) Mint on-chain (idempotent by claimId; the backend minter pays gas/fees).
  try {
    const txHash = isSolana
      ? await mintEsmsClaimSolana({ recipient: wallet.address, claimId, amounts: amountStrings })
      : await mintEsmsClaim({ to: wallet.address, claimId, amounts: amountStrings })

    await prisma.esms_claims.update({
      where: { id: claimId },
      data: { status: 'minted', txHash, error: null },
    })
    return NextResponse.json({
      ok: true,
      claimId,
      txHash,
      network,
    })
  } catch (err) {
    // Off-chain debit already applied — leave status 'debited' for retry; the on-chain
    // claimId guard prevents a double-mint on retry.
    console.error('[esms/claim] mint failed after debit (retryable):', err)
    try {
      if (isSolana) {
        const proof = await getSolanaClaimSettlementProof(claimId)
        if (proof.settled) {
          await prisma.esms_claims.update({
            where: { id: claimId },
            data: { status: 'minted', txHash: proof.txHash, error: null },
          })
          return NextResponse.json({ ok: true, claimId, txHash: proof.txHash })
        }
      } else {
        if (await readEsmsClaimed(claimId)) {
          const recoveredTxHash = existingClaim?.txHash ?? claimId
          await prisma.esms_claims.update({
            where: { id: claimId },
            data: { status: 'minted', txHash: recoveredTxHash, error: null },
          })
          return NextResponse.json({ ok: true, claimId, txHash: recoveredTxHash })
        }
      }
    } catch (reconciliationError) {
      console.warn('[esms/claim] could not reconcile claim state:', reconciliationError)
    }
    await prisma.esms_claims.update({
      where: { id: claimId },
      data: { error: 'mint failed (retryable)' },
    })
    return NextResponse.json(
      {
        error: 'Off-chain balance debited; on-chain mint pending — retry shortly.',
        claimId,
        retryable: true,
      },
      { status: 502 }
    )
  }
}
