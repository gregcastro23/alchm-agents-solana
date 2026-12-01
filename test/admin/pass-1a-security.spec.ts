// @vitest-environment node
import fs from 'node:fs'
import path from 'node:path'
import { NextRequest } from 'next/server'
import { getServerSession } from 'next-auth'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '@/lib/db'

const hoisted = vi.hoisted(() => {
  process.env.INTERNAL_API_SECRET = 'test-internal-secret'
  process.env.AUTH_ADMIN_EMAIL = 'ops@example.com'
  return {
    recentFailedLogsMock: vi.fn(),
    clearFailedLogsMock: vi.fn(),
    getFailureStatsMock: vi.fn(() => ({ count: 1, maxSize: 50 })),
    logToGalileoStreamMock: vi.fn(async () => true),
    isGalileoConfiguredMock: vi.fn(() => true),
    initBgServicesMock: vi.fn(() => ({ scheduler: { isActive: () => true, intervalMinutes: 60 } })),
    getSchedulerStatusMock: vi.fn(() => ({ active: false })),
    getJobHistoryMock: vi.fn(async () => []),
    getJobStatisticsMock: vi.fn(async () => ({ total: 0 })),
    getActiveJobsMock: vi.fn(async () => []),
  }
})

vi.mock('server-only', () => ({}))
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('next/headers', () => ({ cookies: () => ({ getAll: () => [] }) }))

vi.mock('@/lib/db', () => ({
  prisma: {
    users: {
      findFirst: vi.fn(),
      findMany: vi.fn(async () => []),
      count: vi.fn(async () => 0),
      groupBy: vi.fn(async () => []),
    },
    admin_audit_log: {
      create: vi.fn(),
      findMany: vi.fn(async () => []),
    },
    feedback: {
      count: vi.fn(async () => 0),
      aggregate: vi.fn(async () => ({ _avg: { rating: 0 } })),
      groupBy: vi.fn(async () => []),
      findMany: vi.fn(async () => []),
    },
    consciousnessInteraction: {
      count: vi.fn(async () => 0),
      groupBy: vi.fn(async () => []),
    },
    consciousness_interactions: {
      findMany: vi.fn(async () => []),
      count: vi.fn(async () => 0),
      groupBy: vi.fn(async () => []),
    },
    monica_interactions: {
      findMany: vi.fn(async () => []),
    },
    userSubscription: {
      groupBy: vi.fn(async () => []),
    },
    agent_evolution_states: {
      findMany: vi.fn(async () => []),
      count: vi.fn(async () => 0),
      groupBy: vi.fn(async () => []),
    },
    rAGQuery: {
      findMany: vi.fn(async () => []),
      count: vi.fn(async () => 0),
      aggregate: vi.fn(async () => ({
        _count: { id: 0 },
        _avg: { retrievalTime: 0, generationTime: 0, totalTime: 0, avgRelevance: 0 },
        _sum: { sourcesRetrieved: 0 },
      })),
    },
    rAGFeedback: {
      findMany: vi.fn(async () => []),
      count: vi.fn(async () => 0),
      aggregate: vi.fn(async () => ({
        _count: { id: 0, starRating: 0, thumbsUp: 0 },
        _avg: { starRating: 0 },
      })),
    },
    notifications: {
      findMany: vi.fn(async () => []),
      createMany: vi.fn(async () => ({ count: 0 })),
    },
  },
}))

vi.mock('@/lib/galileo-agent-logger', () => ({
  getAgentLoggingConfig: vi.fn(() => ({
    hasApiKey: true,
    project: 'AlchmPlanetaryAgents',
    logStream: 'test',
    agentLoggerInitialized: true,
  })),
  isAgentLoggingConfigured: vi.fn(() => true),
  testAgentLogging: vi.fn(async () => ({ success: true, message: 'ok' })),
  logAgentConversation: vi.fn(async () => true),
  createConversationContext: vi.fn(() => ({
    sessionId: 's-1',
    sessionName: 'test',
    startTime: Date.now(),
    conversationCount: 0,
  })),
  getRecentFailedLogs: hoisted.recentFailedLogsMock,
  clearFailedLogs: hoisted.clearFailedLogsMock,
  getFailureStats: hoisted.getFailureStatsMock,
}))

