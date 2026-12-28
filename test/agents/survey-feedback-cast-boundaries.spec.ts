import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  access: vi.fn(),
  survey: vi.fn(),
  profile: vi.fn(),
  personality: vi.fn(),
  state: vi.fn(),
  process: vi.fn(),
  chart: vi.fn(),
  initialize: vi.fn(),
  feedback: vi.fn(),
  findUser: vi.fn(),
  updateUser: vi.fn(),
  compare: vi.fn(),
  hash: vi.fn(),
  chat: vi.fn(),
  publish: vi.fn(),
  logInteraction: vi.fn(),
  limit: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ auth: mocks.auth }))
vi.mock('@/lib/security/privileged-api-auth', async original => ({
  ...(await original<typeof import('@/lib/security/privileged-api-auth')>()),
  requireUserOrService: mocks.access,
}))
vi.mock('@/lib/db', () => ({
  prisma: {
    consciousnessSurvey: { create: mocks.survey },
    consciousnessProfile: { create: mocks.profile },
    aIPersonality: { create: mocks.personality },
    consciousnessState: { create: mocks.state },
    feedback: { create: mocks.feedback },
    users: { findUnique: mocks.findUser, update: mocks.updateUser },
  },
}))
vi.mock('@/lib/consciousness-survey/survey-processor', () => ({
  processSurveyResponses: mocks.process,
}))
vi.mock('@/lib/consciousness-survey/consciousness-initializer', () => ({
  initializeConsciousnessState: mocks.initialize,
}))
vi.mock('@/lib/personalized-ai/dual-chart', () => ({ createDualChartSystem: mocks.chart }))
vi.mock('@/lib/agents/persona/build-agent-context', () => ({ buildAgentContext: () => null }))
vi.mock('@/lib/agents/feed-stream-bus', () => ({ feedStreamBus: { publish: mocks.publish } }))
vi.mock('@/lib/backend', () => ({ backend: { agents: { chat: mocks.chat } } }))
vi.mock('@/lib/consciousness-persistence', () => ({
  consciousnessPersistence: { logInteraction: mocks.logInteraction },
}))
vi.mock('@/lib/security/rate-limit', () => ({
  rateLimit: mocks.limit,
  getClientIp: () => 'test-ip',
}))
vi.mock('bcryptjs', async original => ({
  default: {
    ...(await original<typeof import('bcryptjs')>()).default,
    compare: mocks.compare,
    hash: mocks.hash,
  },
}))
import { POST as surveyPOST } from '@/app/api/consciousness-survey/route'
import { POST as feedbackPOST } from '@/app/api/feedback/route'
import { POST as castPOST } from '@/app/api/feed/cast/route'
import { POST as passwordPOST } from '@/app/api/auth/change-password/route'
import { CONSCIOUSNESS_SURVEY_QUESTIONS } from '@/lib/consciousness-survey/survey-questions'
import { generateAccurateHoroscope } from '@/lib/monica/horoscope-generator'
import { ConsciousnessSurveyRequestSchema } from '@/lib/consciousness-survey/request-contract'
const date = new Date('2026-12-28T00:00:00.000Z')
const birthInfo = { date: '1990-07-22', time: '14:30', location: 'New York, US', name: 'Test' }
const horoscopeData = {
  planets: { Sun: { sign: 'Cancer', degree: 0 } },
  CelestialBodies: { all: [{ label: 'Sun', Sign: { label: 'Cancer' }, degree: 0 }] },
}
const survey = {
  userId: 'owner',
  birthInfo,
  surveyResponses: [{ questionId: 'comm_directness', value: 1, confidence: 5 }],
  timeSpent: 0,
  horoscopeData,
}
const feedback = { category: 'general', message: 'Useful feedback', rating: 5 }
const cast = { casterId: 'socrates', targetId: 'rumi', moveId: 'meltdown', eventId: 'cast-1' }
const password = { currentPassword: 'old secret', newPassword: 'new secret' }
const req = (body: unknown, malformed = false) =>
  new NextRequest('http://localhost/api/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: malformed ? '{' : JSON.stringify(body),
  })

