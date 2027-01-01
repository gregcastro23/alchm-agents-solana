import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  access: vi.fn(),
  user: vi.fn(),
  notification: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
  query: vi.fn(),
  findQuery: vi.fn(),
  feedback: vi.fn(),
  audit: vi.fn(),
  invalidate: vi.fn(),
  clear: vi.fn(),
  free: vi.fn(),
  getRouter: vi.fn(),
  execute: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ auth: mocks.auth }))
vi.mock('@/lib/security/privileged-api-auth', () => ({
  requireAdminOrService: mocks.access,
  requireUserOrService: mocks.access,
  toAdminAuditActor: () => ({ userId: 'owner' }),
}))
vi.mock('@/lib/db', () => ({
  prisma: {
    users: { findUnique: mocks.user },
    notifications: {
      create: mocks.notification,
      update: mocks.update,
      updateMany: mocks.updateMany,
    },
    rAGQuery: { create: mocks.query, findUnique: mocks.findQuery },
    rAGFeedback: { create: mocks.feedback },
  },
}))
vi.mock('@/lib/admin/audit', () => ({ recordAdminAction: mocks.audit }))
vi.mock('@/lib/rag/rag-cache', () => ({
  ragCache: {
    getStats: () => ({ cacheSize: 4 }),
    invalidateAgent: mocks.invalidate,
    clear: mocks.clear,
  },
}))
vi.mock('@/lib/langchain', () => ({ getAgentRouter: mocks.getRouter }))
vi.mock('@/lib/agents/weekly-feature-rotation', () => ({ isAgentFreeThisWeek: mocks.free }))
vi.mock('@/lib/services/economyService', () => ({
  EconomyService: { ZERO_BALANCES: {}, getBalances: async () => ({}) },
}))
vi.mock('@/lib/galileo-agent-logger', () => ({
  createConversationContext: () => ({ sessionId: 'context' }),
  logAgentConversation: async () => {},
}))

import { POST as notify, PATCH as patch } from '@/app/api/notifications/route'
import { POST as cache } from '@/app/api/rag/cache/route'
import { POST as analytics } from '@/app/api/rag/analytics/route'
import { POST as feedback } from '@/app/api/rag/feedback/route'
import { POST as langchain } from '@/app/api/langchain-agent/route'
import { POST as transits } from '@/app/api/natal-transits/route'
import { getExactSunDegreeForDate } from '@/lib/enhanced-astronomical-calculator'

