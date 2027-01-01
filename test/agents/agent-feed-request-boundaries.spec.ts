import { createHmac } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __resetRateLimitStore } from '@/lib/security/rate-limit'
import { performanceCache } from '@/lib/performance-cache'

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  admin: vi.fn(),
  createAgent: vi.fn(),
  setSubname: vi.fn(),
  findAgent: vi.fn(),
  findRosterAgent: vi.fn(),
  awardEvs: vi.fn(),
  awardXp: vi.fn(),
  buildChart: vi.fn(),
  sky: vi.fn(),
  profection: vi.fn(),
  transits: vi.fn(),
  tier: vi.fn(),
  claim: vi.fn(),
  currentPositions: vi.fn(),
  alchemizeInput: vi.fn(),
  upsert: vi.fn(),
  findFeed: vi.fn(),
  updateFeed: vi.fn(),
  publish: vi.fn(),
}))

vi.mock('@/lib/auth', () => ({ auth: mocks.auth, resolveAuth: vi.fn() }))
vi.mock('@/lib/admin-auth', () => ({
  requireAdmin: mocks.admin,
  adminErrorResponse: (result: { error: string; status: number }) =>
    NextResponse.json({ error: result.error }, { status: result.status }),
}))
vi.mock('@/lib/backend', () => ({ backend: { agents: { create: mocks.createAgent } } }))
vi.mock('@/lib/namestone', () => ({
  setSubname: mocks.setSubname,
  NameStoneError: class extends Error {},
}))
vi.mock('@/lib/db', () => ({
  prisma: {
    historical_agents: { findUnique: mocks.findRosterAgent },
    agent_action_events: {
      upsert: mocks.upsert,
      findUnique: mocks.findFeed,
      update: mocks.updateFeed,
    },
  },
}))
vi.mock('@/lib/historical-agents-db', () => ({
  HistoricalAgentsService: {
    getAgent: mocks.findAgent,
    awardEvs: mocks.awardEvs,
    awardXp: mocks.awardXp,
  },
}))
vi.mock('@/lib/demo-agents-data', () => ({ DEMO_AGENTS: [] }))
vi.mock('@/lib/agents/historical', () => ({ HISTORICAL_AGENTS: [] }))
vi.mock('@/lib/services/natal-chart-storage', () => ({
  getPrimaryNatalChart: vi.fn(),
  getUserNatalCharts: vi.fn(),
}))
vi.mock('@/lib/context-card/from-natal-chart', () => ({
  buildContextCardDataFromChart: mocks.buildChart,
}))
vi.mock('@/lib/context-card/live-sky', () => ({ getLiveSky: mocks.sky }))
vi.mock('@/lib/context-card/chart-analysis', () => ({ computeAnnualProfection: mocks.profection }))
vi.mock('@/lib/context-card/transit-engine', () => ({
  computeTransits: mocks.transits,
  DEMO_SKY: { meta: { isoTimestamp: '2027-01-01T00:00:00Z' } },
}))
vi.mock('@/lib/premium/entitlements', () => ({ getPaTier: mocks.tier }))
vi.mock('@/lib/services/economyService', () => ({
  EconomyService: { claimPlanetaryYield: mocks.claim },
}))
vi.mock('@/lib/calculate-transits', () => ({
  getCurrentPlanetaryPositions: mocks.currentPositions,
}))
vi.mock('@/lib/alchemizer', async original => {
  const actual = await original<typeof import('@/lib/alchemizer')>()
  return {
    ...actual,
    alchemize: (...args: Parameters<typeof actual.alchemize>) => {
      mocks.alchemizeInput(...args)
      return actual.alchemize(...args)
    },
  }
})
vi.mock('@/lib/agents/feed-stream-bus', () => ({
  feedStreamBus: { publish: mocks.publish },
}))

import { POST as registerSubname } from '@/app/api/agents/register-subname/route'
import { POST as createAgent } from '@/app/api/agents/route'
import { POST as train } from '@/app/api/agents/train/route'
import { POST as contextCard } from '@/app/api/context-card/generate/route'
import { POST as signUnlock } from '@/app/api/deep-link/sign/route'
import { POST as claimYield } from '@/app/api/economy/claim-yield/route'
import { POST as elemental } from '@/app/api/elemental-info/route'
import { POST as feed } from '@/app/api/feed/route'

