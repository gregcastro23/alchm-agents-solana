import type { AgentPreview } from '@/lib/agents/agent-preview'
import {
  getHistoricalAgentIdBySpacetimeIdentity,
  getHistoricalAgentSpacetimeIdentity,
  normalizeSpacetimeIdentity,
} from './agent-identity'
import { normalizePentaclesHandle, type AgentMapPlacement } from './agent-map-zones'

export interface ZoneOccupant {
  identity: string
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

function resolveExpectedIdentity(id: string, spacetimeIdentity?: string): string | undefined {
  if (spacetimeIdentity) return normalizeSpacetimeIdentity(spacetimeIdentity)
  return getHistoricalAgentSpacetimeIdentity(id)
}

export function resolvePentaclesAgentPlacement(
  placements: ReadonlyMap<string, AgentMapPlacement>,
  id: string,
  name: string,
  spacetimeIdentity?: string
): { kind: 'matched'; placement: AgentMapPlacement } | { kind: 'none' | 'ambiguous' } {
  const targetIdentity = resolveExpectedIdentity(id, spacetimeIdentity)
  if (targetIdentity) {
    const direct = placements.get(targetIdentity)
    if (direct) return { kind: 'matched', placement: direct }
    for (const placement of placements.values()) {
      if (normalizeSpacetimeIdentity(placement.identity) === targetIdentity) {
        return { kind: 'matched', placement }
      }
    }
  }

  const aliases = new Set(getPentaclesAgentHandles(id, name))
  const matches: AgentMapPlacement[] = []
  for (const placement of placements.values()) {
    if (!aliases.has(normalizePentaclesHandle(placement.handle))) continue
    const owner = getHistoricalAgentIdBySpacetimeIdentity(placement.identity)
    if (owner !== undefined && owner !== id) continue
    matches.push(placement)
  }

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
  const placementList = Array.from(placements)
  const byIdentity = new Map<string, AgentMapPlacement>(
    placementList.map(placement => [normalizeSpacetimeIdentity(placement.identity), placement])
  )

  const rosterByIdentity = new Map<string, AgentPreview>()
  const rosterByHandle = new Map<string, AgentPreview | null>()
  for (const agent of roster) {
    const targetIdentity = resolveExpectedIdentity(agent.id, agent.spacetimeIdentity)
    if (targetIdentity) rosterByIdentity.set(targetIdentity, agent)
    for (const handle of getPentaclesAgentHandles(agent.id, agent.name)) {
      const existing = rosterByHandle.get(handle)
      rosterByHandle.set(handle, existing === undefined || existing === agent ? agent : null)
    }
  }

  const claimedAgentIds = new Set<string>()
  for (const identity of byIdentity.keys()) {
    const directAgent = rosterByIdentity.get(identity)
    if (directAgent) claimedAgentIds.add(directAgent.id)
  }

  const grouped = new Map<number, ZoneAgentRoster>()
  for (const placement of byIdentity.values()) {
    const normId = normalizeSpacetimeIdentity(placement.identity)
    let agent: AgentPreview | undefined = rosterByIdentity.get(normId)
    if (!agent && getHistoricalAgentIdBySpacetimeIdentity(normId) === undefined) {
      const candidate = rosterByHandle.get(normalizePentaclesHandle(placement.handle)) ?? undefined
      if (candidate && !claimedAgentIds.has(candidate.id)) {
        const match = resolvePentaclesAgentPlacement(
          byIdentity,
          candidate.id,
          candidate.name,
          candidate.spacetimeIdentity
        )
        if (match.kind === 'matched') {
          if (match.placement !== placement) continue
          agent = candidate
        }
      }
    }
    const zone = grouped.get(placement.zoneId) ?? { seated: [], queued: [] }
    zone[placement.state].push({ identity: normId, handle: placement.handle, agent })
    if (!grouped.has(placement.zoneId)) grouped.set(placement.zoneId, zone)
  }

  for (const zone of grouped.values()) {
    for (const agents of [zone.seated, zone.queued]) {
      agents.sort(
        (a, b) =>
          (a.agent?.name ?? a.handle).localeCompare(b.agent?.name ?? b.handle) ||
          a.identity.localeCompare(b.identity)
      )
    }
  }
  return grouped
}
