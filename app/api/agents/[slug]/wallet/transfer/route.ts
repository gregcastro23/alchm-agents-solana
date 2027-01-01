import { NextRequest, NextResponse } from 'next/server'
import { isAddress } from 'viem'
import { z } from 'zod'
import { transferFromAgent, parseTransferAmount, isTransferAgentSlug } from '@/lib/agentkit/actions'
import { isCdpConfigured } from '@/lib/agentkit'
import { safeEqual } from '@/lib/security/secure-compare'

/**
 * POST /api/agents/{slug}/wallet/transfer   { to, amount, token? }
 *
 * Sends USDC (or ETH) from the agent's CDP wallet. PRIVILEGED — moving an agent's
 * funds is server-to-server only, gated by INTERNAL_API_SECRET. The endpoint is
 * DISABLED (503) unless that secret is configured; it never falls back to a
 * default. Amount is in human units (e.g. 1.5 = 1.5 USDC).
 */

const TransferRequestSchema = z.object({
  to: z.string().refine(value => isAddress(value), 'Invalid EVM recipient address'),
  amount: z.union([z.number().finite().positive(), z.string().trim().min(1)]),
  token: z.enum(['usdc', 'eth']).default('usdc'),
})

function authorized(req: NextRequest): boolean {
  const secret = process.env.INTERNAL_API_SECRET
  if (!secret) return false // disabled unless explicitly configured
  const header = req.headers.get('internal_api_secret') || req.headers.get('x-internal-secret')
  const bearer = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  return safeEqual(header, secret) || safeEqual(bearer, secret)
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  if (!process.env.INTERNAL_API_SECRET) {
    return NextResponse.json(
      { error: 'Agent transfers are disabled (INTERNAL_API_SECRET not set)' },
      { status: 503 }
    )
  }
  if (!authorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  if (!isCdpConfigured()) {
    return NextResponse.json({ error: 'CDP agent wallets are not configured' }, { status: 503 })
  }

  const { slug } = await params
  if (!isTransferAgentSlug(slug)) {
    return NextResponse.json({ error: 'Invalid agent wallet slug' }, { status: 400 })
  }

  const body: unknown = await req.json().catch(() => null)
  const parsed = TransferRequestSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          'Body must include { to: 0x-address, amount: positive decimal, token?: "usdc"|"eth" }',
      },
      { status: 400 }
    )
  }

  const { to, amount, token } = parsed.data
  const transferAmount = parseTransferAmount(amount, token)
  if (!transferAmount) {
    return NextResponse.json(
      { error: 'Amount must be positive and representable in the selected token without rounding' },
      { status: 400 }
    )
  }

  const result = await transferFromAgent(slug, to, transferAmount.amount, token)
  if (!result) {
    return NextResponse.json(
      { error: 'Transfer failed — invalid input, agent has no wallet, or on-chain error' },
      { status: 502 }
    )
  }
  return NextResponse.json(result)
}