const secret = 'test-boundary-secret'
const service = { 'x-internal-secret': secret }
const bearer = { authorization: `Bearer ${secret}` }
const date = '2027-01-01T01:02:03.000Z'
const address = '0x0000000000000000000000000000000000000001'
const agent = { agentId: 'socrates', name: 'Socrates' }
const training = { traineeAgentId: 'socrates', mentorAgentId: 'tesla' }
const custom = {
  chartName: 'Test',
  birthDate: '0069-02-28',
  birthTime: '12:00 AM',
  birthLocation: { name: 'Equator', lat: 0, lon: 0 },
}
const yieldRequest = { historicalAgentId: 'socrates', planetaryAgentId: 'planetary-mars-gemini-22' }
const feedPayload = {
  agentEmail: 'socrates@agentic.alchm.kitchen',
  eventType: 'insight',
  metadataPayload: { timestamp: date, insightTitle: 'Guide', insightContent: 'Reflect on wisdom.' },
}
const birthInfo = { date: '0069-02-28', time: '12:15 AM', location: { latitude: 0, longitude: 0 } }
const signs = { sunSign: 'Leo', moonSign: 'Cancer', mercurySign: 'Virgo' }
const stored = new Map<string, Record<string, unknown>>()

const req = (body: unknown, headers: Record<string, string> = {}, malformed = false) =>
  new NextRequest('http://localhost/api/boundary-test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: malformed ? '{' : JSON.stringify(body),
  })

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('INTERNAL_API_SECRET', secret)
  vi.stubEnv('CRON_SECRET', 'test-cron')
  vi.stubEnv('ALCHM_KITCHEN_SYNC_SECRET', '')
  vi.stubEnv('DEEP_LINK_SHARED_SECRET', 'test-signing-secret')
  vi.stubEnv('NAMESTONE_DOMAIN', 'alchmagents.eth')
  vi.stubEnv('USE_RAG_GENERATION', 'false')
  __resetRateLimitStore()
  performanceCache.clear()
  stored.clear()

  mocks.auth.mockResolvedValue(null)
  mocks.admin.mockResolvedValue({ ok: false, status: 401, error: 'Authentication required' })
  mocks.createAgent.mockResolvedValue(agent)
  mocks.setSubname.mockResolvedValue(undefined)
  mocks.findAgent.mockImplementation(async id => ({ agentId: id }))
  mocks.findRosterAgent.mockResolvedValue(null)
  mocks.awardEvs.mockResolvedValue({ stat: 'wisdom', gain: 4, evTotal: 8 })
  mocks.awardXp.mockResolvedValue({ level: 2, xp: 11, awarded: 5, leveledUp: false })
  mocks.buildChart.mockResolvedValue({ points: [], houses: [], birth: {} })
  mocks.sky.mockResolvedValue({ meta: { isoTimestamp: date } })
  mocks.profection.mockReturnValue({})
  mocks.transits.mockReturnValue({})
  mocks.tier.mockResolvedValue('free')
  mocks.claim.mockResolvedValue({ success: true, amount: 5 })
  mocks.currentPositions.mockReturnValue(
    Object.fromEntries(
      [
        'Sun',
        'Moon',
        'Mercury',
        'Venus',
        'Mars',
        'Jupiter',
        'Saturn',
        'Uranus',
        'Neptune',
        'Pluto',
      ].map(planet => [planet, { sign: 'Aries' }])
    )
  )
  mocks.findFeed.mockImplementation(async ({ where }) => stored.get(where.idempotencyKey) ?? null)
  mocks.updateFeed.mockImplementation(async ({ where, data }) => {
    const existing = stored.get(where.idempotencyKey)
    if (
      !existing ||
      existing.agentEmail !== where.agentEmail ||
      existing.eventType !== where.eventType
    ) {
      throw new Error('No matching event')
    }
    const row = { ...existing, ...data }
    stored.set(where.idempotencyKey, row)
    return row
  })
  mocks.upsert.mockImplementation(async ({ where, create, update }) => {
    const existing = stored.get(where.idempotencyKey)
    if (
      existing &&
      (existing.agentEmail !== where.agentEmail || existing.eventType !== where.eventType)
    ) {
      throw new Prisma.PrismaClientKnownRequestError('Unique key', {
        code: 'P2002',
        clientVersion: 'test',
      })
    }
    const result = existing ? { ...existing, ...update } : { ...create, id: 'feed-event' }
    stored.set(where.idempotencyKey, result)
    return result
  })
})
afterEach(() => vi.unstubAllEnvs())

