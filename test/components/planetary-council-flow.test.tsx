import React from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PlanetaryWisdomChat } from '@/components/misc/planetary-wisdom-chat'
import { HistoricalCouncilChat } from '@/components/misc/historical-council-chat'
import { usePlanetaryPositions } from '@/hooks/usePlanetaryPositions'
import { HISTORICAL_AGENTS } from '@/lib/agents/historical'
import { HISTORICAL_COUNCIL_PRESETS, PLANETARY_COUNCIL_PRESETS } from '@/lib/council-presets'
import type { ChatSession } from '@/lib/unified-agent-types'

vi.mock('@/hooks/usePlanetaryPositions', () => ({ usePlanetaryPositions: vi.fn() }))
const sky = {
  planetaryPositions: [{ planet: 'Sun', sign: 'Aries', degree: 12, retrograde: false }],
  loading: false,
  error: null,
  timestamp: '2026-12-08T12:00:00Z',
  refresh: vi.fn(),
}

beforeEach(() => {
  vi.mocked(usePlanetaryPositions).mockReset()
  vi.mocked(usePlanetaryPositions).mockReturnValue(sky as any)
  sky.refresh.mockClear()
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('planetary council entry and sync', () => {
  it('does not mount or fetch sky data while closed', () => {
    render(<PlanetaryWisdomChat isOpen={false} onClose={() => {}} />)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(usePlanetaryPositions).not.toHaveBeenCalled()
  })

  it('closes the picker with Escape and reopens with a fresh selection', () => {
    const onClose = vi.fn()
    const { rerender } = render(<PlanetaryWisdomChat isOpen onClose={onClose} />)
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Select Planetary Council' }), {
      key: 'Escape',
    })
    expect(onClose).toHaveBeenCalledOnce()
    rerender(<PlanetaryWisdomChat isOpen={false} onClose={onClose} />)
    expect(screen.queryByRole('dialog')).toBeNull()
    rerender(<PlanetaryWisdomChat isOpen onClose={onClose} />)
    expect(screen.getByRole('dialog', { name: 'Select Planetary Council' })).toBeVisible()
  })

  it('opens a preset from the keyboard with its coordinator role', () => {
    const preset = PLANETARY_COUNCIL_PRESETS.find(preset => preset.includeMonica)!
    render(<PlanetaryWisdomChat isOpen onClose={() => {}} />)
    fireEvent.keyDown(screen.getByRole('button', { name: `Open ${preset.name}` }), { key: 'Enter' })
    expect(screen.getByRole('dialog', { name: 'Celestial Council' })).toBeVisible()
    expect(screen.getByRole('checkbox', { name: 'Include Monica' })).toBeChecked()
    expect(screen.getByRole('combobox', { name: "Monica's role" })).toHaveValue(preset.monicaRole)
  })

  it('refreshes real sky data and updates conversation agents without a render loop', async () => {
    const onSessionUpdate = vi.fn<(session: ChatSession) => void>()
    const props = { isOpen: true, onClose: () => {}, onSessionUpdate, enableAutoSync: false }
    const { rerender } = render(<PlanetaryWisdomChat {...props} />)
    fireEvent.keyDown(screen.getByRole('button', { name: 'Create Custom Council' }), {
      key: 'Enter',
    })
    expect(usePlanetaryPositions).toHaveBeenLastCalledWith({ refreshInterval: 0 })
    fireEvent.click(screen.getByRole('button', { name: 'Show agent selection' }))
    fireEvent.click(screen.getByRole('button', { name: /^Remove Moon/ }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Search council agents' }), {
      target: { value: 'Pluto' },
    })
    fireEvent.keyDown(screen.getByRole('button', { name: /^Select Pluto/ }), { key: 'Enter' })
    fireEvent.click(screen.getByRole('button', { name: 'Refresh sky positions' }))
    expect(sky.refresh).toHaveBeenCalledOnce()
    vi.mocked(usePlanetaryPositions).mockReturnValue({
      ...sky,
      planetaryPositions: [{ ...sky.planetaryPositions[0], sign: 'Taurus', degree: 2 }],
    } as any)
    rerender(<PlanetaryWisdomChat {...props} />)
    await waitFor(() => {
      const sun = onSessionUpdate.mock.calls
        .at(-1)![0]
        .agents.find(agent => agent.planetaryData?.planet === 'Sun')
      expect(sun?.planetaryData?.sign).toBe('Taurus')
      const planets = onSessionUpdate.mock.calls
        .at(-1)![0]
        .agents.map(agent => agent.planetaryData?.planet)
      expect(planets).toContain('Pluto')
      expect(planets).not.toContain('Moon')
    })
    fireEvent.click(screen.getByRole('switch', { name: 'Live sky sync' }))
    expect(usePlanetaryPositions).toHaveBeenLastCalledWith({ refreshInterval: 60000 })
    expect(onSessionUpdate.mock.calls.length).toBeLessThan(20)
  })

  it('uses the configured coordinator for historical presets too', () => {
    const preset = HISTORICAL_COUNCIL_PRESETS.find(preset => preset.includeMonica)!
    render(
      <HistoricalCouncilChat
        isOpen
        onClose={() => {}}
        historicalAgents={HISTORICAL_AGENTS}
        initialCouncil={preset.id}
      />
    )
    expect(screen.getByRole('checkbox', { name: 'Include Monica' })).toBeChecked()
    expect(screen.getByRole('combobox', { name: "Monica's role" })).toHaveValue(preset.monicaRole)
  })
})
