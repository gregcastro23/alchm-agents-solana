import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import {
  isEntitledToForgedVessel,
  isRestrictedProfileRow,
} from '@/lib/agents/forged-privacy-profile'
import { resolveForgedViewer } from '@/lib/agents/forged-privacy.server'
import { resolveAnyAgentRecord } from '@/lib/agents/resolve-any-agent'
import {
  MAINNET_EVM_NETWORKS,
  executeOmnichainAnchor,
  readPersistedOnchainReceipt,
} from '@/lib/philosophers-stone/omnichain-anchor'
import { rateLimit } from '@/lib/security/rate-limit'
import { buildSolanaAgentMetadata } from '@/lib/solana/agent-metadata'

export const dynamic = 'force-dynamic'

const AnchorRequestSchema = z.object({
  mode: z.enum(['relay', 'prepare_wallet', 'confirm_wallet']).default('relay'),
  evmNetwork: z.enum(['arcTestnet', 'baseSepolia', 'base', 'testnet', 'mainnet']).optional(),
  targets: z.array(z.enum(['solana', 'evm', 'ens', 'walrus'])).optional(),
  walletAddress: z
    .string()
    .regex(/^0x[a-fA-F0-9]{40}$/)
    .optional(),
  solanaWalletAddress: z
    .string()
    .regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/)
    .optional(),
  evmTxHash: z
    .string()
    .regex(/^0x[a-fA-F0-9]{64}$/)
    .optional(),
  solanaTxSignature: z.string().min(32).max(128).optional(),
  walrusBlobUrl: z.string().url().optional(),
})

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ slug: string }> }
): Promise<NextResponse> {
  const { slug: id } = await context.params
  const solanaMeta = buildSolanaAgentMetadata(id)
  const receipt = await readPersistedOnchainReceipt(id)
  return NextResponse.json({
    success: true,
    agentId: id,
    solana: solanaMeta,
    onchain: receipt,
  })
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
): Promise<NextResponse> {
  const { slug: id } = await context.params

  let rawBody: unknown
  try {
    rawBody = await req.json()
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 })
  }

  const parsed = AnchorRequestSchema.safeParse(rawBody)
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: 'Invalid anchor request parameters' },
      { status: 400 }
    )
  }

  const viewer = await resolveForgedViewer()
  if (!viewer.userId) {
    return NextResponse.json(
      { success: false, error: 'Authentication is required to anchor an agent on-chain' },
      { status: 401 }
    )
  }

  const record = await resolveAnyAgentRecord(id)
  if (!record) {
    return NextResponse.json({ success: false, error: 'Agent not found' }, { status: 404 })
  }

  const isRestricted = record.row !== null && isRestrictedProfileRow(record.row)
  if (isRestricted) {
    if (!isEntitledToForgedVessel(record.row!, viewer)) {
      return NextResponse.json(
        { success: false, error: 'Only the creator of this vessel may anchor it on-chain' },
        { status: 403 }
      )
    }
  } else if (!viewer.isAdmin) {
    return NextResponse.json(
      { success: false, error: 'Only administrators may anchor canonical roster agents' },
      { status: 403 }
    )
  }

  const resolvedNetwork = parsed.data.evmNetwork ?? 'arcTestnet'
  const resolvedTargets = parsed.data.targets?.length
    ? parsed.data.targets
    : (['solana', 'evm', 'walrus', 'ens'] as const)

  if (
    parsed.data.mode === 'confirm_wallet' &&
    !parsed.data.evmTxHash &&
    !parsed.data.solanaTxSignature &&
    !parsed.data.walrusBlobUrl &&
    !parsed.data.targets?.length
  ) {
    return NextResponse.json(
      {
        success: false,
        error:
          'confirm_wallet requires at least one transaction signature, tx hash, or walrus blob url',
      },
      { status: 400 }
    )
  }

  const allowMainnetRelay = Boolean(
    viewer.isAdmin && process.env.ALLOW_MAINNET_ANCHOR_RELAY === 'true'
  )
  if (
    parsed.data.mode === 'relay' &&
    resolvedTargets.includes('evm') &&
    MAINNET_EVM_NETWORKS.has(resolvedNetwork) &&
    !allowMainnetRelay
  ) {
    return NextResponse.json(
      {
        success: false,
        error: `Server relay is blocked on ${resolvedNetwork}; switch to Wallet Sign mode.`,
      },
      { status: 403 }
    )
  }

  const rlKey =
    parsed.data.mode === 'relay'
      ? `anchor-relay:${viewer.userId}`
      : `anchor-wallet:${viewer.userId}`
  const rl = rateLimit(rlKey, {
    limit: parsed.data.mode === 'relay' ? 5 : 20,
    windowMs: 60 * 60 * 1000,
  })
  if (!rl.ok) {
    return NextResponse.json(
      { success: false, error: 'Rate limit exceeded for on-chain anchoring. Please retry later.' },
      {
        status: 429,
        headers: {
          'Retry-After': String(Math.max(1, Math.ceil(rl.resetMs / 1000))),
        },
      }
    )
  }

  const originUrl = process.env.NEXT_PUBLIC_APP_URL ?? req.nextUrl.origin

  try {
    const result = await executeOmnichainAnchor({
      agent: record.agent,
      isRestrictedVessel: isRestricted,
      mode: parsed.data.mode,
      evmNetwork: parsed.data.evmNetwork,
      targets: parsed.data.targets,
      originUrl,
      walletAddress: parsed.data.walletAddress,
      solanaWalletAddress: parsed.data.solanaWalletAddress,
      evmTxHash: parsed.data.evmTxHash as `0x${string}` | undefined,
      solanaTxSignature: parsed.data.solanaTxSignature,
      walrusBlobUrl: parsed.data.walrusBlobUrl,
      allowMainnetRelay,
    })

    return NextResponse.json({
      success: true,
      result,
    })
  } catch (err) {
    console.error(`[anchor-onchain] failed for ${id}:`, err)
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'On-chain anchoring failed',
      },
      { status: 500 }
    )
  }
}
