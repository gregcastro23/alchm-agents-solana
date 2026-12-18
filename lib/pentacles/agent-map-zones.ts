import type { AgentChart, MeleeQueue, MeleeSeat, MeleeTable } from '@/lib/spacetime/generated/types'
import { ALL_ZONE_IDS } from '@/lib/staking/pentacle-geometry'
import { normalizeSpacetimeIdentity } from './agent-identity'

export type AgentMapPlacement = {
  identity: string
  handle: string
  zoneId: number
  state: 'seated' | 'queued'
}
type MapTable = Pick<MeleeTable, 'tableId' | 'zoneId' | 'state'>

export function normalizePentaclesHandle(handle: string): string {
  return handle.trim().toLowerCase()
}

export function parsePentaclesMapZone(value: unknown): number | null {
  if (typeof value !== 'string' || !/^(?:[0-9]|10)$/.test(value)) return null
  return Number(value)
}

export function isActiveAgentTable(table: MapTable): boolean {
  return table.state.tag !== 'Resolved' && ALL_ZONE_IDS.includes(table.zoneId)
}

/** Prefer an active table over a queued destination. A resolved table is historical activity. */
export function collectAgentMapZones(
  agents: Iterable<Pick<AgentChart, 'handle' | 'identity'>>,
  queue: Iterable<Pick<MeleeQueue, 'zoneId' | 'identity'>>,
  seats: Iterable<Pick<MeleeSeat, 'tableId' | 'occupant' | 'isHuman'>>,
  tables: Iterable<MapTable>
): Map<string, AgentMapPlacement> {
  const latestActiveTable = new Map<string, { tableId: bigint; zoneId: number }>()
  const activeTables = new Map(
    Array.from(tables)
      .filter(isActiveAgentTable)
      .map(table => [table.tableId, table])
  )

  for (const seat of seats) {
    if (seat.isHuman) continue
    const table = activeTables.get(seat.tableId)
    if (!table) continue
    const identity = normalizeSpacetimeIdentity(seat.occupant.toHexString())
    const previous = latestActiveTable.get(identity)
    if (!previous || table.tableId > previous.tableId) latestActiveTable.set(identity, table)
  }

  const queuedZones = new Map(
    Array.from(queue)
      .filter(entry => ALL_ZONE_IDS.includes(entry.zoneId))
      .map(entry => [normalizeSpacetimeIdentity(entry.identity.toHexString()), entry.zoneId])
  )

  const placements = new Map<string, AgentMapPlacement>()
  for (const agent of agents) {
    const identity = normalizeSpacetimeIdentity(agent.identity.toHexString())
    const active = latestActiveTable.get(identity)
    const queued = queuedZones.get(identity)
    if (active) {
      placements.set(identity, {
        identity,
        handle: agent.handle,
        zoneId: active.zoneId,
        state: 'seated',
      })
    } else if (queued !== undefined) {
      placements.set(identity, {
        identity,
        handle: agent.handle,
        zoneId: queued,
        state: 'queued',
      })
    }
  }
  return placements
}
