import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }))
vi.mock('@/components/vessel/pentacle-rating-display', () => ({ VesselRatingRibbon: () => null }))
import YieldHub from '@/app/(app)/yield/YieldHub'

const balances = { spirit: 0, essence: 15, matter: 30, substance: 4 }
const account = {
  site: 'agents',
  label: 'Alchm Agents',
  homeUrl: 'https://agents.alchm.kitchen',
  balances,
  canClaimDaily: true,
  streak: 0,
  lastDailyClaimAt: null,
  status: 'linked',
}
const session = {
  mode: 'authenticated',
  userId: 'owner',
  apiKey: null,
  balances,
  accounts: [
    account,
    { ...account, site: 'kitchen', label: 'Alchm Kitchen', homeUrl: 'https://alchm.kitchen' },
  ],
}
const user = { id: 'owner', name: 'Owner', email: 'owner@example.com' }
const goodSession = () => Response.json(session)
const claimLabel = 'Claim Daily Yield — Alchm Agents'

describe('YieldHub response boundary', () => {
  const fetchMock = vi.fn()
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('renders real zero balances and enables valid claim controls', async () => {
    fetchMock.mockResolvedValueOnce(goodSession())
    render(<YieldHub user={user} />)
    await waitFor(() => expect(screen.getByRole('button', { name: claimLabel })).toBeEnabled())
    expect(
      screen.getAllByRole('group', { name: 'Spirit (Sp) ESMS Token balance: 0.00' })
    ).toHaveLength(2)
  })

  it.each([
    { ...session, mode: 'unexpected' },
    {
      ...session,
      mode: 'local-dev',
      accounts: session.accounts.map(account => ({
        ...account,
        status: 'local-dev',
        canClaimDaily: false,
      })),
    },
    { ...session, accounts: [{ ...account, canClaimDaily: 'false' }] },
    { ...session, accounts: [{ ...account, balances: { ...balances, matter: '10' } }] },
    { ...session, accounts: [{ ...account, homeUrl: 'javascript:alert(1)' }] },
    { ...session, accounts: [account, account] },
    { ...session, userId: 'other-user' },
  ])('does not show claimable balances on malformed or mismatched responses', async data => {
    fetchMock.mockResolvedValueOnce(Response.json(data))
    render(<YieldHub user={user} />)
    await waitFor(() =>
      expect(
        screen.getByText('Unable to load alchemical balances. Try again in a moment.')
      ).toBeVisible()
    )
    expect(screen.queryByRole('button', { name: claimLabel })).toBeNull()
    expect(screen.getByRole('button', { name: 'Approve & Link Desktop' })).toBeDisabled()
  })

  it('clears stale balances and disables actions after a failed refresh', async () => {
    fetchMock
      .mockResolvedValueOnce(goodSession())
      .mockResolvedValueOnce(Response.json({ error: 'Unavailable' }, { status: 503 }))
    render(<YieldHub user={user} />)
    await waitFor(() => expect(screen.getByRole('button', { name: claimLabel })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    await waitFor(() => expect(screen.getByText('session 503')).toBeVisible())
    expect(screen.queryByRole('button', { name: claimLabel })).toBeNull()
    expect(screen.getByRole('button', { name: 'Approve & Link Desktop' })).toBeDisabled()
  })

  it.each([
    { success: true },
    { success: true, site: 'agents', distribution: { spirit: 3, essence: 3, matter: 3 } },
    {
      success: false,
      site: 'agents',
      distribution: { spirit: 3, essence: 3, matter: 3, substance: 3 },
    },
    {
      success: true,
      site: 'kitchen',
      distribution: { spirit: 3, essence: 3, matter: 3, substance: 3 },
    },
  ])('rejects incomplete or mismatched claim acknowledgements', async data => {
    fetchMock
      .mockResolvedValueOnce(goodSession())
      .mockResolvedValueOnce(Response.json(data))
      .mockResolvedValueOnce(goodSession())
    render(<YieldHub user={user} />)
    await waitFor(() => expect(screen.getByRole('button', { name: claimLabel })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: claimLabel }))
    await waitFor(() =>
      expect(screen.getByText('Daily ESMS Yield claim response was invalid.')).toBeVisible()
    )
    expect(screen.queryByText(/Yield harvested \(12\.00 ESMS\)/)).toBeNull()
  })

  it('preserves the claim cooldown response and refreshes the session', async () => {
    fetchMock
      .mockResolvedValueOnce(goodSession())
      .mockResolvedValueOnce(Response.json({ error: 'Cooldown active' }, { status: 409 }))
      .mockResolvedValueOnce(goodSession())
    render(<YieldHub user={user} />)
    await waitFor(() => expect(screen.getByRole('button', { name: claimLabel })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: claimLabel }))
    await waitFor(() =>
      expect(screen.getByText(/Daily ESMS yield already harvested for Alchm Agents/)).toBeVisible()
    )
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it.each([
    { success: true },
    { success: true, deepLink: 'https://malicious.example/link' },
    { success: true, deepLink: 'alchm://link-account' },
    { success: false, deepLink: 'alchm://link-account' },
  ])('rejects invalid desktop link acknowledgements', async body => {
    fetchMock.mockResolvedValueOnce(goodSession()).mockResolvedValueOnce(Response.json(body))
    render(<YieldHub user={user} />)
    const link = screen.getByRole('button', { name: 'Approve & Link Desktop' })
    await waitFor(() => expect(link).toBeEnabled())
    fireEvent.click(link)
    await waitFor(() =>
      expect(screen.getByText('Desktop link response was invalid.')).toBeVisible()
    )
  })

  it('renders an actual claim acknowledgement including a real zero distribution', async () => {
    const distribution = { Spirit: 0, Essence: 6, Matter: 4, Substance: 2 }
    fetchMock
      .mockResolvedValueOnce(goodSession())
      .mockResolvedValueOnce(Response.json({ success: true, site: 'agents', distribution }))
      .mockResolvedValueOnce(goodSession())
    render(<YieldHub user={user} />)
    await waitFor(() => expect(screen.getByRole('button', { name: claimLabel })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: claimLabel }))
    await waitFor(() =>
      expect(
        screen.getByText(/\+0\.00 Spirit, \+6\.00 Essence, \+4\.00 Matter, \+2\.00 Substance/)
      ).toBeVisible()
    )
  })
})
