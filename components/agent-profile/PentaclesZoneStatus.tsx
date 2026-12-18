'use client'

import Link from 'next/link'
import { MapPin } from 'lucide-react'
import { ZONE_PROFILES } from '@/lib/agents/rating/pentacle-contest'
import { resolvePentaclesAgentPlacement } from '@/lib/pentacles/agent-map-roster'
import { useAgentMapZones } from '@/lib/spacetime/hooks/useAgentMapZones'

type Props = {
  agentId: string
  agentName: string
  spacetimeIdentity?: string
  bestFitZoneId: number
  liveZones: ReturnType<typeof useAgentMapZones>
}

export function PentaclesZoneStatus({
  agentId,
  agentName,
  spacetimeIdentity,
  bestFitZoneId,
  liveZones,
}: Props) {
  const match =
    liveZones.state === 'ready'
      ? resolvePentaclesAgentPlacement(liveZones.placements, agentId, agentName, spacetimeIdentity)
      : undefined
  const placement = match?.kind === 'matched' ? match.placement : undefined
  const refreshing = liveZones.state === 'ready' && liveZones.refreshing
  const zone = ZONE_PROFILES[placement?.zoneId ?? bestFitZoneId]
  const label =
    placement?.state === 'seated'
      ? refreshing
        ? 'Last confirmed zone'
        : 'Current zone'
      : placement
        ? 'Queued zone'
        : 'Best-fit zone'
  const status =
    match?.kind === 'ambiguous'
      ? 'Conflicting live placements'
      : liveZones.state === 'loading' || refreshing
        ? 'Checking live placement'
        : liveZones.state === 'unavailable'
          ? 'Live placement unavailable'
          : 'No active placement'

  return (
    <div className="text-left text-sm">
      <Link
        href={`/pentacles?zone=${zone.zoneId}#pentacles-map`}
        className="inline-flex items-start gap-1.5 text-bright-gold hover:underline"
      >
        <MapPin aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          {label} · {zone.label}
        </span>
      </Link>
      {(!placement || refreshing) && (
        <p className="mt-0.5 pl-5 text-xs text-muted-text" role="status">
          {status}
        </p>
      )}
      {liveZones.state === 'unavailable' && liveZones.retry && (
        <button
          type="button"
          onClick={liveZones.retry}
          className="ml-5 mt-1 text-xs text-violet-200 hover:underline"
        >
          Retry live feed
        </button>
      )}
    </div>
  )
}

export function AgentPentaclesZone(props: Omit<Props, 'liveZones'>) {
  const liveZones = useAgentMapZones()
  return <PentaclesZoneStatus {...props} liveZones={liveZones} />
}