describe('privileged registration and agent creation', () => {
  it.each([registerSubname, createAgent])(
    'does not lend a service credential to an anonymous caller',
    async handler => {
      const result = await handler(req(null, {}, true))
      expect(result.status).toBe(401)
      expect(mocks.createAgent).not.toHaveBeenCalled()
      expect(mocks.setSubname).not.toHaveBeenCalled()
    }
  )
  it.each([
    null,
    [],
    { subname: [] },
    { subname: 'plato.eth' },
    { subname: 'Ares' },
    { subname: 'ares', address: 'bogus' },
    { subname: 'ares', textRecords: ['value'] },
    { subname: 'ares', textRecords: { key: 5 } },
    { subname: 'ares', domain: 'invalid/path' },
  ])('rejects malformed NameStone registration %j', async body => {
    expect((await registerSubname(req(body, service))).status).toBe(400)
    expect(mocks.setSubname).not.toHaveBeenCalled()
  })
  it('accepts an authenticated service update, including empty text record values', async () => {
    const response = await registerSubname(
      req(
        {
          agentId: 'socrates',
          subname: 'socrates',
          address,
          textRecords: { 'agent-wallet[x402]': '' },
        },
        service
      )
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ ensName: 'socrates.alchmagents.eth' })
    expect(mocks.setSubname).toHaveBeenCalledWith({
      name: 'socrates',
      address,
      textRecords: { 'agent-wallet[x402]': '' },
      domain: undefined,
    })
  })
  it('requires a valid same-origin admin session when a service secret is absent', async () => {
    mocks.admin.mockResolvedValue({ ok: true, user: { id: 'admin' }, source: 'db-role' })
    expect((await registerSubname(req({ subname: 'socrates' }))).status).toBe(403)
    expect(
      (await registerSubname(req({ subname: 'socrates' }, { origin: 'http://localhost' }))).status
    ).toBe(200)
  })
  it.each([
    null,
    [],
    { agentId: 1, name: 'Test' },
    { agentId: '../test', name: 'Test' },
    { ...agent, name: '' },
    { ...agent, birthLocation: { lat: 100, lon: 0, name: 'Place' } },
    { ...agent, personalityCore: [] },
  ])('rejects malformed agent creation %j', async body => {
    expect((await createAgent(req(body, service))).status).toBe(400)
    expect(mocks.createAgent).not.toHaveBeenCalled()
  })
  it('passes the shared FastAPI creation shape and preserves unknown metrics and zero coordinates', async () => {
    const payload = {
      ...agent,
      birthDate: '1990-01-01',
      birthLocation: { lat: 0, lon: 0, name: 'Equator' },
      monicaConstant: null,
      personalityCore: { theme: 'wisdom' },
    }
    const response = await createAgent(req(payload, service))
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect(mocks.createAgent).toHaveBeenCalledWith(payload)
  })
})

