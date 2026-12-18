import type { AgentPreview } from '@/lib/agents/agent-preview'
import { normalizePentaclesHandle, type AgentMapPlacement } from './agent-map-zones'

export interface ZoneOccupant {
  handle: string
  agent?: AgentPreview
}

export interface ZoneAgentRoster {
  seated: ZoneOccupant[]
  queued: ZoneOccupant[]
}

export function getPentaclesAgentHandles(id: string, name: string): string[] {
  return [...new Set([name, id, id.replace(/-\d{3,4}$/, '')].map(normalizePentaclesHandle))]
}

export function resolvePentaclesAgentPlacement(
  placements: ReadonlyMap<string, AgentMapPlacement>,
  id: string,
  name: string
): { kind: 'matched'; placement: AgentMapPlacement } | { kind: 'none' | 'ambiguous' } {
  const matches = getPentaclesAgentHandles(id, name)
    .map(handle => placements.get(handle))
    .filter((placement): placement is AgentMapPlacement => placement !== undefined)
  const [first, ...others] = matches
  if (!first) return { kind: 'none' }
  if (others.some(match => match.zoneId !== first.zoneId || match.state !== first.state)) {
    return { kind: 'ambiguous' }
  }
  return { kind: 'matched', placement: first }
}

export function groupPentaclesZoneAgents(
  placements: Iterable<AgentMapPlacement>,
  roster: readonly AgentPreview[]
): Map<number, ZoneAgentRoster> {
  const byHandle = new Map<string, AgentPreview | null>()
  for (const agent of roster) {
    for (const handle of getPentaclesAgentHandles(agent.id, agent.name)) {
      const existing = byHandle.get(handle)
      byHandle.set(handle, existing === undefined || existing === agent ? agent : null)
    }
  }

  const byPlacement = new Map(
    Array.from(placements, placement => [normalizePentaclesHandle(placement.handle), placement])
  )
  const grouped = new Map<number, ZoneAgentRoster>()
  for (const placement of byPlacement.values()) {
    const { handle, zoneId, state } = placement
    let agent = byHandle.get(normalizePentaclesHandle(handle)) ?? undefined
    if (agent) {
      const match = resolvePentaclesAgentPlacement(byPlacement, agent.id, agent.name)
      if (match.kind !== 'matched') agent = undefined
      else if (match.placement !== placement) continue
    }
    const zone = grouped.get(zoneId) ?? { seated: [], queued: [] }
    zone[state].push({ handle, agent })
    if (!grouped.has(zoneId)) grouped.set(zoneId, zone)
  }

  for (const zone of grouped.values()) {
    for (const agents of [zone.seated, zone.queued]) {
      agents.sort((a, b) => (a.agent?.name ?? a.handle).localeCompare(b.agent?.name ?? b.handle))
    }
  }
  return grouped
}
