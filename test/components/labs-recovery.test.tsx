import React from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { LabsAnalytics } from '@/components/alchemy/LabsAnalytics'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
const response = (body: unknown, ok = true) => Promise.resolve({ ok, json: async () => body })

it('shows loading before data arrives instead of claiming that the league is between seasons', () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise(() => {}))
  )
  render(<LabsAnalytics />)
  expect(screen.getByText('Loading league standings…')).toBeTruthy()
  expect(screen.getByText('Loading consciousness readings…')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Refresh analytics' })).toBeDisabled()
  expect(screen.queryByText('The league rests between seasons.')).toBeNull()
})

it('keeps league data visible when the independent trajectory request fails', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url.includes('/trajectory')) return response({ success: false }, false)
      if (url.includes('/rating')) return response({ ovr: 85, archetype: { title: 'Strategist' } })
      return response({
        success: true,
        available: true,
        aggregates: { totalMatches: 2, last24h: 1 },
        standings: [
          {
            rank: 1,
            agentId: 'plato',
            name: 'Plato',
            elo: 1200,
            played: 2,
            won: 1,
            lost: 1,
            tied: 0,
          },
        ],
      })
    })
  )
  render(<LabsAnalytics />)
  expect(await screen.findByRole('link', { name: 'Plato' })).toHaveAttribute('href', '/agent/plato')
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Consciousness readings could not be loaded'
  )
  expect(screen.getByRole('button', { name: 'Retry readings' })).toBeEnabled()
})

it('distinguishes unavailable standings from an empty league and recovers on retry', async () => {
  let leagueRequests = 0
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url.includes('/trajectory')) return response({ success: true, points: [], totals: null })
      leagueRequests++
      return response(
        leagueRequests === 1
          ? { success: true, available: false }
          : {
              success: true,
              available: true,
              standings: [],
              aggregates: { totalMatches: 0, last24h: 0 },
            }
      )
    })
  )
  render(<LabsAnalytics />)
  expect(await screen.findByText(/League standings are not available right now/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Retry league' }))
  await waitFor(() =>
    expect(screen.getByText('No league matches have been recorded yet.')).toBeTruthy()
  )
  expect(screen.queryByText(/League standings are not available right now/)).toBeNull()
  expect(screen.getByRole('link', { name: 'Explore Word & Jing Moves' })).toHaveAttribute(
    'href',
    '/arena?view=clash'
  )
})
