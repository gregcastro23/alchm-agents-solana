import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSavedCharts } from '@/hooks/useSavedCharts'

const STORAGE_KEY = 'planetary-agents-saved-charts'
const saved = {
  id: 'original',
  name: 'Original chart',
  birthDate: '1990-01-01',
  birthTime: '',
  birthPlace: 'Example',
  chartType: 'birth',
  createdAt: '2026-12-20T00:00:00Z',
  planets: { sun: { sign: 'Aries', degree: '12.5', house: '1' } },
}

describe('saved chart storage and import boundaries', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('loads previously stored numeric form strings as numbers', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([saved]))
    const { result } = renderHook(() => useSavedCharts())
    await waitFor(() => expect(result.current.savedCharts).toHaveLength(1))
    expect(result.current.savedCharts[0].planets.sun).toEqual({
      sign: 'Aries',
      degree: 12.5,
      house: 1,
    })
  })

  it('does not replace a corrupt stored payload', async () => {
    const corrupt = JSON.stringify({ invalid: 'chart list' })
    localStorage.setItem(STORAGE_KEY, corrupt)
    const { result } = renderHook(() => useSavedCharts())
    await waitFor(() => expect(result.current.isStorage).toBe(true))
    expect(result.current.savedCharts).toEqual([])
    expect(localStorage.getItem(STORAGE_KEY)).toBe(corrupt)
  })

  it('rejects malformed imported charts atomically and preserves the existing chart', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([saved]))
    const { result } = renderHook(() => useSavedCharts())
    await waitFor(() => expect(result.current.savedCharts).toHaveLength(1))
    act(() => {
      expect(
        result.current.importCharts(
          JSON.stringify([
            { ...saved, id: 'valid' },
            {
              ...saved,
              id: 'invalid',
              planets: { sun: { sign: 'Aries', degree: false, house: 1 } },
            },
          ])
        )
      ).toBe(false)
    })
    expect(result.current.savedCharts.map(chart => chart.id)).toEqual(['original'])
  })
})
