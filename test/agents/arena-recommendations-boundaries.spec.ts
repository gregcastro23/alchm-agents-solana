import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  simulate: vi.fn(),
  auth: vi.fn(),
  profile: vi.fn(),
  states: vi.fn(),
}))
vi.mock('@/lib/agents/duel/scrabble-arena', () => ({
  listScrabbleArenaAgents: vi.fn(),
  simulateScrabbleArenaMatch: mocks.simulate,
  storedScrabbleMatchToArenaMatch: vi.fn(),
}))
vi.mock('@/lib/db', () => ({
  prisma: {
    profiles: { findUnique: mocks.profile },
    agent_evolution_states: { findMany: mocks.states },
  },
}))
vi.mock('@/lib/auth', () => ({ auth: mocks.auth }))
import { POST as arena } from '@/app/api/agents/scrabble-arena/route'
import { POST as recs } from '@/app/api/agent-recommendations/route'
const request = (body: unknown, malformed = false) =>
  new NextRequest('http://localhost/api/agents', {
    method: 'POST',
    body: malformed ? '{' : JSON.stringify(body),
  })
const match = { agentAId: 'socrates', agentBId: 'tesla' }
const feedback = { action: 'feedback', agentId: 'tesla', feedback: 'helpful' }

beforeEach(() => {
  vi.resetAllMocks()
  mocks.simulate.mockReturnValue({ seed: 0 })
  mocks.auth.mockResolvedValue(null)
  mocks.profile.mockResolvedValue(null)
})

describe('arena and recommendations request boundaries', () => {
  it.each([
    null,
    [],
    { ...match, agentAId: ' ' },
    { ...match, agentAId: 3 },
    { ...match, rounds: '3' },
    { ...match, rounds: 0 },
    { ...match, rounds: 21 },
    { ...match, rounds: 2.5 },
    { ...match, seed: '1' },
    { ...match, seed: 1.5 },
    { agentAId: 'tesla', agentBId: 'tesla' },
  ])('rejects malformed arena requests before simulation: %j', async body => {
    const response = await arena(request(body))
    expect(response.status).toBe(400)
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
    expect(mocks.simulate).not.toHaveBeenCalled()
  })
  it('accepts trimmed roster identifiers, integer rounds and a real zero seed', async () => {
    expect(
      (await arena(request({ ...match, agentAId: ' socrates ', rounds: 3, seed: 0 }))).status
    ).toBe(200)
    expect(mocks.simulate).toHaveBeenCalledWith({ ...match, rounds: 3, seed: 0 })
  })
  it.each([
    null,
    [],
    { action: 'unknown' },
    { action: 'feedback' },
    { ...feedback, agentId: 5 },
    { ...feedback, feedback: null },
    { ...feedback, feedback: ' ' },
    { ...feedback, feedback: [] },
    { ...feedback, feedback: {} },
  ])('rejects malformed recommendation feedback before work: %j', async body => {
    expect((await recs(request(body))).status).toBe(400)
    expect(mocks.profile).not.toHaveBeenCalled()
  })
  it('supports feedback text and structured feedback, and refresh delegates to the current GET path', async () => {
    expect((await recs(request(feedback))).status).toBe(200)
    expect(
      (await recs(request({ ...feedback, feedback: { rating: 4, comment: 'Helpful' } }))).status
    ).toBe(200)
    expect((await recs(request({ action: 'refresh' }))).status).toBe(400)
    expect(mocks.profile).toHaveBeenCalledWith({ where: { userId: 'anonymous' } })
  })
  it.each([arena, recs])('rejects malformed JSON as 400', async handler => {
    expect((await handler(request(null, true))).status).toBe(400)
  })
})