vi.mock('@/lib/galileo-logger', () => ({
  getGalileoConfig: vi.fn(() => ({
    hasApiKey: true,
    project: 'AlchmPlanetaryAgents',
    quantitiesStream: 'quantities',
    loggerInitialized: true,
  })),
  isQuantitiesTrackingConfigured: vi.fn(() => true),
  logQuantitiesToGalileo: vi.fn(async () => true),
}))

vi.mock('@/lib/galileo-client', () => ({
  logToGalileoStream: hoisted.logToGalileoStreamMock,
  isGalileoConfigured: hoisted.isGalileoConfiguredMock,
}))

vi.mock('@/lib/startup/transit-scheduler-init', () => ({
  initializeBackgroundServices: hoisted.initBgServicesMock,
  getSchedulerStatus: hoisted.getSchedulerStatusMock,
}))

vi.mock('@/lib/rag/rag-cache', () => ({
  ragCache: {
    getStats: vi.fn(() => ({ cacheSize: 0, totalHits: 0 })),
    clear: vi.fn(),
    invalidateAgent: vi.fn(),
  },
}))

vi.mock('@/lib/services/job-management-service', () => ({
  getJobHistory: hoisted.getJobHistoryMock,
  getJobStatistics: hoisted.getJobStatisticsMock,
  getActiveJobs: hoisted.getActiveJobsMock,
  cancelJob: vi.fn(async () => true),
}))

const getServerSessionMock = vi.mocked(getServerSession)
const db = vi.mocked(prisma, { deep: true })

function req(pathAndQuery: string, init?: RequestInit) {
  return new NextRequest(`https://agents.alchm.kitchen${pathAndQuery}`, init as never)
}

function asAdminSession() {
  getServerSessionMock.mockResolvedValue({
    user: { id: 'admin-1', email: 'ops@example.com', role: 'admin' },
    expires: new Date(Date.now() + 60_000).toISOString(),
  } as never)
}