beforeEach(() => {
  vi.resetAllMocks()
  mocks.auth.mockResolvedValue({ user: { id: 'owner' } })
  mocks.access.mockResolvedValue({ ok: true, kind: 'user', user: { id: 'owner' } })
  mocks.limit.mockReturnValue({ ok: true })
  mocks.chat.mockResolvedValue({ text: 'Test.' })
  mocks.logInteraction.mockResolvedValue(undefined)
  mocks.survey.mockResolvedValue({
    id: 'survey',
    completedAt: date,
    timeSpent: 0,
    version: '1.0.0',
  })
  mocks.profile.mockResolvedValue({ id: 'profile' })
  mocks.chart.mockResolvedValue({ birthChart: { planets: {} }, currentChart: { planets: {} } })
  mocks.process.mockResolvedValue({
    profile: {
      communication: { directness: 50 },
      learning: { depth_breadth: 50 },
      meta_cognition: { self_awareness: 50, emotional_intelligence: 50, reflection_tendency: 50 },
      creativity: { artistic_logical: 50 },
    },
    insights: { archetype: 'Test' },
    compatibility_score: 0.5,
    recommended_training_focus: [],
    initial_conversation_starters: [],
    personality_summary: 'Test',
  })
  mocks.initialize.mockResolvedValue({
    unified_archetype: 'Test',
    consciousness_signature: 'test',
    enhanced_personality: {},
    personalized_training_plan: {},
    ai_behavioral_matrix: {},
    growth_trajectory: {},
  })
  mocks.personality.mockResolvedValue({
    personalityId: 'personality',
    userId: 'owner',
    birthChartData: {},
    currentMomentChart: {},
    basePersonality: {},
    trainingScores: {},
    totalXp: 0,
    level: 1,
    createdAt: date,
    updatedAt: date,
  })
  mocks.state.mockResolvedValue({})
  mocks.feedback.mockResolvedValue({ id: 'feedback-1' })
  mocks.findUser.mockResolvedValue({ passwordHash: 'stored' })
  mocks.compare.mockResolvedValue(true)
  mocks.hash.mockResolvedValue('new hash')
  mocks.updateUser.mockResolvedValue({})
})

