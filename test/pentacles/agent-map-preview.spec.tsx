import { useState } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AgentPortraitTrigger } from '@/components/agent-profile/AgentPreviewDialog'
import { PentaclesZoneStatus } from '@/components/agent-profile/PentaclesZoneStatus'
import PentacleSkyMap from '@/components/staking/PentacleSkyMap'
import { PentacleZoneAgents } from '@/components/staking/PentacleZoneAgents'
import { groupPentaclesZoneAgents } from '@/lib/pentacles/agent-map-roster'
import { getHistoricalAgentSpacetimeIdentity } from '@/lib/pentacles/agent-identity'
import type { AgentMapPlacement } from '@/lib/pentacles/agent-map-zones'

const teslaId = getHistoricalAgentSpacetimeIdentity('nikola-tesla-1856')!
const platoId = getHistoricalAgentSpacetimeIdentity('plato')!
const curieId = getHistoricalAgentSpacetimeIdentity('marie-curie-1867')!
const socratesId = getHistoricalAgentSpacetimeIdentity('socrates')!
const confuciusId = getHistoricalAgentSpacetimeIdentity('confucius')!
const sentinelId = 'a'.repeat(64)
const legacyIdA = 'b'.repeat(64)
const legacyIdB = 'c'.repeat(64)

const roster = [
  {
    id: 'nikola-tesla-1856',
    name: 'Nikola Tesla',
    portraitUrl: '/avatars/tesla.png',
    modelUrl: '/avatars/court/nikola-tesla-1856.glb',
    spacetimeIdentity: teslaId,
  },
  { id: 'plato', name: 'Plato', portraitUrl: '/avatars/plato.png', spacetimeIdentity: platoId },
  {
    id: 'marie-curie-1867',
    name: 'Marie Curie',
    portraitUrl: '/avatars/curie.png',
    spacetimeIdentity: curieId,
  },
]
const zones = groupPentaclesZoneAgents(
  [
    { identity: teslaId, handle: 'nikola-tesla', zoneId: 0, state: 'seated' },
    { identity: platoId, handle: 'Plato', zoneId: 0, state: 'seated' },
    { identity: curieId, handle: 'Marie Curie', zoneId: 0, state: 'queued' },
    { identity: sentinelId, handle: 'Court sentinel', zoneId: 5, state: 'seated' },
  ],
  roster
)

function MapFixture() {
  const [selected, setSelected] = useState<number | null>(null)
  return (
    <>
      <PentacleSkyMap
        stars={[]}
        zones={[]}
        yields={new Map()}
        observer={null}
        now={new Date(0)}
        planetsSky={[]}
        zoneBoost={new Map()}
        ascDeg={0}
        activations={[]}
        selectedHipId={null}
        selectedZoneId={selected}
        agentsByZone={zones}
        onSelectStar={() => {}}
        onSelectZone={setSelected}
        onInspectZone={setSelected}
      />
      <PentacleZoneAgents
        zones={zones}
        selectedZone={selected}
        state="ready"
        onClear={() => setSelected(null)}
      />
    </>
  )
}

