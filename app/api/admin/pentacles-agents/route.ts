import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { adminErrorResponse, requireAdmin } from '@/lib/admin-auth'
import { recordAdminAction } from '@/lib/admin/audit'
import { requireAdminRequest } from '@/lib/security/privileged-api-auth'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }

function getBackendUrl() {
  return (
    process.env.PENTACLES_CONTROLLER_URL ||
    process.env.NEXT_PUBLIC_BACKEND_URL ||
    process.env.BACKEND_URL ||
    'https://api.agents.alchm.kitchen'
  )
}

function getInternalApiSecret() {
  return process.env.INTERNAL_API_SECRET || ''
}

const PentaclesActionSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('control'),
      paused: z.boolean().optional(),
      dryRun: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('evaluate'),
      dryRun: z.boolean().optional(),
      maxAgents: z.number().int().min(1).max(500).optional(),
      maxActions: z.number().int().min(1).max(500).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('preview'),
      maxAgents: z.number().int().min(1).max(500).optional(),
      maxActions: z.number().int().min(1).max(500).optional(),
    })
    .strict(),
])

async function proxy(path: string, init?: RequestInit): Promise<NextResponse> {
  const internalSecret = getInternalApiSecret()
  if (!internalSecret) {
    return NextResponse.json(
      { success: false, error: 'INTERNAL_API_SECRET is not configured' },
      { status: 503, headers: NO_STORE }
    )
  }

  try {
    const response = await fetch(
      `${getBackendUrl().replace(/\/$/, '')}/api/pentacles-agents/${path}`,
      {
        ...init,
        headers: {
          Authorization: `Bearer ${internalSecret}`,
          'Content-Type': 'application/json',
          ...(init?.headers ?? {}),
        },
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
      }
    )
    if (response.status === 204 || response.status === 205 || response.status === 304) {
      return new NextResponse(null, { status: response.status, headers: NO_STORE })
    }
    const text = await response.text()
    if (response.status >= 500) {
      console.error(`[pentacles-agents] Upstream returned ${response.status}:`, text)
      return NextResponse.json(
        { success: false, error: 'Upstream Pentacles controller error' },
        { status: 502, headers: NO_STORE }
      )
    }
    let payload: unknown = null
    if (text) {
      try {
        payload = JSON.parse(text)
      } catch {
        return NextResponse.json(
          { success: false, error: 'Invalid JSON from upstream controller' },
          { status: 502, headers: NO_STORE }
        )
      }
    }
    return NextResponse.json(payload, { status: response.status, headers: NO_STORE })
  } catch (error) {
    console.error('[pentacles-agents] Upstream controller error:', error)
    return NextResponse.json(
      { success: false, error: 'Upstream Pentacles controller unavailable' },
      { status: 502, headers: NO_STORE }
    )
  }
}

export async function GET() {
  const admin = await requireAdmin()
  if (!admin.ok) return adminErrorResponse(admin)
  return proxy('status')
}

export async function POST(request: NextRequest) {
  const access = await requireAdminRequest(request)
  if (!access.ok) return access.response

  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return NextResponse.json(
      { success: false, error: 'Invalid JSON body' },
      { status: 400, headers: NO_STORE }
    )
  }

  const parsed = PentaclesActionSchema.safeParse(rawBody)
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: 'Invalid operator action' },
      { status: 400, headers: NO_STORE }
    )
  }

  if (!getInternalApiSecret()) {
    return NextResponse.json(
      { success: false, error: 'INTERNAL_API_SECRET is not configured' },
      { status: 503, headers: NO_STORE }
    )
  }

  const { action, ...payload } = parsed.data
  const audit = await recordAdminAction(access.admin, {
    action: `pentacles.agents.${action}`,
    targetType: 'pentacles_agents',
    targetId: 'scheduler',
    after: payload,
  })
  if (!audit.recorded) {
    return NextResponse.json(
      { success: false, error: 'Audit log unavailable; operator action aborted' },
      { status: 503, headers: NO_STORE }
    )
  }

  return proxy(action, { method: 'POST', body: JSON.stringify(payload) })
}
