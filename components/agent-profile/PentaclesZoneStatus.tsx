'use client'

import Link from 'next/link'
import { MapPin } from 'lucide-react'
import { ZONE_PROFILES } from '@/lib/agents/rating/pentacle-contest'
import { getPentaclesAgentHandles } from '@/lib/pentacles/agent-map-roster'
import { useAgentMapZones } from '@/lib/spacetime/hooks/useAgentMapZones'

type Props = {
  agentId: string
  agentName: string
  bestFitZoneId: number
  liveZones: ReturnType<typeof useAgentMapZones>
}

export function PentaclesZoneStatus({ agentId, agentName, bestFitZoneId, liveZones }: Props) {
  const placement =
    liveZones.state === 'ready'
      ? getPentaclesAgentHandles(agentId, agentName)
          .map(handle => liveZones.placements.get(handle))
          .find(Boolean)
      : undefined
  const zone = ZONE_PROFILES[placement?.zoneId ?? bestFitZoneId]
  const label =
    placement?.state === 'seated' ? 'Current zone' : placement ? 'Queued zone' : 'Best-fit zone'
  const status =
    liveZones.state === 'loading'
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
      {!placement && <p className="mt-0.5 pl-5 text-xs text-muted-text">{status}</p>}
    </div>
  )
}

export function AgentPentaclesZone(props: Omit<Props, 'liveZones'>) {
  const liveZones = useAgentMapZones()
  return <PentaclesZoneStatus {...props} liveZones={liveZones} />
}
