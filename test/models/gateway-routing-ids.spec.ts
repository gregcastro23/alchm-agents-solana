// @vitest-environment node
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  gatewayEnabled: true,
  generateText: vi.fn(),
  groq: vi.fn((id: string) => ({ provider: 'groq', id })),
  google: vi.fn((id: string) => ({ provider: 'google', id })),
  openai: vi.fn((id: string) => ({ provider: 'openai', id })),
  anthropic: vi.fn((id: string) => ({ provider: 'anthropic', id })),
  openrouter: vi.fn((id: string) => ({ provider: 'openrouter', id })),
}))

vi.mock('ai', () => ({
  generateText: mocks.generateText,
  generateObject: vi.fn(),
}))

vi.mock('@/lib/models/gateway', () => ({
  GATEWAY_BASE_URL: 'https://ai-gateway.vercel.sh/v1',
  get isGatewayEnabled() {
    return mocks.gatewayEnabled
  },
  gatewayGroq: mocks.groq,
  gatewayGoogle: mocks.google,
  gatewayOpenAI: mocks.openai,
  gatewayAnthropic: mocks.anthropic,
  gatewayOpenRouter: mocks.openrouter,
}))

vi.mock('@/app/api/secure-config', () => ({
  verifyApiKeys: () => true,
}))

vi.mock('@/lib/galileo-agent-logger', () => ({
  logAgentConversation: vi.fn().mockResolvedValue(undefined),
  createConversationContext: vi.fn(() => ({
    sessionId: 'test-session',
    sessionName: 'multi-agent-council',
    startTime: 0,
    planet: 'Council',
    sign: 'Multiple',
    degree: 'Various',
    conversationCount: 1,
  })),
}))

