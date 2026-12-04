/** @vitest-environment node */
import { beforeEach, describe, expect, it } from 'vitest'
import { NextRequest } from 'next/server'
import { POST } from '@/app/api/agents/council-solar-return/question/route'
import { containsForbiddenTelemetry } from '@/lib/agents/council/council-schema'
import { __resetRateLimitStore } from '@/lib/security/rate-limit'

describe('Solar Return Question Chat Route (/api/agents/council-solar-return/question)', () => {
  beforeEach(() => {
    __resetRateLimitStore()
  })

  it('rejects empty or invalid question payloads with 400', async () => {
    const req = new NextRequest('http://localhost:3000/api/agents/council-solar-return/question', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: '   ' }),
    })
    const res = await POST(req)
    expect(res.status).toBe(400)
  })

  it('returns 3 placement-grounded turns even when no LLM keys are configured', async () => {
    const req = new NextRequest('http://localhost:3000/api/agents/council-solar-return/question', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.10' },
      body: JSON.stringify({
        date: '2026-10-27',
        yearsAgo: 1,
        question: 'How does my shifted Moon affect my daily rhythm?',
      }),
    })

    const res = await POST(req)
    expect(res.status).toBe(200)
    const json = await res.json()

    expect(json.editionId).toContain('solar-return-council-v2:2026-10-27')
    expect(json.turns).toHaveLength(3)
    expect(json.turns[0].speakerKey).toBe('moon')
    expect(json.turns[1].role).toBe('planetary-reading')
    expect(json.turns[2].speakerKey).toBe('gregory')
    expect(json.turns[2].role).toBe('closing')

    for (const turn of json.turns) {
      expect(containsForbiddenTelemetry(turn.text)).toBe(false)
      expect(containsForbiddenTelemetry(turn.newClaim)).toBe(false)
      expect(turn.text.length).toBeGreaterThanOrEqual(80)
    }
  })

  it('honors explicit targetDelegate routing and multi-year cycle horizons', async () => {
    const req = new NextRequest('http://localhost:3000/api/agents/council-solar-return/question', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.11' },
      body: JSON.stringify({
        date: '2026-10-27',
        yearsAgo: 12,
        targetDelegate: 'saturn',
        question: 'What long-term boundaries matter most right now?',
      }),
    })

    const res = await POST(req)
    expect(res.status).toBe(200)
    const json = await res.json()

    expect(json.editionId).toContain(':y-12')
    expect(json.turns[0].speakerKey).toBe('saturn')
    expect(json.turns[0].placementContext).toBeDefined()
    expect(json.turns[2].text).toMatch(/twelve years|Jovian/i)
  })
})