describe('Pass 1A security hardening', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('INTERNAL_API_SECRET', 'test-internal-secret')
    vi.stubEnv('AUTH_ADMIN_EMAIL', 'ops@example.com')
    getServerSessionMock.mockResolvedValue(null)
    db.users.findFirst.mockResolvedValue({
      id: 'admin-1',
      email: 'ops@example.com',
      name: 'Ops',
      role: 'admin',
    } as never)
    db.admin_audit_log.create.mockResolvedValue({ id: 'audit-1' } as never)
    hoisted.recentFailedLogsMock.mockReturnValue([])
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
    vi.unstubAllEnvs()
  })

  it('vercel.json defaults /api/(.*) Cache-Control to no-store', () => {
    const vercelPath = path.resolve(__dirname, '../../vercel.json')
    const vercel = JSON.parse(fs.readFileSync(vercelPath, 'utf8')) as {
      headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>
    }
    const apiRule = vercel.headers.find(rule => rule.source === '/api/(.*)')
    expect(apiRule).toBeDefined()
    expect(apiRule?.headers).toContainEqual({ key: 'Cache-Control', value: 'no-store' })
  })

  const unauthenticatedCalls: Array<[string, () => Promise<Response>]> = [
    [
      'GET /api/galileo-config',
      async () => (await import('@/app/api/galileo-config/route')).GET(req('/api/galileo-config')),
    ],
    [
      'POST /api/galileo-config',
      async () =>
        (await import('@/app/api/galileo-config/route')).POST(
          req('/api/galileo-config', { method: 'POST', body: '{}' })
        ),
    ],
    [
      'DELETE /api/galileo-config',
      async () =>
        (await import('@/app/api/galileo-config/route')).DELETE(
          req('/api/galileo-config', { method: 'DELETE' })
        ),
    ],
    [
      'GET /api/performance',
      async () => (await import('@/app/api/performance/route')).GET(req('/api/performance')),
    ],
    [
      'POST /api/performance',
      async () =>
        (await import('@/app/api/performance/route')).POST(
          req('/api/performance', { method: 'POST', body: '{}' })
        ),
    ],
    [
      'DELETE /api/performance',
      async () =>
        (await import('@/app/api/performance/route')).DELETE(
          req('/api/performance', { method: 'DELETE' })
        ),
    ],
    [
      'GET /api/feedback',
      async () => (await import('@/app/api/feedback/route')).GET(req('/api/feedback')),
    ],
    [
      'GET /api/metrics',
      async () => (await import('@/app/api/metrics/route')).GET(req('/api/metrics')),
    ],
    [
      'POST /api/metrics',
      async () =>
        (await import('@/app/api/metrics/route')).POST(
          req('/api/metrics', { method: 'POST', body: '{"action":"dashboard"}' })
        ),
    ],
    [
      'GET /api/system-init',
      async () => (await import('@/app/api/system-init/route')).GET(req('/api/system-init')),
    ],
    [
      'POST /api/system-init',
      async () =>
        (await import('@/app/api/system-init/route')).POST(
          req('/api/system-init', { method: 'POST' })
        ),
    ],
    [
      'POST /api/galileo-log',
      async () =>
        (await import('@/app/api/galileo-log/route')).POST(
          req('/api/galileo-log', { method: 'POST', body: '{"message":"hi"}' })
        ),
    ],
    [
      'GET /api/vector-store/health',
      async () =>
        (await import('@/app/api/vector-store/health/route')).GET(req('/api/vector-store/health')),
    ],
    [
      'GET /api/ai-gateway/health',
      async () =>
        (await import('@/app/api/ai-gateway/health/route')).GET(req('/api/ai-gateway/health')),
    ],
  ]

  it.each(unauthenticatedCalls)(
    'rejects anonymous caller on %s with 401 and Cache-Control: no-store',
    async (_label, call) => {
      const res = await call()
      expect(res.status).toBe(401)
      expect(res.headers.get('cache-control')).toBe('no-store')
    }
  )

  it('rejects GET /api/galileo-config?action=clearFailures with 405 and redacts chat fields in recentFailures', async () => {
    asAdminSession()
    hoisted.recentFailedLogsMock.mockReturnValue([
      {
        timestamp: new Date('2026-11-30T00:00:00Z'),
        error: 'upstream 500',
        sessionId: 'secret-session-123',
        payload: {
          project_name: 'AlchmPlanetaryAgents',
          workflows: [
            {
              name: 'agent-conversation-1',
              input: JSON.stringify({
                session_id: 'secret-session-123',
                user_message: 'private user message',
                agent_type: 'planetary',
              }),
              output: JSON.stringify({
                agent_response: 'private agent response',
                session_id: 'secret-session-123',
              }),
              metadata: {
                session_id: 'secret-session-123',
                agent_type: 'planetary',
              },
            },
          ],
        },
      },
    ])

    const { GET } = await import('@/app/api/galileo-config/route')

    const clearRes = await GET(req('/api/galileo-config?action=clearFailures'))
    expect(clearRes.status).toBe(405)
    expect(clearRes.headers.get('cache-control')).toBe('no-store')
    expect(hoisted.clearFailedLogsMock).not.toHaveBeenCalled()

    const failRes = await GET(req('/api/galileo-config?action=recentFailures'))
    expect(failRes.status).toBe(200)
    expect(failRes.headers.get('cache-control')).toBe('no-store')
    const bodyText = await failRes.text()
    expect(bodyText).not.toContain('private user message')
    expect(bodyText).not.toContain('private agent response')
    expect(bodyText).not.toContain('secret-session-123')
    expect(bodyText).toContain('[redacted]')
  })

  it('rejects GET /api/performance?action=clear with 405', async () => {
    asAdminSession()
    const { GET } = await import('@/app/api/performance/route')
    const res = await GET(req('/api/performance?action=clear'))
    expect(res.status).toBe(405)
    expect(res.headers.get('cache-control')).toBe('no-store')
  })

  describe('POST /api/admin/pentacles-agents', () => {
    it('rejects missing or cross-origin Origin header with 403', async () => {
      asAdminSession()
      const { POST } = await import('@/app/api/admin/pentacles-agents/route')

      const missingOrigin = await POST(
        req('/api/admin/pentacles-agents', {
          method: 'POST',
          body: JSON.stringify({ action: 'control', paused: true }),
        })
      )
      expect(missingOrigin.status).toBe(403)
      expect(missingOrigin.headers.get('cache-control')).toBe('no-store')

      const crossOrigin = await POST(
        req('/api/admin/pentacles-agents', {
          method: 'POST',
          headers: { origin: 'https://evil.example' },
          body: JSON.stringify({ action: 'control', paused: true }),
        })
      )
      expect(crossOrigin.status).toBe(403)
    })

    it('rejects invalid action and extra strict fields with 400', async () => {
      asAdminSession()
      const { POST } = await import('@/app/api/admin/pentacles-agents/route')

      const badAction = await POST(
        req('/api/admin/pentacles-agents', {
          method: 'POST',
          headers: { origin: 'https://agents.alchm.kitchen' },
          body: JSON.stringify({ action: 'word' }),
        })
      )
      expect(badAction.status).toBe(400)

      const extraField = await POST(
        req('/api/admin/pentacles-agents', {
          method: 'POST',
          headers: { origin: 'https://agents.alchm.kitchen' },
          body: JSON.stringify({ action: 'control', paused: true, unexpected: 'x' }),
        })
      )
      expect(extraField.status).toBe(400)
    })

    it('rejects degradedAuth session on mutations with 503', async () => {
      asAdminSession()
      db.users.findFirst.mockRejectedValue(
        Object.assign(new Error("Can't reach database server"), { code: 'P1001' })
      )
      const fetchSpy = vi.fn()
      globalThis.fetch = fetchSpy as never

      const { POST } = await import('@/app/api/admin/pentacles-agents/route')
      const res = await POST(
        req('/api/admin/pentacles-agents', {
          method: 'POST',
          headers: { origin: 'https://agents.alchm.kitchen' },
          body: JSON.stringify({ action: 'control', paused: true }),
        })
      )
      expect(res.status).toBe(503)
      expect(fetchSpy).not.toHaveBeenCalled()
    })

    it('fails closed with 503 when audit log write fails and does not call upstream fetch', async () => {
      asAdminSession()
      db.admin_audit_log.create.mockRejectedValue(new Error('audit table offline'))
      const fetchSpy = vi.fn()
      globalThis.fetch = fetchSpy as never

      const { POST } = await import('@/app/api/admin/pentacles-agents/route')
      const res = await POST(
        req('/api/admin/pentacles-agents', {
          method: 'POST',
          headers: { origin: 'https://agents.alchm.kitchen' },
          body: JSON.stringify({ action: 'control', paused: true }),
        })
      )
      expect(res.status).toBe(503)
      expect(res.headers.get('cache-control')).toBe('no-store')
      expect(fetchSpy).not.toHaveBeenCalled()
    })

    it('succeeds with 200 and no-store when admin, origin, payload, and audit succeed', async () => {
      asAdminSession()
      const fetchSpy = vi.fn(
        async () =>
          new Response(JSON.stringify({ success: true, scheduler: { paused: true } }), {
            status: 200,
          })
      )
      globalThis.fetch = fetchSpy as never

      const { POST } = await import('@/app/api/admin/pentacles-agents/route')
      const res = await POST(
        req('/api/admin/pentacles-agents', {
          method: 'POST',
          headers: { origin: 'https://agents.alchm.kitchen' },
          body: JSON.stringify({ action: 'control', paused: true }),
        })
      )
      expect(res.status).toBe(200)
      expect(res.headers.get('cache-control')).toBe('no-store')
      expect(db.admin_audit_log.create).toHaveBeenCalledOnce()
      expect(fetchSpy).toHaveBeenCalledOnce()
    })
  })

  it('rejects agentId starting with "-" on GET and POST /api/admin/rectify', async () => {
    asAdminSession()
    const { GET, POST } = await import('@/app/api/admin/rectify/route')

    const getRes = await GET(req('/api/admin/rectify?agentId=--help'))
    expect(getRes.status).toBe(400)
    expect(getRes.headers.get('cache-control')).toBe('no-store')

    const postRes = await POST(
      req('/api/admin/rectify', {
        method: 'POST',
        headers: { origin: 'https://agents.alchm.kitchen' },
        body: JSON.stringify({ action: 'score', agentId: '--evidence-json=[]' }),
      })
    )
    expect(postRes.status).toBe(400)
    expect(postRes.headers.get('cache-control')).toBe('no-store')
  })

  it('clamps and sanitizes windowMinutes on /api/admin/mcp-summary and /api/admin/alchm-mcp-errors', async () => {
    asAdminSession()
    const fetchUrls: string[] = []
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      fetchUrls.push(String(input))
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }) as never

    const { GET: getSummary } = await import('@/app/api/admin/mcp-summary/route')
    const { GET: getErrors } = await import('@/app/api/admin/alchm-mcp-errors/route')

    const summaryInjected = await getSummary(
      req('/api/admin/mcp-summary?windowMinutes=60%26foo%3Dbar')
    )
    expect(summaryInjected.status).toBe(200)
    expect(summaryInjected.headers.get('cache-control')).toBe('no-store')

    const errorsClamped = await getErrors(req('/api/admin/alchm-mcp-errors?windowMinutes=999999'))
    expect(errorsClamped.status).toBe(200)
    expect(errorsClamped.headers.get('cache-control')).toBe('no-store')

    expect(fetchUrls[0]).toMatch(/\?windowMinutes=60$/)
    expect(fetchUrls[1]).toMatch(/\?windowMinutes=10080$/)
  })

  it('sets Cache-Control: no-store on authenticated GET responses for operational/user routes', async () => {
    asAdminSession()

    const ragAnalytics = await (
      await import('@/app/api/rag/analytics/route')
    ).GET(req('/api/rag/analytics'))
    expect(ragAnalytics.status).toBe(200)
    expect(ragAnalytics.headers.get('cache-control')).toBe('no-store')

    const ragCache = await (await import('@/app/api/rag/cache/route')).GET(req('/api/rag/cache'))
    expect(ragCache.status).toBe(200)
    expect(ragCache.headers.get('cache-control')).toBe('no-store')

    const ragFeedback = await (
      await import('@/app/api/rag/feedback/route')
    ).GET(req('/api/rag/feedback'))
    expect(ragFeedback.status).toBe(200)
    expect(ragFeedback.headers.get('cache-control')).toBe('no-store')

    const transitJobs = await (
      await import('@/app/api/transit-monitoring-jobs/route')
    ).GET(req('/api/transit-monitoring-jobs'))
    expect(transitJobs.status).toBe(200)
    expect(transitJobs.headers.get('cache-control')).toBe('no-store')

    const notifications = await (
      await import('@/app/api/notifications/route')
    ).GET(req('/api/notifications'))
    expect(notifications.status).toBe(200)
    expect(notifications.headers.get('cache-control')).toBe('no-store')
  })

  it('hardens /api/admin/pentacles-agents for missing secret, 204 upstream, and 500 upstream sanitization', async () => {
    asAdminSession()
    const { POST } = await import('@/app/api/admin/pentacles-agents/route')

    // Missing INTERNAL_API_SECRET fails closed before writing an audit entry
    vi.stubEnv('INTERNAL_API_SECRET', '')
    const unconfigured = await POST(
      req('/api/admin/pentacles-agents', {
        method: 'POST',
        headers: { origin: 'https://agents.alchm.kitchen' },
        body: JSON.stringify({ action: 'control', paused: true }),
      })
    )
    expect(unconfigured.status).toBe(503)
    expect(unconfigured.headers.get('cache-control')).toBe('no-store')
    expect(db.admin_audit_log.create).not.toHaveBeenCalled()

    vi.stubEnv('INTERNAL_API_SECRET', 'test-internal-secret')

    // Upstream 204 No Content returns 204 cleanly without throwing
    globalThis.fetch = vi.fn(async () => new Response(null, { status: 204 })) as never
    const noContent = await POST(
      req('/api/admin/pentacles-agents', {
        method: 'POST',
        headers: { origin: 'https://agents.alchm.kitchen' },
        body: JSON.stringify({ action: 'control', paused: true }),
      })
    )
    expect(noContent.status).toBe(204)
    expect(noContent.headers.get('cache-control')).toBe('no-store')

    // Upstream 500 is sanitized to 502 without leaking upstream internals
    globalThis.fetch = vi.fn(
      async () => new Response('Traceback: internal DB password leak', { status: 500 })
    ) as never
    const upstreamErr = await POST(
      req('/api/admin/pentacles-agents', {
        method: 'POST',
        headers: { origin: 'https://agents.alchm.kitchen' },
        body: JSON.stringify({ action: 'control', paused: false }),
      })
    )
    expect(upstreamErr.status).toBe(502)
    expect(upstreamErr.headers.get('cache-control')).toBe('no-store')
    expect(await upstreamErr.json()).toEqual({
      success: false,
      error: 'Upstream Pentacles controller error',
    })
  })

  it('redacts case-insensitive secrets and circular objects in /api/galileo-config?action=recentFailures', async () => {
    asAdminSession()
    const circular: Record<string, unknown> = {
      apiKey: 'sk-secret',
      Authorization: 'Bearer topsecret',
      email: 'private@example.com',
    }
    circular.self = circular

    hoisted.recentFailedLogsMock.mockReturnValue([
      {
        timestamp: new Date('2026-12-01T00:00:00Z'),
        error: 'upstream error',
        sessionId: 'secret-session',
        payload: circular,
      },
    ])

    const { GET } = await import('@/app/api/galileo-config/route')
    const res = await GET(req('/api/galileo-config?action=recentFailures'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.failures[0].payload).toEqual({
      apiKey: '[redacted]',
      Authorization: '[redacted]',
      email: '[redacted]',
      self: '[circular]',
    })
  })

  it('runs /api/performance benchmark in isolation without polluting performanceCache', async () => {
    asAdminSession()
    const { performanceCache } = await import('@/lib/performance-cache')
    performanceCache.clear()
    performanceCache.set('existing-key', { ok: true })

    const { POST } = await import('@/app/api/performance/route')
    const res = await POST(
      req('/api/performance', {
        method: 'POST',
        headers: { origin: 'https://agents.alchm.kitchen' },
        body: JSON.stringify({ action: 'benchmark' }),
      })
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(performanceCache.getStats().keys).toEqual(['existing-key'])
    performanceCache.clear()
  })

  it('hardens /api/admin/system-stats GET clamping and POST send_system_notification DB persistence', async () => {
    asAdminSession()
    const fetchSpy = vi.fn()
    globalThis.fetch = fetchSpy as never

    const { GET, POST } = await import('@/app/api/admin/system-stats/route')
    const statsRes = await GET(req('/api/admin/system-stats?timeRange=abc'))
    expect(statsRes.status).toBe(200)
    expect(statsRes.headers.get('cache-control')).toBe('no-store')
    const statsJson = await statsRes.json()
    expect(statsJson.systemStats.overview.timeRange).toBe('24 hours')
    expect(statsJson.systemStats.users.growthRate).toBe('0%')

    db.users.findMany.mockResolvedValueOnce([{ id: 'u-1' }, { id: 'u-2' }] as never)
    const postRes = await POST(
      req('/api/admin/system-stats', {
        method: 'POST',
        headers: { origin: 'https://agents.alchm.kitchen' },
        body: JSON.stringify({
          action: 'send_system_notification',
          data: { message: 'Scheduled maintenance tonight', type: 'system_announcement' },
        }),
      })
    )
    expect(postRes.status).toBe(200)
    expect(postRes.headers.get('cache-control')).toBe('no-store')
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(db.notifications.createMany).toHaveBeenCalledOnce()
    const postJson = await postRes.json()
    expect(postJson.deliveredCount).toBe(2)
  })
})