describe('desktop training and yield requests', () => {
  it.each([
    null,
    [],
    { traineeAgentId: 1, mentorAgentId: 'tesla' },
    { traineeAgentId: ['socrates'], mentorAgentId: 'tesla' },
    { ...training, traineeAgentId: ' ' },
    { ...training, mentorAgentId: '../tesla' },
    { traineeAgentId: 'tesla', mentorAgentId: 'tesla' },
  ])('rejects invalid desktop training %j with CORS', async body => {
    const result = await train(req(body))
    expect(result.status).toBe(422)
    expect(result.headers.get('access-control-allow-origin')).toBe('*')
    expect(mocks.findAgent).not.toHaveBeenCalled()
    expect(mocks.awardEvs).not.toHaveBeenCalled()
    expect(mocks.awardXp).not.toHaveBeenCalled()
  })
  it('rejects malformed JSON and an unknown mentor before either participant earns XP', async () => {
    expect((await train(req(null, {}, true))).status).toBe(400)
    mocks.findAgent.mockImplementation(async id => (id === 'tesla' ? null : { agentId: id }))
    expect((await train(req(training))).status).toBe(404)
    expect(mocks.awardEvs).not.toHaveBeenCalled()
    expect(mocks.awardXp).not.toHaveBeenCalled()
  })
  it('preserves training awards and desktop CORS for real distinct agents', async () => {
    const response = await train(req(training))
    expect(response.status).toBe(200)
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
    expect(mocks.awardEvs).toHaveBeenCalledWith('socrates', 'tesla')
    expect(mocks.awardXp).toHaveBeenCalledTimes(2)
    expect(await response.json()).toMatchObject({ trainee: { evGained: 4, xpGained: 5 } })
  })
  it.each([
    null,
    [],
    { ...yieldRequest, historicalAgentId: true },
    { ...yieldRequest, historicalAgentId: 'planetary-mars-gemini-22' },
    { ...yieldRequest, historicalAgentId: 'socrates:other' },
    { ...yieldRequest, planetaryAgentId: 'tesla' },
    { ...yieldRequest, planetaryAgentId: 'planetary-mars-gemini-30' },
    { ...yieldRequest, planetaryAgentId: 'moon-phase-full-moon-360' },
    { ...yieldRequest, planetaryAgentId: 'moon-phase-unknown-9' },
  ])('rejects invalid yield identities before the economy service: %j', async body => {
    expect((await claimYield(req(body, bearer))).status).toBe(400)
    expect(mocks.claim).not.toHaveBeenCalled()
  })
  it('rejects anonymous claims and unregistered legacy reservoir aliases', async () => {
    expect((await claimYield(req(yieldRequest))).status).toBe(401)
    expect(
      (await claimYield(req({ ...yieldRequest, planetaryAgentId: 'moon-invented' }, bearer))).status
    ).toBe(400)
    expect(
      (await claimYield(req({ ...yieldRequest, planetaryAgentId: 'mars-gemini-22' }, bearer)))
        .status
    ).toBe(400)
    expect(mocks.claim).not.toHaveBeenCalled()
  })
  it('accepts canonical sprites and registered legacy identities without changing the ledger key', async () => {
    expect((await claimYield(req(yieldRequest, bearer))).status).toBe(200)
    expect(
      (
        await claimYield(
          req({ ...yieldRequest, planetaryAgentId: 'moon-phase-full-moon-0' }, bearer)
        )
      ).status
    ).toBe(200)
    mocks.findRosterAgent.mockResolvedValue({ agentId: 'mars-gemini-22' })
    expect(
      (await claimYield(req({ ...yieldRequest, planetaryAgentId: 'mars-gemini-22' }, bearer)))
        .status
    ).toBe(200)
    expect(mocks.claim).toHaveBeenLastCalledWith('socrates', 'mars-gemini-22')
  })
  it('retains a conflict for a previously claimed pair', async () => {
    mocks.claim.mockResolvedValue({ success: false, alreadyClaimed: true, amount: 0 })
    const response = await claimYield(req(yieldRequest, bearer))
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ success: false, alreadyClaimed: true, amount: 0 })
  })
})

