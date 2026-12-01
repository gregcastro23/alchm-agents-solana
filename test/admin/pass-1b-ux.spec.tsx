// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { agentsFixture } from './fixtures/admin-b2'
import type { RectificationPayload } from '@/lib/admin/page-schemas'

const pushMock = vi.fn()

vi.mock('@/lib/db', () => ({ prisma: {} }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
  usePathname: () => '/admin',
  useSearchParams: () => new URLSearchParams(),
}))

import { AdminCommandPalette } from '@/components/admin/AdminCommandPalette'
import { ConfirmActionDialog } from '@/components/admin/kit/ConfirmActionDialog'
import { AgentsView } from '@/components/admin/pages/AgentsPage'
import { RectificationView } from '@/components/admin/pages/RectificationPage'
import UserAdministrationPanel from '@/components/admin/panels/UserAdministrationPanel'

function makeRectifyFixture(): RectificationPayload {
  const signs = [
    'Aries',
    'Taurus',
    'Gemini',
    'Cancer',
    'Leo',
    'Virgo',
    'Libra',
    'Scorpio',
    'Sagittarius',
    'Capricorn',
    'Aquarius',
    'Pisces',
  ]
  const distribution = Object.fromEntries(signs.map((s, idx) => [s, idx === 8 ? 0.78 : 0.02]))
  const mkProposal = (agentId: string, name: string) => ({
    agentId,
    fileSlug: agentId,
    name,
    classification: 'archival_clue' as const,
    rectifiable: true,
    roddenRating: 'B',
    dateConfidence: 'exact',
    dateUncertaintyReason: null,
    birth: {
      year: 1452,
      month: 4,
      day: 15,
      lat: 43.78,
      lon: 11.25,
      calendar: 'julian' as const,
      locationName: 'Vinci',
    },
    timeClue: null,
    events: [
      { type: 'life_event', category: 'career', date: '1483-04-25', description: 'Milestone' },
    ],
    notes: null,
    score: {
      distribution,
      top_sign: 'Sagittarius',
      top_sign_probability: 0.78,
      working_longitude: 259.74,
      working_sign: 'Sagittarius',
      working_time: '22:40',
      window_80_minutes: 80,
      credible_window_80: { startLocal: '21:00', endLocal: '23:55' },
      certainty: 0.7,
      is_calculations_eligible: true,
      evidence_breakdown: [],
    },
    recommendedProvenance: 'rectified' as const,
    calculationsEligible: true,
  })

  return {
    generatedAt: '2026-11-12T18:30:00.000Z',
    dossiersSource: 'python-cli',
    dossiers: {
      ok: true,
      value: [
        mkProposal('leonardo-da-vinci', 'Leonardo da Vinci'),
        mkProposal('ada-lovelace', 'Ada Lovelace'),
      ],
    },
    dbStates: {
      ok: true,
      value: [
        {
          agentId: 'leonardo-da-vinci',
          presentInDb: true,
          codeAscendantProvenance: 'unmeasured',
          codeAscendantDeg: 180,
          dbAscendantProvenance: 'unmeasured',
          dbAscendantDeg: 180,
          dbCalculationsEligible: false,
          dbEstimate: null,
          reviewStatus: 'pending',
          lastAudit: null,
        },
        {
          agentId: 'ada-lovelace',
          presentInDb: true,
          codeAscendantProvenance: 'unmeasured',
          codeAscendantDeg: 180,
          dbAscendantProvenance: 'unmeasured',
          dbAscendantDeg: 180,
          dbCalculationsEligible: false,
          dbEstimate: null,
          reviewStatus: 'pending',
          lastAudit: null,
        },
      ],
    },
    auditTrail: { ok: true, value: [] },
    counts: {
      total: 2,
      archivalClue: 2,
      dateKnownMilestones: 0,
      nonRectifiable: 0,
      approvedInDb: 0,
      rejectedInAudit: 0,
      calculationsEligibleInDb: 0,
    },
    alerts: [],
  }
}

