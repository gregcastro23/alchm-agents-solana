import { Identity, toSql } from 'spacetimedb'
import { describe, expect, it, vi } from 'vitest'
import type { DbConnection } from '@/lib/spacetime/generated'
import {
  subscribeToAgentMapZones,
  type AgentMapZoneState,
} from '@/lib/spacetime/agent-map-zone-subscription'

function tableCache<Row>(rows: Row[]) {
  const listeners = new Set<() => void>()
  return {
    iter: () => rows.values(),
    onInsert: listeners.add.bind(listeners),
    onUpdate: listeners.add.bind(listeners),
    onDelete: listeners.add.bind(listeners),
    removeOnInsert: listeners.delete.bind(listeners),
    removeOnUpdate: listeners.delete.bind(listeners),
    removeOnDelete: listeners.delete.bind(listeners),
    update(next: Row[]) {
      rows = next
      for (const listener of listeners) listener()
    },
  }
}

function fixture() {
  const identity = Identity.fromString('1'.repeat(64))
  const active = { tableId: 41n, zoneId: 5, state: { tag: 'Seated' } }
  const resolved = { ...active, state: { tag: 'Resolved' } }
  const db = {
    agent_chart: tableCache([{ identity, handle: 'Plato' }]),
    melee_queue: tableCache([{ identity, zoneId: 0 }]),
    melee_seat: tableCache([{ tableId: active.tableId, occupant: identity, isHuman: false }]),
    melee_table: tableCache([active, { ...resolved, tableId: 20n }]),
  }
  const subscriptions: { apply: () => void; unsubscribe: () => void; sql: string[] }[] = []
  const connection = {
    db,
    subscriptionBuilder() {
      let apply: () => void
      const builder = {
        onApplied(callback: () => void) {
          apply = callback
          return builder
        },
        onError: () => builder,
        subscribe(queries: Parameters<typeof toSql>[0][]) {
          const unsubscribe = vi.fn()
          subscriptions.push({ apply, unsubscribe, sql: queries.map(toSql) })
          return { isEnded: () => false, unsubscribe }
        },
      }
      return builder
    },
  } as unknown as DbConnection
  const snapshots: AgentMapZoneState[] = []
  const stop = subscribeToAgentMapZones(connection, snapshot => snapshots.push(snapshot))
  return { db, subscriptions, snapshots, stop, active, resolved }
}

describe('live Pentacles placement subscription', () => {
  it('requests only the current tables’ bot seats and ignores callbacks from the previous scope', async () => {
    const { db, subscriptions, snapshots, stop, active, resolved } = fixture()
    try {
      subscriptions[0].apply()
      await Promise.resolve()
      expect(snapshots.at(-1)).toEqual({ state: 'loading' })
      expect(subscriptions[1].sql).toHaveLength(1)
      expect(subscriptions[1].sql[0]).toMatch(/table_id"? = 41\b/)
      expect(subscriptions[1].sql[0]).toMatch(/is_human"? = false/i)

      db.melee_table.update([resolved, { ...active, tableId: 92n }])
      await Promise.resolve()
      expect(subscriptions[1].unsubscribe).toHaveBeenCalledOnce()
      expect(subscriptions[2].sql[0]).toMatch(/table_id"? = 92\b/)

      subscriptions[1].apply()
      await Promise.resolve()
      expect(snapshots.at(-1)).toEqual({ state: 'loading' })

      subscriptions[2].apply()
      await Promise.resolve()
      expect(snapshots.at(-1)).toEqual({
        state: 'ready',
        placements: new Map([
          [
            '1'.repeat(64),
            { identity: '1'.repeat(64), handle: 'Plato', zoneId: 0, state: 'queued' },
          ],
        ]),
      })
    } finally {
      stop()
    }
  })

  it('reports an unanswered subscription as unavailable and releases it', () => {
    vi.useFakeTimers()
    const { subscriptions, snapshots, stop } = fixture()
    try {
      vi.advanceTimersByTime(15_000)
      expect(snapshots).toEqual([{ state: 'unavailable' }])
      expect(subscriptions[0].unsubscribe).toHaveBeenCalledOnce()
    } finally {
      stop()
      vi.useRealTimers()
    }
  })

  it('keeps confirmed placements while changing seat subscriptions and ignores obsolete callbacks', async () => {
    const { db, subscriptions, snapshots, stop, active } = fixture()
    const placements = new Map([
      ['1'.repeat(64), { identity: '1'.repeat(64), handle: 'Plato', zoneId: 5, state: 'seated' }],
    ])
    try {
      subscriptions[0].apply()
      await Promise.resolve()
      subscriptions[1].apply()
      await Promise.resolve()
      expect(snapshots.at(-1)).toEqual({ state: 'ready', placements })

      db.melee_table.update([active, { ...active, tableId: 92n }])
      await Promise.resolve()
      expect(subscriptions[1].unsubscribe).not.toHaveBeenCalled()
      expect(snapshots.at(-1)).toEqual({ state: 'ready', placements, refreshing: true })

      db.melee_table.update([active, { ...active, tableId: 93n }])
      await Promise.resolve()
      expect(subscriptions[2].unsubscribe).toHaveBeenCalledOnce()
      expect(subscriptions[1].unsubscribe).not.toHaveBeenCalled()
      subscriptions[2].apply()
      await Promise.resolve()
      expect(snapshots.at(-1)).toEqual({ state: 'ready', placements, refreshing: true })

      subscriptions[3].apply()
      await Promise.resolve()
      expect(subscriptions[1].unsubscribe).toHaveBeenCalledOnce()
      expect(snapshots.at(-1)).toEqual({ state: 'ready', placements })

      const count = snapshots.length
      db.melee_table.update([active, { ...active, tableId: 93n }])
      await Promise.resolve()
      expect(snapshots).toHaveLength(count)

      db.melee_table.update([active])
      await Promise.resolve()
      expect(snapshots.at(-1)).toEqual({ state: 'ready', placements })
      expect(subscriptions[3].unsubscribe).not.toHaveBeenCalled()
      subscriptions[4].apply()
      await Promise.resolve()
      expect(subscriptions[3].unsubscribe).toHaveBeenCalledOnce()
      expect(snapshots).toHaveLength(count)
    } finally {
      stop()
    }
  })

  it('does not extend the subscription deadline when active tables keep changing', async () => {
    vi.useFakeTimers()
    const { db, subscriptions, snapshots, stop, active } = fixture()
    try {
      subscriptions[0].apply()
      await Promise.resolve()
      vi.advanceTimersByTime(10_000)
      db.melee_table.update([{ ...active, tableId: 92n }])
      await Promise.resolve()
      vi.advanceTimersByTime(5_000)
      expect(snapshots.at(-1)).toEqual({ state: 'unavailable' })
      expect(subscriptions[2].unsubscribe).toHaveBeenCalledOnce()
    } finally {
      stop()
      vi.useRealTimers()
    }
  })
})