describe('context card and elemental chart inputs', () => {
  it.each([
    null,
    [],
    {},
    { ...custom, birthDate: '2027-02-29' },
    { ...custom, birthDate: '2027-01-01T00:00:00+99:99' },
    { ...custom, birthTime: '23:60' },
    { ...custom, birthLocation: { lat: false, lon: 0 } },
    { ...custom, birthLocation: { lat: 0, lon: 181 } },
  ])('rejects malformed custom chart %j before calculations', async body => {
    expect((await contextCard(req(body))).status).toBe(400)
    expect(mocks.buildChart).not.toHaveBeenCalled()
    expect(mocks.sky).not.toHaveBeenCalled()
  })
  it('preserves an ancient date and zero coordinates and normalizes midnight', async () => {
    const response = await contextCard(req(custom))
    expect(response.status).toBe(200)
    expect(mocks.buildChart).toHaveBeenCalledWith({ ...custom, birthTime: '00:00' })
    expect(mocks.sky).toHaveBeenCalledWith(expect.any(Date), 0, 0, 'Equator')
    expect(await response.json()).toMatchObject({
      chart: { birthDate: '0069-02-28', birthTime: '00:00' },
    })
  })
  it('accepts legacy one-digit times and extended BCE dates without defaults', async () => {
    const response = await contextCard(
      req({ ...custom, birthDate: '-000469-02-28', birthTime: '7:05' })
    )
    expect(response.status).toBe(200)
    expect(mocks.buildChart).toHaveBeenCalledWith({
      ...custom,
      birthDate: '-000469-02-28',
      birthTime: '07:05',
    })
  })
  it.each([
    null,
    [],
    { birthInfo: {} },
    { birthInfo: { ...birthInfo, date: '2027-02-30' } },
    { birthInfo: { ...birthInfo, time: '24:00' } },
    { birthInfo: { ...birthInfo, location: { latitude: null, longitude: 0 } } },
    { birthInfo: { ...birthInfo, location: { lat: 0, latitude: 1, lon: 0 } } },
    { planets: [] },
    { planets: { sunSign: 'unknown' } },
    { planets: { sunSign: 1 } },
  ])('rejects invalid elemental requests %j before calculating', async body => {
    expect((await elemental(req(body))).status).toBe(400)
    expect(mocks.alchemizeInput).not.toHaveBeenCalled()
    expect(mocks.currentPositions).not.toHaveBeenCalled()
  })
  it('honors supplied signs even when they match the former sample, and omits an unknown Ascendant', async () => {
    const response = await elemental(req({ birthInfo, planets: signs }))
    expect(response.status).toBe(200)
    const data = await response.json()
    expect(data.positionSource).toBe('supplied-signs')
    expect(
      data.planetaryElements.find((body: { planet: string }) => body.planet === 'Sun').sign
    ).toBe('Leo')
    expect(
      data.planetaryElements.some((body: { planet: string }) => body.planet === 'Ascendant')
    ).toBe(false)
    expect(data.defaultedPlanetSigns).toContain('Venus')
    expect(mocks.currentPositions).not.toHaveBeenCalled()
    expect(mocks.alchemizeInput).toHaveBeenCalledWith(
      expect.objectContaining({
        year: 69,
        month: 2,
        day: 28,
        hour: 0,
        minute: 15,
        location: { lat: 0, lon: 0 },
      }),
      expect.objectContaining({
        tropical: expect.not.objectContaining({ Ascendant: expect.anything() }),
      })
    )
  })
  it('uses current approximations only when no signs are supplied', async () => {
    const response = await elemental(req({}))
    expect(response.status).toBe(200)
    expect(mocks.currentPositions).toHaveBeenCalledWith(expect.any(Date), { requireComplete: true })
    expect(await response.json()).toMatchObject({
      positionSource: 'local-current-approximation',
      defaultedPlanetSigns: [],
    })
  })
  it('does not reuse the alchemical result for a different set of supplied signs', async () => {
    const first = await elemental(req({ birthInfo, planets: { sunSign: 'Leo' } }))
    const second = await elemental(req({ birthInfo, planets: { sunSign: 'Taurus' } }))
    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    expect((await first.json()).alchemicalInfo.sunSign).toBe('Leo')
    expect((await second.json()).alchemicalInfo.sunSign).toBe('Taurus')
  })
})

describe('signed desktop unlock requests', () => {
  it('authenticates before reading the payload', async () => {
    expect((await signUnlock(req(null, {}, true))).status).toBe(401)
    expect(mocks.tier).not.toHaveBeenCalled()
  })
  it.each([
    null,
    [],
    { id: 1, name: 'Name' },
    { id: 'socrates:other', name: 'Name' },
    { id: 'socrates', name: 'Name:other' },
    { id: 'socrates', name: ' ' },
    { id: 'socrates', name: 'Name', tier: 'super' },
    { id: 'socrates', name: 'Name', expiresAt: [1] },
    { id: 'socrates', name: 'Name', expiresAt: 1 },
    { id: 'socrates', name: 'Name', expiresAt: 200.5 },
  ])('rejects ambiguous or invalid signed payload %j', async body => {
    mocks.auth.mockResolvedValue({ user: { id: 'owner' } })
    expect((await signUnlock(req(body))).status).toBe(400)
    expect(mocks.tier).not.toHaveBeenCalled()
  })
  it('signs exactly the Rust-compatible fields, clamps expiry and downgrades free premium requests', async () => {
    mocks.auth.mockResolvedValue({ user: { id: 'owner' } })
    const now = Date.now()
    const response = await signUnlock(
      req({ id: 'socrates', name: 'Socrates', tier: 'premium', expiresAt: now + 3600000 })
    )
    expect(response.status).toBe(200)
    const data = await response.json()
    const link = new URL(data.deepLink)
    const expiresAt = Number(link.searchParams.get('expiresAt'))
    expect(expiresAt).toBeGreaterThanOrEqual(now + 900000)
    expect(expiresAt).toBeLessThanOrEqual(Date.now() + 900000)
    expect(data.payload).toBe(`socrates:Socrates:base:${expiresAt}`)
    expect(data.sig).toBe(
      createHmac('sha256', 'test-signing-secret').update(data.payload).digest('hex')
    )
    expect(mocks.tier).toHaveBeenCalledWith('owner')
  })
})

