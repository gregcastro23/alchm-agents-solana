import {
  collectAgentMapZones,
  isActiveAgentTable,
  type AgentMapPlacement,
} from '@/lib/pentacles/agent-map-zones'
import { tables, type DbConnection, type SubscriptionHandle } from '@/lib/spacetime/generated'

export type AgentMapZoneState =
  | { state: 'loading' | 'unavailable' }
  | { state: 'ready'; placements: Map<string, AgentMapPlacement>; refreshing?: true }

interface SeatScope {
  key: string
  tableIds: Set<bigint>
  subscription?: SubscriptionHandle
}

const SUBSCRIPTION_TIMEOUT_MS = 15_000

export function subscribeToAgentMapZones(
  connection: DbConnection,
  onSnapshot: (snapshot: AgentMapZoneState) => void
): () => void {
  const { agent_chart, melee_queue, melee_seat, melee_table } = connection.db
  const observed = [agent_chart, melee_queue, melee_seat, melee_table]
  let baseSubscription: SubscriptionHandle | undefined
  let activeScope: SeatScope | undefined
  let pendingScope: SeatScope | undefined
  let lastSnapshot: AgentMapZoneState | undefined
  let timeout: ReturnType<typeof setTimeout> | undefined
  let baseApplied = false
  let syncQueued = false
  let stopped = false

  function unsubscribe(subscription?: SubscriptionHandle) {
    if (!subscription || subscription.isEnded()) return
    try {
      subscription.unsubscribe()
    } catch {
      // The connection may close while its subscriptions are being released.
    }
  }

  function clearWatchdog() {
    clearTimeout(timeout)
    timeout = undefined
  }

  function publish(snapshot: AgentMapZoneState) {
    if (lastSnapshot?.state === snapshot.state) {
      if (lastSnapshot.state !== 'ready' || snapshot.state !== 'ready') return
      const previous = lastSnapshot
      if (
        previous.refreshing === snapshot.refreshing &&
        previous.placements.size === snapshot.placements.size &&
        Array.from(snapshot.placements).every(([key, placement]) => {
          const existing = previous.placements.get(key)
          return (
            existing?.identity === placement.identity &&
            existing.handle === placement.handle &&
            existing.zoneId === placement.zoneId &&
            existing.state === placement.state
          )
        })
      )
        return
    }
    lastSnapshot = snapshot
    onSnapshot(snapshot)
  }

  function stop() {
    if (stopped) return
    stopped = true
    clearWatchdog()
    for (const table of observed) {
      table.removeOnInsert(scheduleSync)
      table.removeOnUpdate(scheduleSync)
      table.removeOnDelete(scheduleSync)
    }
    unsubscribe(baseSubscription)
    unsubscribe(activeScope?.subscription)
    unsubscribe(pendingScope?.subscription)
  }

  function fail() {
    if (stopped) return
    stop()
    publish({ state: 'unavailable' })
  }

  function startTimeout() {
    // Changes to the requested scope must not indefinitely postpone its deadline.
    if (timeout === undefined) timeout = setTimeout(fail, SUBSCRIPTION_TIMEOUT_MS)
  }

  function sync() {
    const activeIds = Array.from(melee_table.iter())
      .filter(isActiveAgentTable)
      .map(table => table.tableId)
    const key = activeIds.map(String).sort().join(',')

    if (pendingScope && pendingScope.key !== key) {
      const obsolete = pendingScope
      pendingScope = undefined
      unsubscribe(obsolete.subscription)
    }

    if (activeIds.length === 0) {
      unsubscribe(activeScope?.subscription)
      activeScope = undefined
    } else if (activeScope?.key !== key && !pendingScope) {
      // Keep confirmed seats in the cache until their replacement has been applied.
      const scope: SeatScope = { key, tableIds: new Set(activeIds) }
      pendingScope = scope
      startTimeout()
      scope.subscription = connection
        .subscriptionBuilder()
        .onApplied(() => {
          if (stopped || pendingScope !== scope) return
          const previous = activeScope
          activeScope = scope
          pendingScope = undefined
          unsubscribe(previous?.subscription)
          scheduleSync()
        })
        .onError(() => {
          if (pendingScope === scope || activeScope === scope) fail()
        })
        .subscribe(
          activeIds.map(tableId =>
            tables.melee_seat.where(seat => seat.tableId.eq(tableId).and(seat.isHuman.eq(false)))
          )
        )
    }

    if (!pendingScope) clearWatchdog()
    const refreshing = activeIds.some(id => !activeScope?.tableIds.has(id))
    if (refreshing && lastSnapshot?.state !== 'ready') {
      publish({ state: 'loading' })
      return
    }

    publish({
      state: 'ready',
      ...(refreshing ? { refreshing: true as const } : {}),
      placements: collectAgentMapZones(
        agent_chart.iter(),
        melee_queue.iter(),
        Array.from(melee_seat.iter()).filter(seat => activeScope?.tableIds.has(seat.tableId)),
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
        if (stopped) return
        clearWatchdog()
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