const date = new Date('2026-12-21T12:00:00.000Z')
const log = {
  agentId: 'rumi',
  agentName: 'Rumi',
  query: 'hello',
  queryLength: 5,
  ragUsed: false,
  sourcesRetrieved: 0,
  retrievalTime: 0,
  generationTime: 0,
  totalTime: 1,
  success: false,
  relevanceScores: [],
  averageRelevance: 0,
  sessionId: 'session',
}
const rating = { queryId: 'query', agentId: 'rumi', sessionId: 'session' }
const chart = { natalChart: [{ planet: 'Sun', degree: 0 }] }
const req = (body: unknown, method = 'POST', malformed = false) =>
  new NextRequest('http://localhost/api/test', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: malformed ? '{' : JSON.stringify(body),
  })

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('SENDGRID_API_KEY', '')
  vi.stubEnv('INTERNAL_API_SECRET', 'test-only-secret')
  mocks.auth.mockResolvedValue({ user: { id: 'owner' } })
  mocks.access.mockResolvedValue({ ok: true, kind: 'user', user: { id: 'owner' } })
  mocks.user.mockResolvedValue({ name: 'Owner', email: 'owner@example.test' })
  mocks.notification.mockResolvedValue({ id: 'notice', read: false, createdAt: date })
  mocks.update.mockResolvedValue({ id: 'notice', read: false, updatedAt: date })
  mocks.updateMany.mockResolvedValue({ count: 3 })
  mocks.query.mockResolvedValue({ id: 'query', sources: [] })
  mocks.findQuery.mockResolvedValue({
    id: 'query',
    agentId: 'rumi',
    sessionId: 'session',
    userId: 'owner',
  })
  mocks.feedback.mockResolvedValue({ id: 'feedback' })
  mocks.audit.mockResolvedValue({ recorded: true })
  mocks.invalidate.mockResolvedValue(2)
  mocks.free.mockResolvedValue(true)
  mocks.getRouter.mockResolvedValue({ execute: mocks.execute })
  mocks.execute.mockResolvedValue({ output: 'hello' })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('notification boundaries', () => {
  it.each([
    null,
    [],
    { type: 'unsupported' },
    { type: 'welcome', metadata: [] },
    { type: 'evolution_milestone' },
    { type: 'evolution_milestone', metadata: { level: 1, agentName: 'Rumi', powerGained: {} } },
    { type: 'power_hour', metadata: { planet: 'Sun', startTime: 'now' } },
    { type: 'weekly_summary', metadata: { insights: '1' } },
  ])('rejects invalid request %j before storage', async body => {
    expect((await notify(req(body))).status).toBe(400)
    expect(mocks.user).not.toHaveBeenCalled()
    expect(mocks.notification).not.toHaveBeenCalled()
  })
  it('authenticates before parsing and returns 400 for malformed authenticated JSON', async () => {
    mocks.auth.mockResolvedValueOnce(null)
    expect((await notify(req(null, 'POST', true))).status).toBe(401)
    expect((await notify(req(null, 'POST', true))).status).toBe(400)
  })
  it('stores nested validated JSON and renders zero-valued milestone fields', async () => {
    const metadata = {
      level: 0,
      agentName: 'Rumi',
      powerGained: 0,
      extra: [null, { value: false }],
    }
    expect((await notify(req({ type: 'evolution_milestone', metadata }))).status).toBe(200)
    expect(mocks.notification).toHaveBeenCalledWith({
      data: expect.objectContaining({
        data: { channel: 'email', metadata },
        message: expect.stringContaining('Power Gained: 0'),
      }),
    })
  })
  it.each([
    null,
    {},
    { notificationId: {} },
    { markAllRead: 'false' },
    { notificationId: 'notice', read: 'false' },
  ])('rejects invalid updates %j', async body => {
    expect((await patch(req(body, 'PATCH'))).status).toBe(400)
    expect(mocks.update).not.toHaveBeenCalled()
    expect(mocks.updateMany).not.toHaveBeenCalled()
  })
  it('preserves false updates and the scoped mark-all action', async () => {
    expect((await patch(req({ notificationId: 'notice', read: false }, 'PATCH'))).status).toBe(200)
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: 'notice', userId: 'owner' },
      data: { read: false },
    })
    expect((await patch(req({ markAllRead: true }, 'PATCH'))).status).toBe(200)
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { userId: 'owner', read: false },
      data: { read: true },
    })
  })
})

describe('RAG cache, analytics and feedback boundaries', () => {
  it.each([
    null,
    {},
    { agentId: 1 },
    { agentId: '  ' },
    { clearAll: 'false' },
    { clearAll: true, agentId: 'rumi' },
  ])('rejects invalid cache actions %j', async body => {
    expect((await cache(req(body))).status).toBe(400)
    expect(mocks.audit).not.toHaveBeenCalled()
    expect(mocks.invalidate).not.toHaveBeenCalled()
    expect(mocks.clear).not.toHaveBeenCalled()
  })
  it.each([
    null,
    { agentId: 'rumi', deletedChunks: '0', remainingChunks: 1 },
    { agentId: 'other', deletedChunks: 0, remainingChunks: 1 },
    { agentId: 'rumi', deletedChunks: -1, remainingChunks: 1 },
  ])('reports partial invalidation for invalid backend response %j', async payload => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(payload)))
    const response = await cache(req({ agentId: 'rumi' }))
    expect(await response.json()).toMatchObject({
      success: false,
      inMemoryRemoved: 2,
      chromaDb: { error: expect.any(String) },
    })
    expect(mocks.invalidate).toHaveBeenCalledWith('rumi')
  })
  it('uses the actual backend response and accepts zero counts', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(Response.json({ agentId: 'rumi', deletedChunks: 0, remainingChunks: 0 }))
    )
    expect(await (await cache(req({ agentId: 'rumi', clearAll: false }))).json()).toMatchObject({
      success: true,
      inMemoryRemoved: 2,
      chromaDb: { deletedChunks: 0, remainingChunks: 0 },
    })
  })
  it.each([
    null,
    { agentId: 'rumi', query: 'hello', sessionId: 'session' },
    { ...log, ragUsed: 'false' },
    { ...log, retrievalTime: -1 },
    { ...log, sourcesRetrieved: 2.5 },
    { ...log, relevanceScores: [null] },
    { ...log, sources: [{ documentId: 'source' }] },
  ])('rejects malformed analytics %j before DB persistence', async body => {
    expect((await analytics(req(body))).status).toBe(400)
    expect(mocks.query).not.toHaveBeenCalled()
  })
  it('preserves false, zero, raw relevance scores, nested JSON and session ownership', async () => {
    expect(
      (
        await analytics(
          req({
            ...log,
            relevanceScores: [-0.2, 0],
            metadata: { nested: [null, false] },
            userId: 'forged',
          })
        )
      ).status
    ).toBe(200)
    expect(mocks.query).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'owner',
          ragUsed: false,
          success: false,
          retrievalTime: 0,
          generationTime: 0,
          relevanceScores: [-0.2, 0],
          metadata: { nested: [null, false] },
        }),
      })
    )
  })
  it.each([
    null,
    { ...rating, thumbsUp: 'false' },
    { ...rating, starRating: 2.5 },
    { ...rating, starRating: 0 },
    { ...rating, sourcesHelpful: 1 },
    { ...rating, comment: 'a'.repeat(501) },
  ])('rejects malformed feedback %j before ownership lookup', async body => {
    expect((await feedback(req(body))).status).toBe(400)
    expect(mocks.findQuery).not.toHaveBeenCalled()
    expect(mocks.feedback).not.toHaveBeenCalled()
  })
  it('accepts explicit null and false feedback with persisted ownership', async () => {
    expect(
      (
        await feedback(
          req({
            ...rating,
            thumbsUp: false,
            starRating: null,
            comment: null,
            sourcesHelpful: false,
            userId: 'forged',
          })
        )
      ).status
    ).toBe(200)
    expect(mocks.feedback).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'owner',
        thumbsUp: false,
        starRating: null,
        comment: null,
        sourcesHelpful: false,
      }),
    })
  })
})

