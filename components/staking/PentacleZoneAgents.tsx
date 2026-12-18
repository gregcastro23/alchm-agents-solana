'use client'

import Link from 'next/link'
import { ArrowUpRight, ChevronDown, Maximize2, RefreshCw, X } from 'lucide-react'
import { ZONE_PROFILES } from '@/lib/agents/rating/pentacle-contest'
import { AgentPortrait } from '@/components/agent-profile/AgentPortrait'
import { AgentPreviewDialog } from '@/components/agent-profile/AgentPreviewDialog'
import type { ZoneAgentRoster, ZoneOccupant } from '@/lib/pentacles/agent-map-roster'

export const ZONE_AGENTS_ID = 'pentacles-zone-agents'

export function PentacleZoneAgents({
  zones,
  selectedZone,
  state,
  refreshing,
  onClear,
  onRetry,
}: {
  zones: ReadonlyMap<number, ZoneAgentRoster>
  selectedZone: number | null
  state: 'loading' | 'unavailable' | 'ready'
  refreshing?: boolean
  onClear: () => void
  onRetry?: () => void
}) {
  const selected = selectedZone === null ? null : ZONE_PROFILES[selectedZone]
  const active = selected ? zones.get(selected.zoneId) : undefined
  const occupied = ZONE_PROFILES.filter(zone => zones.get(zone.zoneId)?.seated.length)
  const otherOccupied = selected
    ? occupied.filter(zone => zone.zoneId !== selected.zoneId)
    : occupied
  const queuedCount = Array.from(zones.values()).reduce(
    (count, zone) => count + zone.queued.length,
    0
  )

  return (
    <section
      id={ZONE_AGENTS_ID}
      aria-labelledby="zone-agents-title"
      className="mt-5 scroll-mt-24 rounded-xl border border-violet-300/20 bg-[#0e1021] p-4 text-ivory-text"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="zone-agents-title" tabIndex={-1} className="font-headline-md text-lg">
          {selected ? `Agents in ${selected.label}` : 'Agents on the map'}
        </h2>
        {selected && (
          <button
            type="button"
            onClick={onClear}
            aria-label="Clear zone selection"
            className="grid h-8 w-8 shrink-0 place-items-center rounded text-muted-text hover:bg-white/10 hover:text-white"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        )}
      </div>

      {refreshing && (
        <p role="status" className="mt-2 text-sm text-muted-text">
          Updating live agent placements…
        </p>
      )}

      {state !== 'ready' ? (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <p role="status" className="text-sm text-muted-text">
            {state === 'loading'
              ? 'Reading live agent placements…'
              : 'Live agent placements are unavailable.'}
          </p>
          {state === 'unavailable' && onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex min-h-9 items-center gap-2 rounded-md border border-violet-300/25 px-3 text-sm text-violet-200 hover:bg-violet-300/10"
            >
              <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
              Retry live feed
            </button>
          )}
        </div>
      ) : selected ? (
        <>
          {active?.seated.length ? (
            <OccupantList agents={active.seated} />
          ) : (
            !refreshing && (
              <p className="mt-2 text-sm text-muted-text">No agents are seated in this zone.</p>
            )
          )}
          {!!active?.queued.length && (
            <details className="group mt-3 border-t border-violet-300/15 pt-2">
              <summary className="flex cursor-pointer list-none items-center gap-1 text-sm text-violet-200">
                <ChevronDown
                  aria-hidden="true"
                  className="h-4 w-4 -rotate-90 group-open:rotate-0"
                />
                Queued for this zone ({active.queued.length})
              </summary>
              <OccupantList agents={active.queued} />
            </details>
          )}
        </>
      ) : occupied.length || queuedCount ? (
        <p className="mt-2 text-sm text-muted-text">
          Select a zone to see its seated or queued agents.
        </p>
      ) : (
        !refreshing && (
          <p className="mt-2 text-sm text-muted-text">No agents are seated or queued right now.</p>
        )
      )}

      {!!otherOccupied.length && (
        <details className="group mt-3 border-t border-violet-300/15 pt-2">
          <summary className="flex cursor-pointer list-none items-center gap-1 text-sm text-violet-200">
            <ChevronDown aria-hidden="true" className="h-4 w-4 -rotate-90 group-open:rotate-0" />
            {selected ? 'Other occupied zones' : 'All occupied zones'} ({otherOccupied.length})
          </summary>
          <div className="mt-3 space-y-4">
            {otherOccupied.map(zone => (
              <div key={zone.zoneId}>
                <h3 className="text-sm font-semibold">{zone.label}</h3>
                <OccupantList agents={zones.get(zone.zoneId)?.seated ?? []} />
              </div>
            ))}
          </div>
        </details>
      )}
    </section>
  )
}

function OccupantList({ agents }: { agents: ZoneOccupant[] }) {
  return (
    <ul className="mt-2 grid gap-2 sm:grid-cols-2">
      {agents.map(({ agent, handle, identity: occupantIdentity }) => {
        const name = agent?.name ?? handle
        const identity = (
          <>
            <AgentPortrait
              src={agent?.portraitUrl}
              name={name}
              className="h-10 w-10 shrink-0 rounded-full border border-violet-300/25 object-cover"
            />
            <span className="min-w-0 break-words">{name}</span>
          </>
        )
        return (
          <li
            key={agent?.id ?? occupantIdentity ?? handle}
            className="flex items-center gap-1 rounded-lg border border-violet-300/15 bg-white/[0.035] pr-1 text-sm"
          >
            {agent ? (
              <>
                <Link
                  href={`/agent/${encodeURIComponent(agent.id)}`}
                  className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-2 hover:bg-white/5 hover:text-violet-200"
                >
                  {identity}
                  <ArrowUpRight
                    aria-hidden="true"
                    className="ml-auto h-3.5 w-3.5 shrink-0 text-violet-300"
                  />
                </Link>
                <AgentPreviewDialog agent={agent}>
                  <button
                    type="button"
                    aria-label={`Expand portrait of ${name}`}
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-violet-200 hover:bg-white/10"
                  >
                    <Maximize2 aria-hidden="true" className="h-4 w-4" />
                  </button>
                </AgentPreviewDialog>
              </>
            ) : (
              <span className="flex min-w-0 flex-1 items-center gap-2 p-2">{identity}</span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
