// @vitest-environment node
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const hoisted = vi.hoisted(() => {
  process.env.INTERNAL_API_SECRET = 'test-internal-secret'
  return {
    requireAdminMock: vi.fn(),
    queryRawMock: vi.fn(),
    mcpCountMock: vi.fn(),
    agentConvAggregateMock: vi.fn(),
    loadEconomyMock: vi.fn(async () => ({ alerts: [] })),
    loadPlanetaryMock: vi.fn(async () => ({ alerts: [] })),
    loadCodebaseMock: vi.fn(async () => ({ alerts: [] })),
    loadOnboardingMock: vi.fn(async () => ({ alerts: [] })),
    loadJobsMock: vi.fn(async () => ({ alerts: [] })),
    loadWtenMock: vi.fn(async () => ({ alerts: [] })),
    loadRecipeLatencyMock: vi.fn(async () => ({ alerts: [] })),
    loadRecipeActivityMock: vi.fn(async () => ({ alerts: [] })),
    loadSolanaMock: vi.fn(async () => ({ alerts: [] })),
    loadAgentsMock: vi.fn(async () => ({ alerts: [] })),
    loadLevelingMock: vi.fn(async () => ({ alerts: [] })),
    loadChatsMock: vi.fn(async () => ({ alerts: [] })),
    loadBuildMock: vi.fn(async () => ({ alerts: [] })),
    loadDashboardMock: vi.fn(async () => ({ alerts: [] })),
    buildOverviewPulseMock: vi.fn(),
  }
})

vi.mock('server-only', () => ({}))

vi.mock('@/lib/admin-auth', () => ({
  requireAdmin: hoisted.requireAdminMock,
  adminErrorResponse: (res: { status: number; error: string }) =>
    Response.json(
      { error: res.error },
      { status: res.status, headers: { 'Cache-Control': 'no-store' } }
    ),
}))

vi.mock('@/lib/db', () => ({
  prisma: {
    $queryRaw: hoisted.queryRawMock,
    mcp_invocations: { count: hoisted.mcpCountMock },
    agentConversation: { aggregate: hoisted.agentConvAggregateMock },
  },
}))

vi.mock('@/lib/admin/economy', () => ({ loadEconomyReport: hoisted.loadEconomyMock }))
vi.mock('@/lib/admin/planetary', () => ({ loadPlanetaryReport: hoisted.loadPlanetaryMock }))
vi.mock('@/lib/admin/codebase-health', () => ({
  loadCodebaseHealthReport: hoisted.loadCodebaseMock,
}))
vi.mock('@/lib/admin/onboarding', () => ({ loadOnboardingReport: hoisted.loadOnboardingMock }))
vi.mock('@/lib/admin/jobs', () => ({ loadJobsReport: hoisted.loadJobsMock }))
vi.mock('@/lib/admin/wten-link', () => ({ loadWtenLinkReport: hoisted.loadWtenMock }))
vi.mock('@/lib/admin/recipe-latency', () => ({ loadRecipeLatency: hoisted.loadRecipeLatencyMock }))
vi.mock('@/lib/admin/recipe-activity', () => ({
  loadRecipeActivity: hoisted.loadRecipeActivityMock,
}))
vi.mock('@/lib/admin/solana-chain', () => ({ loadSolanaChainReport: hoisted.loadSolanaMock }))
vi.mock('@/lib/admin/agents', () => ({ loadAgentsReport: hoisted.loadAgentsMock }))
vi.mock('@/lib/admin/leveling', () => ({ loadLevelingReport: hoisted.loadLevelingMock }))
vi.mock('@/lib/admin/chats', () => ({ loadChatsReport: hoisted.loadChatsMock }))
vi.mock('@/lib/admin/build-health', () => ({ loadBuildHealthReport: hoisted.loadBuildMock }))
vi.mock('@/lib/admin/dashboard', () => ({ loadDashboard: hoisted.loadDashboardMock }))
vi.mock('@/lib/admin/overview-pulse', () => ({
  buildOverviewPulse: hoisted.buildOverviewPulseMock,
}))

import { __clearAdminCache } from '@/lib/admin/memory-cache'