describe('survey, feed cast, feedback and password boundaries', () => {
  it.each([
    null,
    [],
    { ...survey, birthInfo: null },
    { ...survey, birthInfo: { ...birthInfo, date: '1990-02-30' } },
    { ...survey, birthInfo: { ...birthInfo, time: 123 } },
    { ...survey, surveyResponses: [] },
    { ...survey, surveyResponses: [{ questionId: 'unknown', value: 5 }] },
    { ...survey, surveyResponses: [{ questionId: 'comm_directness', value: 8 }] },
    { ...survey, surveyResponses: [{ questionId: 'comm_directness', value: '5' }] },
    {
      ...survey,
      surveyResponses: [
        { questionId: 'comm_directness', value: 1 },
        { questionId: 'comm_directness', value: 2 },
      ],
    },
    { ...survey, surveyResponses: [{ questionId: 'comm_directness', value: 1, confidence: 6 }] },
    { ...survey, surveyResponses: [{ questionId: 'comm_formality', value: 'bogus' }] },
    { ...survey, timeSpent: -1 },
    { ...survey, timeSpent: 2.5 },
    { ...survey, userId: 5 },
    { ...survey, horoscopeData: { planets: { Sun: { sign: 'not a sign', degree: 99 } } } },
    { ...survey, horoscopeData: { CelestialBodies: { all: 'invalid' } } },
    { ...survey, horoscopeData: null },
    {
      ...survey,
      horoscopeData: {
        CelestialBodies: { all: [{ label: '__proto__', Sign: { label: 'Cancer' }, degree: 0 }] },
      },
    },
    { ...survey, horoscopeData: { planets: { constructor: { sign: 'Cancer', degree: 0 } } } },
    { ...survey, horoscopeData: undefined },
  ])('rejects malformed survey data before persistence or computation: %j', async body => {
    expect((await surveyPOST(req(body))).status).toBe(400)
    expect(mocks.survey).not.toHaveBeenCalled()
    expect(mocks.chart).not.toHaveBeenCalled()
    expect(mocks.process).not.toHaveBeenCalled()
  })
  it('accepts real survey choices, ranks, optional responses, zero time and verified identity', async () => {
    const choice = CONSCIOUSNESS_SURVEY_QUESTIONS.find(q => q.id === 'comm_formality')
    const ranking = CONSCIOUSNESS_SURVEY_QUESTIONS.find(q => q.type === 'rank')
    if (!choice?.options || !ranking?.options) throw new Error('Survey catalog missing fixtures')
    const responses = [
      ...survey.surveyResponses,
      { questionId: choice.id, value: choice.options[0] },
      { questionId: ranking.id, value: ranking.options.slice(0, 2) },
    ]
    expect(
      (await surveyPOST(req({ ...survey, userId: undefined, surveyResponses: responses }))).status
    ).toBe(201)
    expect(mocks.survey).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: 'owner', timeSpent: 0, responses }),
    })
    expect(mocks.chart).toHaveBeenCalledWith(birthInfo, horoscopeData)
  })
  it('accepts the actual generated tropical horoscope without losing its body data', () => {
    const actual = generateAccurateHoroscope({
      year: 1990,
      month: 7,
      day: 22,
      hour: 14,
      minute: 30,
      latitude: 40.7128,
      longitude: -74.006,
      timezone: 'America/New_York',
    })
    const result = ConsciousnessSurveyRequestSchema.safeParse({ ...survey, horoscopeData: actual })
    expect(result.success).toBe(true)
    if (result.success)
      expect(result.data.horoscopeData.tropical?.CelestialBodies?.all).toHaveLength(
        actual.tropical.CelestialBodies.all.length
      )
  })

  it('preserves the survey user scope gate', async () => {
    expect((await surveyPOST(req({ ...survey, userId: 'different' }))).status).toBe(403)
    expect(mocks.survey).not.toHaveBeenCalled()
    mocks.access.mockResolvedValueOnce({
      ok: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    })
    expect((await surveyPOST(req(survey))).status).toBe(401)
  })
  it.each([
    null,
    [],
    { ...cast, casterId: 7 },
    { ...cast, targetId: ' ' },
    { ...cast, eventId: [] },
    { ...cast, moveId: 'constructor' },
    { ...cast, moveId: 'unknown' },
    { ...cast, broadcast: 'false' },
    { ...cast, targetId: cast.casterId },
  ])('rejects invalid casts before broadcasting or provider calls: %j', async body => {
    expect((await castPOST(req(body))).status).toBe(400)
    expect(mocks.chat).not.toHaveBeenCalled()
    expect(mocks.publish).not.toHaveBeenCalled()
  })
  it('streams the valid cast, preserving private and broadcast modes and verified identity', async () => {
    const privateResponse = await castPOST(req(cast))
    expect(privateResponse.status).toBe(200)
    expect(await privateResponse.text()).toContain('event: resolution')
    expect(mocks.publish).not.toHaveBeenCalled()
    const broadcast = await castPOST(req({ ...cast, broadcast: true }))
    expect(await broadcast.text()).toContain('event: token')
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ event: 'resolution' }))
    expect(mocks.chat).toHaveBeenLastCalledWith(
      expect.objectContaining({ agentId: cast.casterId, userId: 'owner' })
    )
  })
  it.each([
    null,
    [],
    { message: 'Missing context' },
    { ...feedback, message: 2 },
    { ...feedback, message: ' ' },
    { ...feedback, rating: '5' },
    { ...feedback, rating: 3.5 },
    { ...feedback, rating: 6 },
    { ...feedback, category: 'not a category' },
    { ...feedback, userId: {} },
    { ...feedback, url: 'javascript:alert(1)' },
    { message: 'Test', route: '//evil.example' },
  ])('rejects malformed feedback before persistence: %j', async body => {
    expect((await feedbackPOST(req(body))).status).toBe(400)
    expect(mocks.feedback).not.toHaveBeenCalled()
  })
  it('accepts optional zero-star modal feedback and Monica route feedback without asserted identity', async () => {
    expect((await feedbackPOST(req({ ...feedback, rating: 0, userId: 'spoofed' }))).status).toBe(
      200
    )
    expect(mocks.feedback).toHaveBeenLastCalledWith({
      data: expect.objectContaining({ userId: 'owner', rating: null, category: 'general' }),
    })
    mocks.auth.mockResolvedValueOnce(null)
    expect(
      (
        await feedbackPOST(
          req({
            message: 'Monica feedback',
            route: '/gallery',
            timestamp: date.toISOString(),
            userId: 'spoofed',
          })
        )
      ).status
    ).toBe(200)
    expect(mocks.feedback).toHaveBeenLastCalledWith({
      data: expect.objectContaining({ userId: null, category: 'general', url: '/gallery' }),
    })
  })
  it.each([
    null,
    [],
    { currentPassword: 4, newPassword: 'valid password' },
    { currentPassword: 'x', newPassword: [] },
    { currentPassword: '', newPassword: 'long enough' },
    { ...password, newPassword: 'short' },
    { ...password, newPassword: '😀'.repeat(19) },
  ])('rejects invalid passwords before database or bcrypt work: %j', async body => {
    expect((await passwordPOST(req(body))).status).toBe(400)
    expect(mocks.findUser).not.toHaveBeenCalled()
    expect(mocks.compare).not.toHaveBeenCalled()
    expect(mocks.hash).not.toHaveBeenCalled()
  })
  it('preserves literal password whitespace, checks the verified owner and updates the hash', async () => {
    expect(
      (await passwordPOST(req({ currentPassword: ' old secret ', newPassword: ' new secret ' })))
        .status
    ).toBe(200)
    expect(mocks.compare).toHaveBeenCalledWith(' old secret ', 'stored')
    expect(mocks.hash).toHaveBeenCalledWith(' new secret ', 12)
    expect(mocks.updateUser).toHaveBeenCalledWith({
      where: { id: 'owner' },
      data: { passwordHash: 'new hash' },
    })
  })
  it.each([surveyPOST, castPOST, feedbackPOST, passwordPOST])(
    'responds with 400 for invalid JSON',
    async handler => {
      expect((await handler(req(null, true))).status).toBe(400)
    }
  )
})
