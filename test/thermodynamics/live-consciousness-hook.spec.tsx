import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { formatMCChange, useLiveConsciousness } from '@/hooks/useLiveConsciousness'

const request = (name: string, birthDate = '1856-07-09') => ({
  name,
  birthDate,
  birthTime: '22:59',
})
const axes = { spirit: 1, essence: 2, matter: 3, substance: 4, aNumber: 10 }
const computed = {
  birthMC: 0,
  liveMC: 1.25,
  mcChange: 1.25,
  mcPercentChange: null,
  birthKalchm: axes,
  liveKalchm: axes,
  consciousnessLevel: 'Dormant',
  liveConsciousnessLevel: 'Active',
  dominantTransitEffect: 'spirit_enhancement',
  timestamp: '2026-12-22T12:00:00Z',
  interpretations: {
    mcChange: 'Increased',
    transitInfluence: 'Spirit enhancement',
    cosmicWeather: 'Computed',
  },
}

describe('live consciousness batch hook', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockImplementation(async (_url, init) => {
      const { agents } = JSON.parse(init.body) as { agents: ReturnType<typeof request>[] }
      return Response.json({
        success: true,
        data: {
          results: Object.fromEntries(
            agents.map(agent => [
              agent.name,
              agent.name === 'Undated' ? { error: 'Birth date unknown' } : computed,
            ])
          ),
        },
      })
    })
  })

  afterEach(() => vi.unstubAllGlobals())

  it('requests a changed birth instant even when the display name stays the same', async () => {
    const { result, rerender } = renderHook(
      ({ birthDate }) =>
        useLiveConsciousness(undefined, {
          agents: [request('Tesla', birthDate)],
          autoRefresh: false,
        }),
      { initialProps: { birthDate: '1856-07-09' } }
    )
    await waitFor(() => expect(result.current.multiAgentData?.Tesla?.liveMC).toBe(1.25))
    rerender({ birthDate: '1856-07-10' })
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).agents[0].birthDate).toBe('1856-07-10')
  })

  it('splits large requests and keeps uncomputed rows absent', async () => {
    const agents = Array.from({ length: 100 }, (_, i) => request(`Agent ${i}`))
    agents.push(request('Undated'))
    const { result } = renderHook(() =>
      useLiveConsciousness(undefined, { agents, autoRefresh: false })
    )
    await waitFor(() => expect(Object.keys(result.current.multiAgentData ?? {})).toHaveLength(100))
    expect(fetchMock.mock.calls.map(call => JSON.parse(call[1].body).agents.length)).toEqual([
      100, 1,
    ])
    expect(result.current.multiAgentData).not.toHaveProperty('Undated')
    expect(formatMCChange(1.25, null).text).toBe('+1.250')
  })
})