describe('Pass 1B resilience & in-process hardening', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    vi.clearAllMocks()
    __clearAdminCache()
    hoisted.requireAdminMock.mockResolvedValue({
      ok: true,
      user: { id: 'admin-1', email: 'ops@example.com', role: 'admin' },
      source: 'db-role',
    })
    hoisted.queryRawMock.mockResolvedValue([{ '?column?': 1 }])
    hoisted.mcpCountMock.mockResolvedValue(0)
    hoisted.agentConvAggregateMock.mockResolvedValue({ _max: { createdAt: new Date() } })
    hoisted.buildOverviewPulseMock.mockResolvedValue({ generatedAt: new Date().toISOString() })
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('/api/admin/alerts invokes loaders in-process with zero loopback fetch even when x-forwarded-host is forged', async () => {
    const fetchSpy = vi.fn()
    globalThis.fetch = fetchSpy as never

    const { GET } = await import('@/app/api/admin/alerts/route')
    const res = await GET(
      new NextRequest('https://agents.alchm.kitchen/api/admin/alerts?fresh=1', {
        headers: {
          'x-forwarded-host': 'evil.example',
          cookie: 'next-auth.session-token=secret-admin-cookie',
        },
      })
    )

    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(hoisted.loadEconomyMock).toHaveBeenCalledOnce()
    expect(hoisted.loadOnboardingMock).toHaveBeenCalledOnce()
    expect(hoisted.loadBuildMock).toHaveBeenCalledOnce()
    expect(hoisted.loadDashboardMock).toHaveBeenCalledOnce()

    const body = await res.json()
    expect(body.subsystems).toHaveLength(14)
    expect(body.subsystems.every((s: { ok: boolean }) => s.ok)).toBe(true)
  })

  it('/api/admin/alerts short-circuits DB-dependent subsystems when SELECT 1 fails', async () => {
    hoisted.queryRawMock.mockRejectedValue(
      Object.assign(new Error("Can't reach database server"), { code: 'P1001' })
    )

    const { GET } = await import('@/app/api/admin/alerts/route')
    const res = await GET(new NextRequest('https://agents.alchm.kitchen/api/admin/alerts?fresh=1'))

    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.database.ok).toBe(false)

    // DB-dependent loaders must NOT be called when primary DB is down
    expect(hoisted.loadEconomyMock).not.toHaveBeenCalled()
    expect(hoisted.loadOnboardingMock).not.toHaveBeenCalled()
    expect(hoisted.loadDashboardMock).not.toHaveBeenCalled()

    // Non-DB loaders still run
    expect(hoisted.loadBuildMock).toHaveBeenCalledOnce()
    expect(hoisted.loadRecipeLatencyMock).toHaveBeenCalledOnce()
  })

  it('/api/admin/stream handles abort during initial emitPulse and enforces per-admin stream cap (429)', async () => {
    const { GET } = await import('@/app/api/admin/stream/route')

    // 1. Abort while emitPulse is still pending
    let resolvePulse!: (v: unknown) => void
    hoisted.buildOverviewPulseMock.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          resolvePulse = resolve
        })
    )
    const ac0 = new AbortController()
    const pendingRes = await GET(
      new NextRequest('https://agents.alchm.kitchen/api/admin/stream', {
        signal: ac0.signal,
      })
    )
    expect(pendingRes.status).toBe(200)
    ac0.abort()
    resolvePulse({ generatedAt: new Date().toISOString() })
    await pendingRes.body?.cancel().catch(() => {})

    // 2. Open up to MAX_STREAMS_PER_ADMIN (5) concurrent streams, 6th returns 429
    const controllers: AbortController[] = []
    const responses: Response[] = []
    for (let i = 0; i < 5; i++) {
      const ac = new AbortController()
      controllers.push(ac)
      const res = await GET(
        new NextRequest('https://agents.alchm.kitchen/api/admin/stream', { signal: ac.signal })
      )
      expect(res.status).toBe(200)
      responses.push(res)
    }

    const capped = await GET(new NextRequest('https://agents.alchm.kitchen/api/admin/stream'))
    expect(capped.status).toBe(429)
    expect(capped.headers.get('cache-control')).toBe('no-store')

    // Clean up all 5 streams and verify the admin can open a new stream again
    for (let i = 0; i < controllers.length; i++) {
      controllers[i].abort()
      await responses[i].body?.cancel().catch(() => {})
    }

    const reopened = await GET(
      new NextRequest('https://agents.alchm.kitchen/api/admin/stream?once=1')
    )
    expect(reopened.status).toBe(200)
    expect(reopened.headers.get('cache-control')).toContain('no-store')
    await reopened.text()

    // 3. Rejecting buildOverviewPulse frees the admin stream slot cleanly
    hoisted.buildOverviewPulseMock.mockRejectedValueOnce(new Error('pulse crashed'))
    const errStream = await GET(
      new NextRequest('https://agents.alchm.kitchen/api/admin/stream?once=1')
    )
    expect(errStream.status).toBe(200)
    expect(errStream.headers.get('cache-control')).toContain('no-store')
    const errText = await errStream.text()
    expect(errText).toContain('event: stream-error')
  })

  it('/api/admin/mcp-status enforces auth, passes AbortSignal, and sets Cache-Control: no-store', async () => {
    const { GET } = await import('@/app/api/admin/mcp-status/route')

    hoisted.requireAdminMock.mockResolvedValueOnce({
      ok: false,
      status: 401,
      error: 'Authentication required',
    })
    const denied = await GET(new NextRequest('https://agents.alchm.kitchen/api/admin/mcp-status'))
    expect(denied.status).toBe(401)
    expect(denied.headers.get('cache-control')).toBe('no-store')

    const fetchSpy = vi.fn(
      async () => new Response(JSON.stringify({ status: 'ok' }), { status: 200 })
    )
    globalThis.fetch = fetchSpy as never

    const ok = await GET(new NextRequest('https://agents.alchm.kitchen/api/admin/mcp-status'))
    expect(ok.status).toBe(200)
    expect(ok.headers.get('cache-control')).toBe('no-store')
    expect(fetchSpy).toHaveBeenCalledOnce()
    const init = (fetchSpy.mock.calls[0] as unknown[])[1] as RequestInit
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })
})
