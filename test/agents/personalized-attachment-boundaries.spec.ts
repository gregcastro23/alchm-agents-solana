// @vitest-environment node
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  addBirthChart: vi.fn(),
  addMomentChart: vi.fn(),
  addRune: vi.fn(),
  updateAttachment: vi.fn(),
  updatePersonality: vi.fn(),
}))
vi.mock('@/lib/agent-attachments-service', () => ({ AgentAttachmentsService: mocks }))
vi.mock('@/lib/db', () => ({ prisma: { aIPersonality: { update: mocks.updatePersonality } } }))

import {
  POST as createAttachment,
  PUT as updateAttachment,
} from '@/app/api/agent-attachments/route'
import { PUT as updatePersonality } from '@/app/api/personalized-ai/[id]/route'

const request = (method: string, body: unknown) =>
  new Request('http://localhost/api/agent-attachments', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
const location = { name: 'Greenwich', lat: 0, lon: 0, timezone: 'UTC' }
const birth = {
  agentId: 'tesla',
  type: 'birth_chart',
  birthDate: '1856-07-09',
  birthTime: '22:59',
  birthLocation: location,
}
const rune = {
  agentId: 'tesla',
  type: 'rune',
  runeType: 'consciousness',
  runePower: 20,
  runeEffects: ['Insight'],
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.addBirthChart.mockResolvedValue({ id: 'created' })
  mocks.addMomentChart.mockResolvedValue({ id: 'created' })
  mocks.addRune.mockResolvedValue({ id: 'created' })
  mocks.updateAttachment.mockResolvedValue({ id: 'existing' })
  mocks.updatePersonality.mockResolvedValue({})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

describe('attachment request boundaries', () => {
  it.each([
    null,
    [],
    { ...birth, birthDate: 'not a date' },
    { ...birth, birthDate: '2026-02-31' },
    { ...birth, birthLocation: { ...location, lat: 91 } },
    { ...birth, birthTime: '27:99' },
    { ...rune, runePower: 'NaN' },
    { ...rune, runeEffects: [{ invalid: true }] },
    { ...rune, runeCost: { spirit: 1 } },
    { ...rune, agentId: 7 },
  ])('rejects malformed creation payloads before using the service (%j)', async body => {
    const response = await createAttachment(request('POST', body))
    expect(response.status).toBe(400)
    expect(mocks.addBirthChart).not.toHaveBeenCalled()
    expect(mocks.addMomentChart).not.toHaveBeenCalled()
    expect(mocks.addRune).not.toHaveBeenCalled()
  })
  it('preserves zero coordinates and the provided birth time', async () => {
    expect((await createAttachment(request('POST', birth))).status).toBe(200)
    expect(mocks.addBirthChart).toHaveBeenCalledWith(
      'tesla',
      { date: new Date('1856-07-09'), time: '22:59', location },
      undefined
    )
  })
  it('passes a valid moment chart through with numeric form coordinates', async () => {
    const moment = {
      agentId: 'tesla',
      type: 'moment_chart',
      momentDate: '2026-12-27',
      momentTime: '12:00',
      momentLocation: { ...location, lat: '0', lon: '12.5' },
      momentName: 'Example moment',
    }
    expect((await createAttachment(request('POST', moment))).status).toBe(200)
    expect(mocks.addMomentChart).toHaveBeenCalledWith(
      'tesla',
      { date: new Date('2026-12-27'), time: '12:00', location: { ...location, lon: 12.5 } },
      'Example moment',
      undefined
    )
  })

  it('preserves a valid zero rune power and supports a single legacy effect', async () => {
    expect(
      (await createAttachment(request('POST', { ...rune, runePower: 0, runeEffects: 'Insight' })))
        .status
    ).toBe(200)
    expect(mocks.addRune).toHaveBeenCalledWith(
      'tesla',
      {
        runeType: 'consciousness',
        runePower: 0,
        runeEffects: ['Insight'],
        runeCost: { spirit: 0, essence: 0, matter: 0, substance: 0 },
      },
      'consciousness Rune',
      undefined
    )
  })
  it.each([
    { attachmentId: 'existing', agentId: 'other' },
    { attachmentId: 'existing', isActive: 'false' },
    { attachmentId: 'existing', tags: [7] },
    { attachmentId: 'existing', priority: 1.5 },
  ])('rejects unsupported or invalid updates before persistence (%j)', async body => {
    expect((await updateAttachment(request('PUT', body))).status).toBe(400)
    expect(mocks.updateAttachment).not.toHaveBeenCalled()
  })
  it('passes approved update fields to the service, including false and zero', async () => {
    expect(
      (
        await updateAttachment(
          request('PUT', { attachmentId: 'existing', isActive: false, priority: 0, tags: [] })
        )
      ).status
    ).toBe(200)
    expect(mocks.updateAttachment).toHaveBeenCalledWith('existing', {
      isActive: false,
      priority: 0,
      tags: [],
    })
  })
  it('returns 400 for malformed JSON on both routes', async () => {
    const broken = (method: string) =>
      new Request('http://localhost/api/agent-attachments', { method, body: '{' })
    expect((await createAttachment(broken('POST'))).status).toBe(400)
    expect((await updateAttachment(broken('PUT'))).status).toBe(400)
  })
})

const scores = {
  communication_style: 10,
  knowledge_depth: 20,
  emotional_intelligence: 30,
  creativity: 40,
  memory_integration: 50,
  personality_alignment: 60,
}
const chart = {
  timestamp: '2026-12-27T01:00:00Z',
  planets: { Sun: { sign: 'Capricorn', degree: 5 } },
  alchemicalData: {
    Spirit: 1,
    Essence: 2,
    Matter: 3,
    Substance: 4,
    ANumber: 10,
    DayEssence: 0,
    NightEssence: 0,
  },
  aspects: [],
  dataSource: 'live',
}
const personalityRequest = (body: unknown) =>
  updatePersonality(
    new NextRequest('http://localhost/api/personalized-ai/profile', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: 'profile' }) }
  )

