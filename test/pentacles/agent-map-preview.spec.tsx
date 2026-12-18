import { useState } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AgentPortraitTrigger } from '@/components/agent-profile/AgentPreviewDialog'
import { PentaclesZoneStatus } from '@/components/agent-profile/PentaclesZoneStatus'
import PentacleSkyMap from '@/components/staking/PentacleSkyMap'
import { PentacleZoneAgents } from '@/components/staking/PentacleZoneAgents'
import { groupPentaclesZoneAgents } from '@/lib/pentacles/agent-map-roster'
import type { AgentMapPlacement } from '@/lib/pentacles/agent-map-zones'

const roster = [
  {
    id: 'nikola-tesla-1856',
    name: 'Nikola Tesla',
    portraitUrl: '/avatars/tesla.png',
    modelUrl: '/avatars/court/nikola-tesla-1856.glb',
  },
  { id: 'plato', name: 'Plato', portraitUrl: '/avatars/plato.png' },
  { id: 'marie-curie-1867', name: 'Marie Curie', portraitUrl: '/avatars/curie.png' },
]
const zones = groupPentaclesZoneAgents(
  [
    { handle: 'nikola-tesla', zoneId: 0, state: 'seated' },
    { handle: 'Plato', zoneId: 0, state: 'seated' },
    { handle: 'Marie Curie', zoneId: 0, state: 'queued' },
    { handle: 'Court sentinel', zoneId: 5, state: 'seated' },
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
            ['nikola-tesla', { handle: 'nikola-tesla', zoneId: 0, state: 'seated' }],
          ]),
        }}
      />
    )

    expect(screen.getByRole('link', { name: /^Current zone/ })).toHaveAttribute(
      'href',
      '/pentacles?zone=0#pentacles-map'
    )
  })

  it('uses the same alias resolution for badges and map occupants', () => {
    const placements = new Map<string, AgentMapPlacement>([
      ['nikola-tesla', { handle: 'nikola-tesla', zoneId: 0, state: 'seated' }],
      ['nikola tesla', { handle: 'Nikola Tesla', zoneId: 0, state: 'seated' }],
    ])
    const consistent = groupPentaclesZoneAgents(placements.values(), roster)
    expect(consistent.get(0)?.seated).toEqual([{ handle: 'Nikola Tesla', agent: roster[0] }])

    placements.set('nikola tesla', { handle: 'Nikola Tesla', zoneId: 5, state: 'queued' })
    const conflicting = groupPentaclesZoneAgents(placements.values(), roster)
    expect(conflicting.get(0)?.seated[0].agent).toBeUndefined()
    expect(conflicting.get(5)?.queued[0].agent).toBeUndefined()
    render(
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
    expect(screen.getByText('Conflicting live placements')).toBeVisible()
    expect(screen.queryByRole('link', { name: /^Current zone/ })).toBeNull()
  })

  it('labels a placement while refreshing and offers a retry after a failed feed', () => {
    const props = { agentId: roster[0].id, agentName: roster[0].name, bestFitZoneId: 8 }
    const placements = new Map<string, AgentMapPlacement>([
      ['nikola-tesla', { handle: 'nikola-tesla', zoneId: 0, state: 'seated' }],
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