describe('Pass 1B UX & confirmation dialogs', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    vi.clearAllMocks()
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function showModal() {
        this.setAttribute('open', '')
        Object.defineProperty(this, 'open', { configurable: true, value: true })
      }
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function close() {
        this.removeAttribute('open')
        Object.defineProperty(this, 'open', { configurable: true, value: false })
        this.dispatchEvent(new Event('close'))
      }
    }
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('AdminCommandPalette routes @user to /admin/users?q= and agent:name to /admin/agents?q=', () => {
    render(<AdminCommandPalette />)
    fireEvent.click(screen.getByRole('button', { name: /Open admin command palette/i }))

    const input = screen.getByPlaceholderText(/Filter \d+ admin consoles/i)
    fireEvent.change(input, { target: { value: '@alice' } })
    fireEvent.click(screen.getByText('Inspect user @alice'))
    expect(pushMock).toHaveBeenCalledWith('/admin/users?q=alice')

    fireEvent.click(screen.getByRole('button', { name: /Open admin command palette/i }))
    fireEvent.change(input, { target: { value: 'agent:ada' } })
    fireEvent.click(screen.getByText(/Search agent “ada”/i))
    expect(pushMock).toHaveBeenCalledWith('/admin/agents?q=ada')
  })

  it('AgentsView applies initialQuery to pre-filter the roster table', () => {
    render(<AgentsView data={agentsFixture()} initialQuery="ada" />)
    const table = screen.getByRole('region', { name: 'Agent roster' })
    expect(within(table).getByText('Ada Lovelace')).toBeInTheDocument()
    expect(within(table).queryByText('Rumi')).not.toBeInTheDocument()
    expect(within(table).queryByText('Hypatia')).not.toBeInTheDocument()
  })

  it('UserAdministrationPanel reads initialQuery and gates role/flag mutations behind ConfirmActionDialog', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'PATCH') {
        return new Response(
          JSON.stringify({
            success: true,
            unchanged: false,
            changed: ['role'],
          }),
          { status: 200 }
        )
      }
      if (url.startsWith('/api/admin/users')) {
        return new Response(
          JSON.stringify({
            success: true,
            generatedAt: new Date().toISOString(),
            page: 1,
            pageSize: 25,
            total: 1,
            totalPages: 1,
            query: 'alice',
            role: '',
            users: [
              {
                id: 'u-alice',
                email: 'alice@example.com',
                name: 'Alice',
                provider: 'email',
                role: 'user',
                verified: false,
                isAgentic: false,
                createdAt: '2026-10-01T00:00:00.000Z',
                lastLogin: null,
                lastActivationAt: null,
                activationCount: 0,
                walletAddress: null,
                privyLinked: false,
                alchmKitchenLinked: false,
                balance: null,
                dominantElement: null,
                subscription: null,
                providerKeys: [],
              },
            ],
            totals: { byRole: [{ role: 'user', count: 1 }], agentic: 0, verified: 0 },
            audit: { available: true, entries: [] },
            alerts: [],
          }),
          { status: 200 }
        )
      }
      return new Response('{}', { status: 404 })
    })
    globalThis.fetch = fetchMock as never

    render(<UserAdministrationPanel initialQuery="alice" />)

    await waitFor(() => {
      expect(screen.getByText(/alice@example\.com/)).toBeInTheDocument()
    })
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/users?page=1&q=alice', { cache: 'no-store' })

    // Expand Alice's row
    fireEvent.click(screen.getByText(/alice@example\.com/))
    // Click "admin" role button -> opens confirmation dialog, does NOT PATCH yet
    fireEvent.click(screen.getByRole('button', { name: 'admin' }))

    expect(
      fetchMock.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === 'PATCH')
    ).toBe(false)
    expect(screen.getByText('Change role for alice@example.com?')).toBeInTheDocument()

    const noteInput = screen.getByPlaceholderText(/Reason for account change/i)
    fireEvent.change(noteInput, { target: { value: 'Ops promotion ticket #42' } })
    fireEvent.click(screen.getByRole('button', { name: 'Set role: admin' }))

    await waitFor(() => {
      const patchCall = fetchMock.mock.calls.find(
        ([, init]) => (init as RequestInit | undefined)?.method === 'PATCH'
      )
      expect(patchCall).toBeDefined()
      expect(patchCall?.[0]).toBe('/api/admin/users/u-alice')
      expect(JSON.parse(String((patchCall?.[1] as RequestInit).body))).toEqual({
        role: 'admin',
        note: 'Ops promotion ticket #42',
      })
    })
  })

  it('RectificationView gates Approve/Reject behind confirmation and resets reviewNote on agent switch', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          success: true,
          ascendant: 259.74,
          calculationsEligible: true,
        }),
        { status: 200 }
      )
    })
    globalThis.fetch = fetchMock as never

    render(<RectificationView data={makeRectifyFixture()} />)

    const noteInput = screen.getByLabelText('Reviewer audit note') as HTMLInputElement
    fireEvent.change(noteInput, { target: { value: 'Leonardo notarial proof' } })
    expect(noteInput.value).toBe('Leonardo notarial proof')

    // Switching agent resets reviewNote
    const adaRow = screen.getByText('Ada Lovelace').closest('tr')!
    fireEvent.click(within(adaRow).getByRole('button', { name: 'Review' }))
    expect(noteInput.value).toBe('')

    // Clicking Approve opens confirmation dialog without firing POST
    fireEvent.change(noteInput, { target: { value: 'Ada verified' } })
    fireEvent.click(screen.getByRole('button', { name: 'Approve -> rectified' }))
    expect(fetchMock).not.toHaveBeenCalled()
    expect(screen.getByText('Approve rectified ascendant for Ada Lovelace?')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Confirm approve -> rectified' }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledOnce()
      const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
      expect(url).toBe('/api/admin/rectify')
      expect(JSON.parse(String(init.body))).toMatchObject({
        action: 'approve',
        agentId: 'ada-lovelace',
        note: 'Ada verified',
      })
    })
  })

  it('ConfirmActionDialog disables light-dismiss when busy and links note label to input', () => {
    const { container } = render(
      <ConfirmActionDialog
        open
        busy
        title="Confirm action"
        description="Proceed?"
        confirmLabel="Confirm"
        showNoteInput
        note="Ticket #99"
        onNoteChange={() => {}}
        onConfirm={() => {}}
        onCancel={() => {}}
      />
    )
    const dialog = container.querySelector('dialog')
    expect(dialog).not.toBeNull()
    expect(dialog?.getAttribute('closedby')).toBe('none')
    expect(screen.getByLabelText(/Audit note/i)).toHaveValue('Ticket #99')
  })
})