describe('feed webhook request boundary', () => {
  it('rejects missing service authorization before parsing', async () => {
    expect((await feed(req(null, {}, true))).status).toBe(401)
    expect(mocks.upsert).not.toHaveBeenCalled()
  })
  it.each([
    null,
    [],
    { ...feedPayload, agentEmail: 1 },
    { ...feedPayload, agentEmail: 'socrates@other.test' },
    { ...feedPayload, eventType: [] },
    { ...feedPayload, eventType: 'path/other' },
    { ...feedPayload, metadataPayload: [] },
    { ...feedPayload, metadataPayload: { timestamp: 'invalid' } },
    { ...feedPayload, metadataPayload: { timestamp: '2027-01-01T00:00:00+99:99' } },
    { ...feedPayload, metadataPayload: { agentName: 1 } },
    { ...feedPayload, metadataPayload: { internalConfidence: true } },
    { ...feedPayload, metadataPayload: { score: 2 } },
    { ...feedPayload, metadataPayload: { elemental_tags: [] } },
    { ...feedPayload, metadataPayload: { renderImage: { prompt: [] } } },
  ])('rejects malformed feed event %j before storing or broadcasting', async body => {
    expect((await feed(req(body, service))).status).toBe(400)
    expect(mocks.upsert).not.toHaveBeenCalled()
    expect(mocks.publish).not.toHaveBeenCalled()
  })
  it('accepts a producer-shaped event with zero confidence and extensible JSON', async () => {
    const metadata = {
      ...feedPayload.metadataPayload,
      internalConfidence: 0,
      agentName: 'Socrates',
      agentProfile: { nested: [null, false, 0] },
    }
    const response = await feed(
      req({ ...feedPayload, metadataPayload: metadata, idempotencyKey: 'root-key' }, service)
    )
    expect(response.status).toBe(200)
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          idempotencyKey: 'root-key',
          agentEmail: feedPayload.agentEmail,
          eventType: 'insight',
        },
        create: expect.objectContaining({
          agentId: 'socrates',
          score: 0,
          evaluatedAt: new Date(date),
          metadataPayload: metadata,
        }),
      })
    )
    expect(await response.json()).toMatchObject({
      event: { confidence: 0, body: 'Reflect on wisdom.' },
    })
    expect(mocks.publish).toHaveBeenCalledTimes(1)
  })
  it('uses the top-level timestamp for legacy producer envelopes', async () => {
    const response = await feed(
      req(
        { agentEmail: feedPayload.agentEmail, eventType: 'agent_registered', timestamp: date },
        service
      )
    )
    expect(response.status).toBe(200)
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          evaluatedAt: new Date(date),
          idempotencyKey: `wten:feed:${feedPayload.agentEmail}:agent_registered:${new Date(date).getTime()}`,
        }),
      })
    )
  })
  it('recovers a concurrent duplicate of the same feed identity', async () => {
    const headers = { ...service, 'idempotency-key': 'race-key' }
    expect((await feed(req(feedPayload, headers))).status).toBe(200)
    mocks.upsert.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Concurrent unique key', {
        code: 'P2002',
        clientVersion: 'test',
      })
    )
    const replay = await feed(req(feedPayload, headers))
    expect(replay.status).toBe(200)
    expect(mocks.updateFeed).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          idempotencyKey: 'race-key',
          agentEmail: feedPayload.agentEmail,
          eventType: 'insight',
        },
      })
    )
    expect(stored.size).toBe(1)
  })

  it('preserves header precedence and stored content on a replay and refuses a conflicting identity', async () => {
    const headers = { ...service, 'idempotency-key': 'event-key' }
    const request = {
      ...feedPayload,
      idempotencyKey: 'root',
      metadataPayload: { ...feedPayload.metadataPayload, idempotencyKey: 'metadata' },
    }
    expect((await feed(req(request, headers))).status).toBe(200)
    const replay = await feed(
      req(
        {
          ...request,
          metadataPayload: { ...request.metadataPayload, insightContent: 'different' },
        },
        headers
      )
    )
    expect(replay.status).toBe(200)
    expect(await replay.json()).toMatchObject({ event: { body: 'Reflect on wisdom.' } })
    const conflict = await feed(
      req({ ...request, agentEmail: 'tesla@agentic.alchm.kitchen' }, headers)
    )
    expect(conflict.status).toBe(409)
    expect(mocks.publish).toHaveBeenCalledTimes(2)
    expect(stored.size).toBe(1)
  })
})
