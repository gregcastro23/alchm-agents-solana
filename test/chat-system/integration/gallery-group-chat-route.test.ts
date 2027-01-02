import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { generateText } from 'ai'
import { POST } from '@/app/api/gallery-group-chat/route'

vi.mock('ai', () => ({
  generateText: vi.fn(),
}))

vi.mock('@ai-sdk/openai', () => ({
  openai: vi.fn((model: string) => `mocked-${model}`),
  createOpenAI: vi.fn(() => vi.fn((model: string) => `mocked-${model}`)),
}))

vi.mock('@/lib/agent-cache-system', () => ({
  agentCache: {
    getCachedResponse: vi.fn(),
    cacheResponse: vi.fn(),
  },
  buildCacheContext: vi.fn(),
}))

vi.mock('@/lib/consciousness-persistence', () => ({
  consciousnessPersistence: {
    logInteraction: vi.fn(),
  },
}))

const resolveRecord = vi.hoisted(() => vi.fn())
vi.mock('@/lib/agents/resolve-any-agent', () => ({ resolveAnyAgentRecord: resolveRecord }))
vi.mock('@/lib/auth-helpers', () => ({
  getCurrentUser: vi.fn(async () => null),
  getUserIdFromRequest: vi.fn(() => 'anonymous-user'),
}))

const galleryAgent = {
  id: 'leonardo-da-vinci',
  name: 'Leonardo da Vinci',
  title: 'Renaissance Master',
  color: '#8B4513',
  symbol: '⚱️',
  monicaConstant: 4.8,
  consciousnessLevel: 'Advanced',
  element: 'Air',
  modality: 'Mutable',
  specialty: 'Innovation & Artistic Vision',
  creationStory: 'Crafted by Monica',
}

describe('Gallery Group Chat Route', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    resolveRecord.mockResolvedValue(null)

    vi.mocked(generateText).mockResolvedValue({
      text: 'The gallery responds with a real synthesized answer.',
    } as any)

    const { agentCache } = await import('@/lib/agent-cache-system')
    vi.mocked(agentCache.getCachedResponse).mockResolvedValue(null)
    vi.mocked(agentCache.cacheResponse).mockResolvedValue(undefined)
  })

  it('returns a non-empty gallery agent response', async () => {
    const request = new NextRequest('http://localhost/api/gallery-group-chat', {
      method: 'POST',
      body: JSON.stringify({
        message: 'What perspective does the gallery offer?',
        agents: [galleryAgent],
        sessionId: 'gallery-session-1',
        galleryContext: {
          totalAgents: 1,
          averageMC: 4.8,
          consciousnessTypes: ['historical'],
          elementalBalance: ['Air'],
        },
      }),
    })

    const response = await POST(request)
    const data = await response.json()

    expect(response.status).toBe(200)
    expect(data.responses).toHaveLength(1)
    expect(data.responses[0].agent).toBe(galleryAgent.name)
    expect(data.responses[0].content).toBeTruthy()
  })

  it('fails the request when gallery response generation fails', async () => {
    vi.mocked(generateText).mockRejectedValueOnce(new Error('OpenAI unavailable'))

    const request = new NextRequest('http://localhost/api/gallery-group-chat', {
      method: 'POST',
      body: JSON.stringify({
        message: 'Are you still connected?',
        agents: [galleryAgent],
        sessionId: 'gallery-session-2',
        galleryContext: {
          totalAgents: 1,
          averageMC: 4.8,
          consciousnessTypes: ['historical'],
          elementalBalance: ['Air'],
        },
      }),
    })

    const response = await POST(request)
    const data = await response.json()

    expect(response.status).toBe(500)
    expect(data.error).toContain('Failed to process group chat request')
  })

  it.each([
    null,
    { message: '   ', agents: [galleryAgent] },
    { message: 'hello', agents: [null] },
    { message: 'hello', agents: [{ ...galleryAgent, monicaConstant: '4.8' }] },
    { message: 'hello', agents: [galleryAgent, galleryAgent] },
    { message: 'hello', agents: [galleryAgent], galleryContext: { averageMC: [] } },
  ])('rejects invalid gallery payloads before model invocation (%j)', async body => {
    const response = await POST(
      new NextRequest('http://localhost/api/gallery-group-chat', {
        method: 'POST',
        body: JSON.stringify(body),
      })
    )
    expect(response.status).toBe(400)
    expect(generateText).not.toHaveBeenCalled()
  })

  it('derives group context without inventing Monica for unavailable values', async () => {
    const response = await POST(
      new NextRequest('http://localhost/api/gallery-group-chat', {
        method: 'POST',
        body: JSON.stringify({
          message: 'hello',
          agents: [{ ...galleryAgent, monicaConstant: null }],
        }),
      })
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ galleryMeta: { totalMC: null, agentCount: 1 } })
    expect(generateText).toHaveBeenCalledWith(
      expect.objectContaining({
        system: expect.stringContaining('Average group Monica Constant: not computed'),
      })
    )
  })

  it('uses verified public Monica for persistent interaction power and cache scoring', async () => {
    const { consciousnessPersistence } = await import('@/lib/consciousness-persistence')
    const { agentCache } = await import('@/lib/agent-cache-system')
    resolveRecord.mockResolvedValueOnce({
      row: null,
      agent: { id: galleryAgent.id, consciousness: { monicaConstant: 3 } },
    })
    const response = await POST(
      new NextRequest('http://localhost/api/gallery-group-chat', {
        method: 'POST',
        body: JSON.stringify({
          message: 'hello',
          agents: [{ ...galleryAgent, monicaConstant: 10000 }],
        }),
      })
    )
    expect(response.status).toBe(200)
    expect(consciousnessPersistence.logInteraction).toHaveBeenCalledWith(
      expect.objectContaining({
        agentId: galleryAgent.id,
        powerGained: 6.5,
        elementalResonance: 0.5,
      })
    )
    expect(agentCache.cacheResponse).toHaveBeenCalledWith(
      galleryAgent.id,
      'hello',
      expect.any(String),
      expect.any(Number),
      undefined,
      0.5
    )
  })
})