describe('personalized AI update request boundary', () => {
  it.each([
    { totalXp: -1 },
    { totalXp: '12' },
    { totalXp: 1.5 },
    { totalXp: 2147483648 },
    { trainingScores: { creativity: 50 } },
    { trainingScores: { ...scores, creativity: 101 } },
    { currentMomentChart: { timestamp: 'not a chart' } },
    { currentMomentChart: { ...chart, planets: { Sun: { sign: 'invalid', degree: 5 } } } },
    { level: 99 },
    null,
  ])('rejects invalid data before Prisma update (%j)', async body => {
    expect((await personalityRequest(body)).status).toBe(400)
    expect(mocks.updatePersonality).not.toHaveBeenCalled()
  })
  it('accepts a complete chart and score update and derives level from zero XP', async () => {
    expect(
      (await personalityRequest({ totalXp: 0, trainingScores: scores, currentMomentChart: chart }))
        .status
    ).toBe(200)
    expect(mocks.updatePersonality).toHaveBeenCalledWith({
      where: { personalityId: 'profile' },
      data: { totalXp: 0, level: 1, trainingScores: scores, currentMomentChart: chart },
    })
  })
  it('allows an XP-only update without replacing omitted chart and training data', async () => {
    expect((await personalityRequest({ totalXp: 100 })).status).toBe(200)
    expect(mocks.updatePersonality).toHaveBeenCalledWith({
      where: { personalityId: 'profile' },
      data: { totalXp: 100, level: 2 },
    })
  })

  it('returns 400 on malformed JSON', async () => {
    const res = await updatePersonality(
      new NextRequest('http://localhost/api/personalized-ai/profile', { method: 'PUT', body: '{' }),
      { params: Promise.resolve({ id: 'profile' }) }
    )
    expect(res.status).toBe(400)
    expect(mocks.updatePersonality).not.toHaveBeenCalled()
  })
})