describe('LangChain and natal-transit boundaries', () => {
  it.each([
    null,
    { query: 4 },
    { query: '  ' },
    { query: 'hello', model: 'other' },
    { query: 'hello', temperature: '0' },
    { query: 'hello', history: [null] },
    { query: 'hello', history: [{ content: [] }] },
  ])('rejects invalid agent requests before economy and provider work: %j', async body => {
    expect((await langchain(req(body))).status).toBe(400)
    expect(mocks.free).not.toHaveBeenCalled()
    expect(mocks.getRouter).not.toHaveBeenCalled()
  })
  it('preserves valid zero temperature and conversational history', async () => {
    const history = [{ role: 'user', content: 'earlier' }]
    expect(
      (
        await langchain(
          req({ query: ' hello ', agentId: 'rumi', model: 'openai', temperature: 0, history })
        )
      ).status
    ).toBe(200)
    expect(mocks.getRouter).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'openai', temperature: 0, userId: 'owner' })
    )
    expect(mocks.execute).toHaveBeenCalledWith(' hello ', { history })
  })
  it.each([
    null,
    { natalChart: [] },
    { natalChart: [{ planet: 'Sun', degree: 360 }] },
    { natalChart: [{ planet: 1, degree: 0 }] },
    { ...chart, year: '2026' },
    { ...chart, location: { latitude: 100, longitude: 0 } },
    { ...chart, dateRange: { start: '2026-02-30', end: '2026-03-03' } },
    { ...chart, dateRange: { start: '2026-12-22', end: '2026-12-21' } },
    { ...chart, dateRange: { start: '2026-01-01', end: '2028-01-01' } },
  ])('rejects invalid transit payload %j', async body => {
    expect((await transits(req(body))).status).toBe(400)
  })
  it('calculates an actual two-day range from wire dates without aliasing transit dates', async () => {
    const degree = getExactSunDegreeForDate(date)
    const body = {
      natalChart: [{ planet: 'Sun', degree }],
      dateRange: {
        start: date.toISOString(),
        end: '2026-12-22T12:00:00.000Z',
      },
      location: { latitude: 0, longitude: 0 },
      includeRecommendations: true,
    }
    const response = await transits(req(body))
    expect(response.status).toBe(200)
    const result = await response.json()
    expect(result.metadata).toMatchObject({
      yearAnalyzed: 2026,
      transitsFound: 2,
      ephemerisSource: 'vsop87-approximation',
    })
    expect(
      result.data.significantTransits
        .map((entry: { transitDate: string }) => entry.transitDate)
        .sort()
    ).toEqual([date.toISOString(), '2026-12-22T12:00:00.000Z'])
    expect(result.data.recommendations).toBeDefined()
  })
})