vi.mock('@/lib/consciousness-persistence', () => ({
  consciousnessPersistence: {
    logInteraction: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/lib/auth-helpers', () => ({
  getCurrentUser: vi.fn().mockResolvedValue(null),
  getUserIdFromRequest: vi.fn().mockResolvedValue(null),
}))

vi.mock('@/lib/backend', () => ({
  backend: {
    alchemy: {
      defaultQuantities: vi.fn().mockResolvedValue({ kinetic_val: 0 }),
    },
  },
  getAlchemicalQuantitiesLegacy: vi.fn().mockResolvedValue(null),
}))

import { GET as getAiGateway } from '@/app/api/ai-gateway/route'
import { POST as postMultiAgent } from '@/app/api/multi-agent/route'
import { chooseWordMove } from '@/lib/agents/duel/word-duel'
import { chooseJingMove } from '@/lib/agents/duel/jing-move'

describe('Gateway model IDs and AI SDK v5 maxOutputTokens (SITE-1)', () => {
  const consoleSpies: Array<{ mockRestore: () => void }> = []

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.gatewayEnabled = true
    consoleSpies.push(
      vi.spyOn(console, 'warn').mockImplementation(() => {}),
      vi.spyOn(console, 'error').mockImplementation(() => {}),
      vi.spyOn(console, 'log').mockImplementation(() => {})
    )
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    for (const spy of consoleSpies.splice(0)) {
      spy.mockRestore()
    }
  })

  it('GET /api/ai-gateway emits live Gateway catalog IDs when gateway is enabled', async () => {
    mocks.gatewayEnabled = true
    const res = await getAiGateway()
    expect(res.status).toBe(200)
    const json = await res.json()

    expect(json.routingTable).toEqual({
      powerful: {
        anthropic: 'anthropic/claude-opus-4.7',
        openai: 'openai/gpt-4o',
        google: 'google/gemini-2.5-flash',
        groq: 'meta/llama-3.3-70b',
      },
      default: {
        anthropic: 'anthropic/claude-sonnet-4.6',
        openai: 'openai/gpt-4o-mini',
        google: 'google/gemini-2.5-flash',
        groq: 'meta/llama-3.3-70b',
      },
      fast: {
        anthropic: 'anthropic/claude-haiku-4.5',
        openai: 'openai/gpt-4o-mini',
        google: 'google/gemini-2.5-flash-lite',
        groq: 'meta/llama-3.1-8b',
      },
    })

    const serialized = JSON.stringify(json.routingTable)
    expect(serialized).not.toContain('groq/')
    expect(serialized).not.toContain('gemini-2.0')
    expect(serialized).not.toContain('claude-opus-4-7')
  })

  it('GET /api/ai-gateway emits native provider IDs when gateway is disabled', async () => {
    mocks.gatewayEnabled = false
    const res = await getAiGateway()
    const json = await res.json()

    expect(json.routingTable.powerful.groq).toBe('llama-3.3-70b-versatile')
    expect(json.routingTable.default.google).toBe('gemini-2.0-flash')
    expect(json.routingTable.fast.anthropic).toBe('claude-haiku-4-5-20251001')
  })

  it('word-duel uses meta/llama-3.3-70b and google/gemini-2.5-flash under Gateway', async () => {
    mocks.gatewayEnabled = true
    mocks.generateText.mockRejectedValueOnce(new Error('groq unavailable')).mockResolvedValueOnce({
      text: JSON.stringify({ word: 'STAR', rationale: 'Light aligns cleanly.' }),
    })

    const move = await chooseWordMove({
      planet: 'Mercury',
      rack: 'STARXYZ',
      candidates: ['STAR'],
    })

    expect(move.word).toBe('STAR')
    expect(mocks.groq).toHaveBeenCalledWith('meta/llama-3.3-70b')
    expect(mocks.google).toHaveBeenCalledWith('google/gemini-2.5-flash')
  })

  it('jing-move uses meta/llama-3.3-70b and google/gemini-2.5-flash under Gateway', async () => {
    mocks.gatewayEnabled = true
    mocks.generateText
      .mockRejectedValueOnce(new Error('groq unavailable'))
      .mockResolvedValueOnce({ text: 'Vacuum clears the blaze.' })

    const move = await chooseJingMove('Saturn', 'Meltdown', 'greg-castro-1991')

    expect(move.move).toBe('Vacuum')
    expect(move.voice).toBe('Vacuum clears the blaze.')
    expect(mocks.groq).toHaveBeenCalledWith('meta/llama-3.3-70b')
    expect(mocks.google).toHaveBeenCalledWith('google/gemini-2.5-flash')
  })

  it.each([
    { agents: [null], question: 'Read the sky' },
    {
      agents: [{ planet: 'Mars', sign: { sign: 'Aries' }, degree: '10' }],
      question: 'Read the sky',
    },
    { agents: [{ planet: 'Mars', sign: 'Aries', degree: 'NaN' }], question: 'Read the sky' },
    {
      agents: [{ planet: 'Mars', sign: 'Aries', degree: '10' }],
      question: 'Read the sky',
      sessionId: {},
    },
    {
      agents: [{ planet: 'Mars', sign: 'Aries', degree: '10' }],
      question: 'Read the sky',
      partnerAgentIds: [false],
    },
  ])('rejects an invalid council request before model calls (%j)', async body => {
    const response = await postMultiAgent(
      new NextRequest('http://localhost/api/multi-agent', {
        method: 'POST',
        body: JSON.stringify(body),
      })
    )
    expect(response.status).toBe(400)
    expect(mocks.generateText).not.toHaveBeenCalled()
  })

  it('rejects malformed council JSON before model calls', async () => {
    const response = await postMultiAgent(
      new NextRequest('http://localhost/api/multi-agent', {
        method: 'POST',
        body: '{',
      })
    )
    expect(response.status).toBe(400)
    expect(mocks.generateText).not.toHaveBeenCalled()
  })

  it('POST /api/multi-agent passes maxOutputTokens (never maxTokens) across provider fallback', async () => {
    mocks.gatewayEnabled = true
    mocks.generateText
      .mockRejectedValueOnce(new Error('openai down'))
      .mockRejectedValueOnce(new Error('groq down'))
      .mockResolvedValueOnce({ text: 'Mars speaks through fire.' })

    const req = new NextRequest('http://localhost:3000/api/multi-agent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agents: [{ planet: 'Mars', sign: 'Aries', degree: '10' }],
        question: 'How should we act today?',
        sessionId: null,
      }),
    })

    const res = await postMultiAgent(req)
    expect(res.status).toBe(200)
    expect(mocks.generateText).toHaveBeenCalledTimes(3)

    for (const [callArgs] of mocks.generateText.mock.calls) {
      expect(callArgs.maxOutputTokens).toBe(300)
      expect('maxTokens' in callArgs).toBe(false)
    }
    expect(mocks.openai).toHaveBeenCalledWith('openai/gpt-4o-mini')
    expect(mocks.groq).toHaveBeenCalledWith('meta/llama-3.3-70b')
    expect(mocks.google).toHaveBeenCalledWith('google/gemini-2.5-flash')
  })
})
