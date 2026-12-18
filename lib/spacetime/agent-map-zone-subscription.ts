import {
  collectAgentMapZones,
  isActiveAgentTable,
  type AgentMapPlacement,
} from '@/lib/pentacles/agent-map-zones'
import { tables, type DbConnection, type SubscriptionHandle } from '@/lib/spacetime/generated'

export type AgentMapZoneState =
  | { state: 'loading' | 'unavailable' }
  | { state: 'ready'; placements: Map<string, AgentMapPlacement> }

const SUBSCRIPTION_TIMEOUT_MS = 15_000

export function subscribeToAgentMapZones(
  connection: DbConnection,
  onSnapshot: (snapshot: AgentMapZoneState) => void
): () => void {
  const { agent_chart, melee_queue, melee_seat, melee_table } = connection.db
  const observed = [agent_chart, melee_queue, melee_seat, melee_table]
  let baseSubscription: SubscriptionHandle | undefined
  let seatSubscription: SubscriptionHandle | undefined
  let seatScope: { key: string; applied: boolean } | undefined
  let timeout: ReturnType<typeof setTimeout> | undefined
  let baseApplied = false
  let syncQueued = false
  let stopped = false

  function stop() {
    if (stopped) return
    stopped = true
    clearTimeout(timeout)
    for (const table of observed) {
      table.removeOnInsert(scheduleSync)
      table.removeOnUpdate(scheduleSync)
      table.removeOnDelete(scheduleSync)
    }
    if (baseSubscription && !baseSubscription.isEnded()) baseSubscription.unsubscribe()
    if (seatSubscription && !seatSubscription.isEnded()) seatSubscription.unsubscribe()
  }

  function fail() {
    if (stopped) return
    stop()
    onSnapshot({ state: 'unavailable' })
  }

  function startTimeout() {
    clearTimeout(timeout)
    timeout = setTimeout(fail, SUBSCRIPTION_TIMEOUT_MS)
  }

  function sync() {
    const activeIds = Array.from(melee_table.iter())
      .filter(isActiveAgentTable)
      .map(table => table.tableId)
    const key = activeIds.map(String).sort().join(',')

    if (key !== seatScope?.key) {
      // The table cache supplies the current IDs. The indexed seat queries skip completed games.
      const scope = { key, applied: activeIds.length === 0 }
      seatScope = scope
      if (seatSubscription && !seatSubscription.isEnded()) seatSubscription.unsubscribe()
      seatSubscription = undefined

      if (!scope.applied) {
        onSnapshot({ state: 'loading' })
        startTimeout()
        seatSubscription = connection
          .subscriptionBuilder()
          .onApplied(() => {
            if (seatScope !== scope) return
            scope.applied = true
            scheduleSync()
          })
          .onError(() => {
            if (seatScope === scope) fail()
          })
          .subscribe(
            activeIds.map(tableId =>
              tables.melee_seat.where(seat => seat.tableId.eq(tableId).and(seat.isHuman.eq(false)))
            )
          )
      }
    }

    if (!seatScope?.applied) return
    clearTimeout(timeout)
    onSnapshot({
      state: 'ready',
      placements: collectAgentMapZones(
        agent_chart.iter(),
        melee_queue.iter(),
        melee_seat.iter(),
        melee_table.iter()
      ),
    })
  }

  function scheduleSync() {
    if (stopped || !baseApplied || syncQueued) return
    syncQueued = true
    queueMicrotask(() => {
      syncQueued = false
      if (stopped) return
      try {
        sync()
      } catch {
        fail()
      }
    })
  }

  for (const table of observed) {
    table.onInsert(scheduleSync)
    table.onUpdate(scheduleSync)
    table.onDelete(scheduleSync)
  }

  startTimeout()
  try {
    baseSubscription = connection
      .subscriptionBuilder()
      .onApplied(() => {
        baseApplied = true
        scheduleSync()
      })
      .onError(fail)
      .subscribe([tables.agent_chart, tables.melee_queue, tables.melee_table])
  } catch {
    fail()
  }

  return stop
}
