import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AgentRecommendationsWidget } from '@/components/agents/agent-recommendations-widget'

const recommendation = {
  agentId: 'rumi',
  name: 'Rumi',
  compatibilityScore: 0,
  reasons: ['Shared focus'],
  evolutionPotential: 0,
  elementalAlignment: 0,
  interactionCount: 0,
  currentLevel: 'copper',
  totalPower: 0,
  lastInteraction: null,
}

afterEach(() => vi.unstubAllGlobals())

describe('recommendations widget response boundary', () => {
  it.each([
    null,
    { success: true },
    { success: true, recommendations: [null] },
    { success: true, recommendations: [{ ...recommendation, reasons: null }] },
    { success: true, recommendations: [{ ...recommendation, compatibilityScore: 2 }] },
    { success: true, recommendations: [{ ...recommendation, agentId: '../private' }] },
  ])('shows unavailable data instead of invalid cards for %j', async payload => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(payload)))
    render(<AgentRecommendationsWidget />)
    expect(
      await screen.findByText('Recommendations are unavailable - please try again')
    ).toBeTruthy()
    expect(screen.queryByText('Rumi')).toBeNull()
  })
  it('renders real zero values and the chat link, and clears stale data on refresh failure', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ success: true, recommendations: [recommendation] }))
      .mockResolvedValueOnce(Response.json({ success: true, recommendations: null }))
    vi.stubGlobal('fetch', fetchMock)
    render(<AgentRecommendationsWidget />)
    expect(await screen.findByText('Rumi')).toBeTruthy()
    expect(screen.getByText('0% Moderate')).toBeTruthy()
    expect(screen.getByText('copper • 0 power')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Start Chat' }).getAttribute('href')).toBe(
      '/gallery/chat/rumi'
    )
    fireEvent.click(screen.getAllByRole('button')[0])
    expect(
      await screen.findByText('Recommendations are unavailable - please try again')
    ).toBeTruthy()
    expect(screen.queryByText('Rumi')).toBeNull()
  })
  it('preserves the server birth chart guidance', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ success: false, error: 'Birth chart required' }, { status: 400 })
        )
    )
    render(<AgentRecommendationsWidget />)
    expect(await screen.findByText('Birth chart required')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Complete Birth Chart' })).toBeTruthy()
  })
})
