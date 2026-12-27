// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const generateText = vi.hoisted(() => vi.fn())
vi.mock('ai', () => ({ generateText }))
vi.mock('@ai-sdk/openai', () => ({ openai: vi.fn() }))

import { POST } from '@/app/api/chart-interpreter/route'
import { requestChartInterpretation } from '@/lib/astrology/chart-interpretation-client'

const chartData = {
  name: 'Example chart',
  birthDate: '1990-01-01',
  birthTime: '',
  birthPlace: '',
  chartType: 'birth',
  planets: { sun: { sign: 'Aries', degree: '12.5', house: '1' } },
}

const submit = (body: unknown) =>
  POST(
    new Request('http://localhost/api/chart-interpreter', {
      method: 'POST',
      body: JSON.stringify(body),
    })
  )

describe('chart interpreter API boundaries', () => {
  beforeEach(() => {
    generateText.mockReset()
    generateText.mockResolvedValue({ text: 'An interpretation.' })
  })
  afterEach(() => vi.restoreAllMocks())

  it.each([
    {},
    { chartData: 'not a chart' },
    { chartData: { planets: {} } },
    { chartData: { planets: { sun: { sign: 'Aries', degree: 'invalid', house: 1 } } } },
    { chartData: { planets: { sun: { sign: 'unknown', degree: 12, house: 1 } } } },
    { chartData: { planets: { sun: { sign: 'Aries', degree: 12, house: 99 } } } },
  ])('rejects invalid chart data before requesting an interpretation (%j)', async body => {
    const response = await submit(body)
    expect(response.status).toBe(400)
    expect(generateText).not.toHaveBeenCalled()
  })

  it('rejects malformed request JSON', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const response = await POST(
      new Request('http://localhost/api/chart-interpreter', {
        method: 'POST',
        body: '{',
      })
    )
    expect(response.status).toBe(400)
    expect(generateText).not.toHaveBeenCalled()
  })

  it('accepts numeric form strings and sends normalized planet placements', async () => {
    const response = await submit({ chartData })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ interpretation: 'An interpretation.' })
    expect(generateText).toHaveBeenCalledTimes(1)
    expect(generateText.mock.calls[0][0].prompt).toContain('"degree":12.5,"house":1')
  })
})

describe('chart interpretation client response boundaries', () => {
  const fetchMock = vi.fn()
  const input = {
    agents: [{ planet: 'Sun', sign: 'Aries', degree: '12.5' }],
    question: 'Interpret this chart',
    sessionId: 'chart-test',
    chartData: {
      name: 'Example',
      birthDate: '1990-01-01',
      birthTime: '',
      birthPlace: '',
      chartType: 'birth' as const,
      planets: { sun: { sign: 'Aries', degree: 12.5, house: 1 } },
    },
  }

  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('renders a valid council response without requesting the fallback', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        responses: [{ agent: 'Sun', response: 'A bright placement.' }],
        sessionId: 'chart-test',
      })
    )
    expect(await requestChartInterpretation(input)).toBe('**Sun**: A bright placement.')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it.each([
    () => Response.json({ responses: { agent: 'Sun', response: 'bad' } }),
    () => Response.json({ responses: [{ agent: 'Sun', response: { text: 'bad' } }] }),
    () => Response.json({ responses: [] }),
    () => new Response('not JSON', { status: 200 }),
  ])('falls back when the council response is malformed', async invalid => {
    fetchMock
      .mockResolvedValueOnce(invalid())
      .mockResolvedValueOnce(Response.json({ interpretation: 'Fallback interpretation.' }))
    expect(await requestChartInterpretation(input)).toBe('Fallback interpretation.')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[1][0]).toBe('/api/chart-interpreter')
  })

  it('rejects an invalid interpretation shape rather than returning an object to render', async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({ error: 'Council unavailable' }, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ interpretation: { message: 'bad' } }))
    expect(await requestChartInterpretation(input)).toBe('Error: Council unavailable')
  })

  it('does not display an error response as a successful interpretation', async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({ error: 'Council unavailable' }, { status: 503 }))
      .mockResolvedValueOnce(
        Response.json({ interpretation: 'bad', error: 'Fallback failed' }, { status: 500 })
      )
    expect(await requestChartInterpretation(input)).toBe('Error: Fallback failed')
  })
})