describe('Pentacles map agent previews', () => {
  it('links a profile or gallery zone badge to a live placement stored under a slug', () => {
    render(
      <PentaclesZoneStatus
        agentId="nikola-tesla-1856"
        agentName="Nikola Tesla"
        bestFitZoneId={8}
        liveZones={{
          state: 'ready',
          placements: new Map([
            [teslaId, { identity: teslaId, handle: 'nikola-tesla', zoneId: 0, state: 'seated' }],
          ]),
        }}
      />
    )

    expect(screen.getByRole('link', { name: /^Current zone/ })).toHaveAttribute(
      'href',
      '/pentacles?zone=0#pentacles-map'
    )
  })

  it('uses the same legacy alias resolution for unbound agents in badges and map occupants', () => {
    const legacyAgent = { id: 'legacy-agent-1856', name: 'Legacy Agent' }
    const placements = new Map<string, AgentMapPlacement>([
      [legacyIdA, { identity: legacyIdA, handle: 'legacy-agent', zoneId: 0, state: 'seated' }],
      [legacyIdB, { identity: legacyIdB, handle: 'Legacy Agent', zoneId: 0, state: 'seated' }],
    ])
    const consistent = groupPentaclesZoneAgents(placements.values(), [legacyAgent])
    expect(consistent.get(0)?.seated).toEqual([
      { identity: legacyIdA, handle: 'legacy-agent', agent: legacyAgent },
    ])

    placements.set(legacyIdB, {
      identity: legacyIdB,
      handle: 'Legacy Agent',
      zoneId: 5,
      state: 'queued',
    })
    const conflicting = groupPentaclesZoneAgents(placements.values(), [legacyAgent])
    expect(conflicting.get(0)?.seated[0].agent).toBeUndefined()
    expect(conflicting.get(5)?.queued[0].agent).toBeUndefined()
    render(
      <PentaclesZoneStatus
        agentId={legacyAgent.id}
        agentName={legacyAgent.name}
        bestFitZoneId={8}
        liveZones={{ state: 'ready', placements }}
      />
    )
    expect(screen.getByRole('link', { name: /^Best-fit zone/ })).toHaveAttribute(
      'href',
      '/pentacles?zone=8#pentacles-map'
    )
    expect(screen.getByText('Conflicting live placements')).toBeVisible()
    expect(screen.queryByRole('link', { name: /^Current zone/ })).toBeNull()
  })

  it('keeps renamed and parenthetical historical agents bound via permanent SpacetimeDB identities', () => {
    const confucius = {
      id: 'confucius',
      name: 'Confucius (Kong Qiu)',
      portraitUrl: '/avatars/confucius.png',
      modelUrl: '/avatars/court/confucius.glb',
      spacetimeIdentity: confuciusId,
    }
    const placements = new Map<string, AgentMapPlacement>([
      [teslaId, { identity: teslaId, handle: 'Master of Lightning', zoneId: 2, state: 'seated' }],
      [
        confuciusId,
        { identity: confuciusId, handle: 'Confucius - Kong Qiu', zoneId: 7, state: 'seated' },
      ],
    ])
    const grouped = groupPentaclesZoneAgents(placements.values(), [...roster, confucius])
    expect(grouped.get(2)?.seated).toEqual([
      { identity: teslaId, handle: 'Master of Lightning', agent: roster[0] },
    ])
    expect(grouped.get(7)?.seated).toEqual([
      { identity: confuciusId, handle: 'Confucius - Kong Qiu', agent: confucius },
    ])

    const { rerender } = render(
      <PentaclesZoneStatus
        agentId={roster[0].id}
        agentName={roster[0].name}
        spacetimeIdentity={teslaId}
        bestFitZoneId={8}
        liveZones={{ state: 'ready', placements }}
      />
    )
    expect(screen.getByRole('link', { name: /^Current zone/ })).toHaveAttribute(
      'href',
      '/pentacles?zone=2#pentacles-map'
    )

    rerender(
      <PentaclesZoneStatus
        agentId={confucius.id}
        agentName={confucius.name}
        spacetimeIdentity={confuciusId}
        bestFitZoneId={8}
        liveZones={{ state: 'ready', placements }}
      />
    )
    expect(screen.getByRole('link', { name: /^Current zone/ })).toHaveAttribute(
      'href',
      '/pentacles?zone=7#pentacles-map'
    )
  })

  it('prevents impostor and cross-agent handle spoofing when permanent identities exist', () => {
    const impostorId = 'd'.repeat(64)
    const placements = new Map<string, AgentMapPlacement>([
      [teslaId, { identity: teslaId, handle: 'Nikola Tesla', zoneId: 0, state: 'seated' }],
      [impostorId, { identity: impostorId, handle: 'Nikola Tesla', zoneId: 5, state: 'seated' }],
      [socratesId, { identity: socratesId, handle: 'Plato', zoneId: 9, state: 'seated' }],
    ])
    const socrates = {
      id: 'socrates',
      name: 'Socrates',
      portraitUrl: '/avatars/socrates.png',
      spacetimeIdentity: socratesId,
    }
    const grouped = groupPentaclesZoneAgents(placements.values(), [...roster, socrates])
    expect(grouped.get(0)?.seated).toEqual([
      { identity: teslaId, handle: 'Nikola Tesla', agent: roster[0] },
    ])
    expect(grouped.get(5)?.seated).toEqual([
      { identity: impostorId, handle: 'Nikola Tesla', agent: undefined },
    ])
    expect(grouped.get(9)?.seated).toEqual([
      { identity: socratesId, handle: 'Plato', agent: socrates },
    ])

    const { rerender } = render(
      <PentaclesZoneStatus
        agentId={roster[0].id}
        agentName={roster[0].name}
        spacetimeIdentity={teslaId}
        bestFitZoneId={8}
        liveZones={{ state: 'ready', placements }}
      />
    )
    expect(screen.getByRole('link', { name: /^Current zone/ })).toHaveAttribute(
      'href',
      '/pentacles?zone=0#pentacles-map'
    )

    rerender(
      <PentaclesZoneStatus
        agentId="plato"
        agentName="Plato"
        spacetimeIdentity={platoId}
        bestFitZoneId={4}
        liveZones={{ state: 'ready', placements }}
      />
    )
    expect(screen.getByRole('link', { name: /^Best-fit zone/ })).toHaveAttribute(
      'href',
      '/pentacles?zone=4#pentacles-map'
    )
    expect(screen.getByText('No active placement')).toBeVisible()
  })

  it.each([
    ['Nikola Tesla', 'seated'],
    ['nikola-tesla', 'queued'],
    ['nikola-tesla-1856', 'seated'],
  ] as const)(
    'keeps an impostor using %s unbound when Tesla has no placement (%s)',
    (handle, state) => {
      const impostorId = 'd'.repeat(64)
      const placements = new Map<string, AgentMapPlacement>([
        [impostorId, { identity: impostorId, handle, zoneId: 5, state }],
      ])
      const grouped = groupPentaclesZoneAgents(placements.values(), roster)
      expect(grouped.get(5)?.[state]).toEqual([{ identity: impostorId, handle, agent: undefined }])

      const { rerender } = render(
        <PentaclesZoneStatus
          agentId={roster[0].id}
          agentName={roster[0].name}
          bestFitZoneId={8}
          liveZones={{ state: 'ready', placements }}
        />
      )
      expect(screen.getByRole('link', { name: /^Best-fit zone/ })).toHaveAttribute(
        'href',
        '/pentacles?zone=8#pentacles-map'
      )
      expect(screen.getByText('No active placement')).toBeVisible()
      expect(screen.queryByRole('link', { name: /^(?:Current|Queued) zone/ })).toBeNull()

      // The canonical registry is authoritative even if a preview carries an outdated identity.
      const stalePreview = { ...roster[0], spacetimeIdentity: impostorId }
      expect(groupPentaclesZoneAgents(placements.values(), [stalePreview]).get(5)?.[state]).toEqual(
        [{ identity: impostorId, handle, agent: undefined }]
      )
      rerender(
        <PentaclesZoneStatus
          agentId={stalePreview.id}
          agentName={stalePreview.name}
          spacetimeIdentity={stalePreview.spacetimeIdentity}
          bestFitZoneId={8}
          liveZones={{ state: 'ready', placements }}
        />
      )
      expect(screen.getByText('No active placement')).toBeVisible()
      expect(screen.queryByRole('link', { name: /^(?:Current|Queued) zone/ })).toBeNull()
    }
  )

  it('labels a placement while refreshing and offers a retry after a failed feed', () => {
    const props = { agentId: roster[0].id, agentName: roster[0].name, bestFitZoneId: 8 }
    const placements = new Map<string, AgentMapPlacement>([
      [teslaId, { identity: teslaId, handle: 'nikola-tesla', zoneId: 0, state: 'seated' }],
    ])
    const retry = vi.fn()
    const { rerender } = render(
      <PentaclesZoneStatus
        {...props}
        liveZones={{ state: 'ready', placements, refreshing: true }}
      />
    )
    expect(screen.getByRole('link', { name: /^Last confirmed zone/ })).toHaveAttribute(
      'href',
      '/pentacles?zone=0#pentacles-map'
    )
    expect(screen.getByRole('status')).toHaveTextContent('Checking live placement')
    rerender(<PentaclesZoneStatus {...props} liveZones={{ state: 'unavailable', retry }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Retry live feed' }))
    expect(retry).toHaveBeenCalledOnce()
  })

  it('keeps a selected agent dialog open while other live placements refresh', () => {
    const { rerender } = render(
      <PentacleZoneAgents zones={zones} selectedZone={0} state="ready" onClear={() => {}} />
    )
    fireEvent.click(screen.getByText('Queued for this zone (1)'))
    fireEvent.click(screen.getByRole('button', { name: 'Expand portrait of Nikola Tesla' }))
    const dialog = screen.getByRole('dialog', { name: 'Nikola Tesla' })
    rerender(
      <PentacleZoneAgents
        zones={new Map(zones)}
        selectedZone={0}
        state="ready"
        refreshing
        onClear={() => {}}
      />
    )
    expect(screen.getByRole('dialog', { name: 'Nikola Tesla' })).toBe(dialog)
    expect(screen.getByText('Updating live agent placements…')).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(screen.getByText('Queued for this zone (1)').closest('details')).toHaveAttribute('open')
  })

  it('links the seated portrait to its canonical profile and expands the rest of the zone', () => {
    render(<MapFixture />)
    expect(screen.getByRole('link', { name: 'View Nikola Tesla’s profile' })).toHaveAttribute(
      'href',
      '/agent/nikola-tesla-1856'
    )
    expect(screen.queryByRole('link', { name: 'View Marie Curie’s profile' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Inspect Court sentinel in zone 5' })).toBeVisible()
    expect(screen.queryByRole('link', { name: /Court sentinel/ })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Show all 2 agents in zone 0' }))
    const selected = screen.getByRole('region', { name: /^Agents in / })
    expect(within(selected).getByRole('link', { name: 'Plato' })).toHaveAttribute(
      'href',
      '/agent/plato'
    )
    fireEvent.click(within(selected).getByText('Queued for this zone (1)'))
    expect(within(selected).getByRole('link', { name: 'Marie Curie' })).toHaveAttribute(
      'href',
      '/agent/marie-curie-1867'
    )
  })

  it('opens the 3D viewer directly from a map marker on demand', async () => {
    if (!customElements.get('model-viewer')) {
      customElements.define('model-viewer', class extends HTMLElement {})
    }
    render(<MapFixture />)
    expect(document.querySelector('model-viewer')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Preview 3D model of Nikola Tesla' }))
    const dialog = screen.getByRole('dialog', { name: 'Nikola Tesla' })
    await waitFor(() => {
      expect(dialog.querySelector('model-viewer')).toHaveAttribute(
        'src',
        '/avatars/court/nikola-tesla-1856.glb'
      )
    })
    expect(within(dialog).getByRole('button', { name: '3D model' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(document.querySelector('model-viewer')).toBeNull())
  })

  it('opens the full-size portrait, cameo, and links without navigating away', () => {
    render(
      <AgentPortraitTrigger
        agent={{
          ...roster[0],
          title: 'Inventor',
          cameoUrl: '/avatars/default-cameo.svg',
          bio: 'Inventor and engineer.',
        }}
        className="h-12 w-12"
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Expand portrait of Nikola Tesla' }))
    const dialog = screen.getByRole('dialog', { name: 'Nikola Tesla' })
    expect(dialog.querySelector('model-viewer')).toBeNull()
    expect(within(dialog).getByRole('img', { name: 'Nikola Tesla portrait' })).toHaveAttribute(
      'src',
      '/avatars/tesla.png'
    )
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cameo' }))
    expect(within(dialog).getByRole('img', { name: 'Nikola Tesla cameo' })).toHaveAttribute(
      'src',
      '/avatars/default-cameo.svg'
    )
    expect(within(dialog).getByRole('link', { name: '3D Agent Court' })).toHaveAttribute(
      'href',
      'https://pentacles.alchm.kitchen/#agent-court-btn'
    )
    expect(within(dialog).getByRole('link', { name: 'Full profile' })).toHaveAttribute(
      'href',
      '/agent/nikola-tesla-1856'
    )
  })

  it('reuses a registered 3D viewer when the profile opens after the gallery', async () => {
    if (!customElements.get('model-viewer')) {
      customElements.define('model-viewer', class extends HTMLElement {})
    }
    render(
      <AgentPortraitTrigger
        agent={{ ...roster[0], modelUrl: '/avatars/court/nikola-tesla-1856.glb' }}
        className="h-12 w-12"
        onProfile
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Expand portrait of Nikola Tesla' }))
    const dialog = screen.getByRole('dialog', { name: 'Nikola Tesla' })
    fireEvent.click(within(dialog).getByRole('button', { name: '3D model' }))
    const viewer = await waitFor(() => {
      const element = dialog.querySelector('model-viewer')
      expect(element).toHaveAttribute('src', '/avatars/court/nikola-tesla-1856.glb')
      return element!
    })
    fireEvent(viewer, new Event('load'))
    expect(within(dialog).queryByText('Loading 3D avatar…')).toBeNull()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Portrait' }))
    expect(dialog.querySelector('model-viewer')).toBeNull()

    fireEvent.click(within(dialog).getByRole('button', { name: '3D model' }))
    await waitFor(() => expect(dialog.querySelector('model-viewer')).not.toBeNull())
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'Expand portrait of Nikola Tesla' }))
    expect(screen.getByRole('dialog').querySelector('model-viewer')).toBeNull()
  })

  it('restores the portrait and lets the user retry a failed 3D model', async () => {
    if (!customElements.get('model-viewer')) {
      customElements.define('model-viewer', class extends HTMLElement {})
    }
    render(<AgentPortraitTrigger agent={roster[0]} className="h-12 w-12" />)
    fireEvent.click(screen.getByRole('button', { name: 'Expand portrait of Nikola Tesla' }))
    const dialog = screen.getByRole('dialog', { name: 'Nikola Tesla' })
    fireEvent.click(within(dialog).getByRole('button', { name: '3D model' }))
    await waitFor(() => expect(dialog.querySelector('model-viewer')).not.toBeNull())
    const failed = dialog.querySelector('model-viewer')!
    fireEvent.error(failed)
    expect(dialog.querySelector('model-viewer')).toBeNull()
    expect(within(dialog).getByRole('status')).toHaveTextContent('3D avatar could not load.')
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', '/avatars/tesla.png')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Retry 3D model' }))
    await waitFor(() => expect(dialog.querySelector('model-viewer')).not.toBeNull())
    const retried = dialog.querySelector('model-viewer')!
    expect(retried).not.toBe(failed)
    fireEvent.load(retried)
    expect(within(dialog).queryByRole('status')).toBeNull()
  })

  it('times out a stalled viewer and releases its element', async () => {
    if (!customElements.get('model-viewer')) {
      customElements.define('model-viewer', class extends HTMLElement {})
    }
    vi.useFakeTimers()
    try {
      render(<AgentPortraitTrigger agent={roster[0]} className="h-12 w-12" />)
      fireEvent.click(screen.getByRole('button', { name: 'Expand portrait of Nikola Tesla' }))
      const dialog = screen.getByRole('dialog', { name: 'Nikola Tesla' })
      fireEvent.click(within(dialog).getByRole('button', { name: '3D model' }))
      await act(async () => {
        await Promise.resolve()
      })
      expect(dialog.querySelector('model-viewer')).not.toBeNull()
      act(() => vi.advanceTimersByTime(30_000))
      expect(dialog.querySelector('model-viewer')).toBeNull()
      expect(within(dialog).getByRole('button', { name: 'Retry 3D model' })).toBeVisible()
    } finally {
      vi.useRealTimers()
    }
  })
})
