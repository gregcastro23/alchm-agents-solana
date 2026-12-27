import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/spacetime/hooks/usePentaclesWarState', () => ({
  usePentaclesWarState: () => ({
    zones: [],
    agents: [],
    players: [],
    meleeTables: [],
    battles: [],
    myMeleeHand: [],
    status: 'disconnected',
    isLive: false,
    error: null,
  }),
}))
vi.mock('@/app/(app)/pentacles/connect/ConnectNav', () => ({ default: () => null }))
vi.mock('@/components/vessel/pentacle-rating-display', () => ({ VesselRatingRibbon: () => null }))
vi.mock('@/components/war/WarTableSquadSimulator', () => ({ WarTableSquadSimulator: () => null }))

import PentaclesWarClient from '@/app/(app)/pentacles/war/pentacles-war-client'

const run = {
  runId: 'sweep-1',
  startedAt: '2026-12-27T01:00:00Z',
  finishedAt: '2026-12-27T01:00:00Z',
  dryRun: true,
  rosterSeen: 7,
  executed: 0,
  skipped: 0,
  failed: 0,
  errors: [],
  intents: [
    {
      intentId: 'intent-1',
      agentKey: 'mars',
      action: 'word_cast',
      rationale: 'Legal word',
      score: 1,
    },
  ],
}
const status = {
  enabled: true,
  active: true,
  paused: false,
  dryRun: true,
  writable: true,
  distributedLock: true,
  intervalMs: 10000,
  lastRun: run,
}
const goodStatus = () => Response.json({ success: true, scheduler: status })

describe('Pentacles War operator response boundaries', () => {
  const fetchMock = vi.fn()
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('renders a validated scheduler and its intents', async () => {
    fetchMock.mockResolvedValueOnce(goodStatus())
    render(<PentaclesWarClient />)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Pause' })).toBeEnabled())
    expect(screen.getByText('Legal word')).toBeVisible()
    expect(screen.getByText('Redis')).toBeVisible()
  })

  it.each([
    () =>
      Response.json({ success: true, scheduler: { ...status, paused: 'false', lastRun: null } }),
    () =>
      Response.json({
        success: true,
        scheduler: {
          ...status,
          lastRun: { ...run, intents: [{ ...run.intents[0], action: false }] },
        },
      }),
    () => Response.json({ success: false, error: 'Controller unavailable', scheduler: status }),
    () => new Response('not JSON', { status: 200 }),
  ])('disables operator controls when a scheduler response is invalid', async bad => {
    fetchMock.mockResolvedValueOnce(bad())
    render(<PentaclesWarClient />)
    await waitFor(() => expect(screen.getByText(/Operator controls:/)).toBeVisible())
    expect(screen.getByRole('button', { name: 'Preview' })).toBeDisabled()
    expect(screen.getByText('UNAVAILABLE')).toBeVisible()
    expect(screen.queryByText('ARMED')).toBeNull()
  })

  it('applies a valid control acknowledgement and refreshes the displayed scheduler', async () => {
    const pausedStatus = () =>
      Response.json({ success: true, scheduler: { ...status, paused: true } })
    fetchMock
      .mockResolvedValueOnce(goodStatus())
      .mockResolvedValueOnce(pausedStatus())
      .mockResolvedValueOnce(pausedStatus())
    render(<PentaclesWarClient />)
    const pause = screen.getByRole('button', { name: 'Pause' })
    await waitFor(() => expect(pause).toBeEnabled())
    fireEvent.click(pause)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Resume' })).toBeEnabled())
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ action: 'control', paused: true })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('rejects an incomplete control acknowledgement and disables stale controls', async () => {
    fetchMock
      .mockResolvedValueOnce(goodStatus())
      .mockResolvedValueOnce(Response.json({ success: true }))
    render(<PentaclesWarClient />)
    const pause = screen.getByRole('button', { name: 'Pause' })
    await waitFor(() => expect(pause).toBeEnabled())
    fireEvent.click(pause)
    await waitFor(() => expect(screen.getByText(/Operator controls:/)).toBeVisible())
    expect(screen.getByRole('button', { name: 'Preview' })).toBeDisabled()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['Preview', 'preview', { success: true, result: run }],
    ['Sweep now', 'evaluate', { success: true, acquired: false, result: null }],
  ])('accepts a valid %s acknowledgement and refreshes status', async (label, action, ack) => {
    fetchMock
      .mockResolvedValueOnce(goodStatus())
      .mockResolvedValueOnce(Response.json(ack))
      .mockResolvedValueOnce(goodStatus())
    render(<PentaclesWarClient />)
    const button = screen.getByRole('button', { name: String(label) })
    await waitFor(() => expect(button).toBeEnabled())
    fireEvent.click(button)
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ action })
    await waitFor(() => expect(button).toBeEnabled())
    expect(screen.queryByText(/Operator controls:/)).toBeNull()
  })
})
