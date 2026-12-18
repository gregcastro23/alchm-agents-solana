'use client'

import { useCallback, useEffect, useState } from 'react'
import type { DbConnection } from '@/lib/spacetime/generated'
import {
  subscribeToAgentMapZones,
  type AgentMapZoneState,
} from '@/lib/spacetime/agent-map-zone-subscription'
import { useSpacetime } from '@/lib/spacetime/SpacetimeContext'

const SUBSCRIPTION_RETRY_DELAYS_MS = [1_000, 2_000]

export function useAgentMapZones(): AgentMapZoneState & { retry?: () => void } {
  const { connection, status, retryConnection } = useSpacetime()
  const [attempt, setAttempt] = useState(0)
  const [snapshot, setSnapshot] = useState<{
    connection: DbConnection
    attempt: number
    result: AgentMapZoneState
  }>()

  const retry = useCallback(() => {
    if (connection) setAttempt(previous => previous + 1)
    else retryConnection()
  }, [connection, retryConnection])

  useEffect(() => {
    if (!connection) return
    let disposed = false
    let failures = 0
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    let unsubscribe: (() => void) | undefined

    const subscribe = () => {
      if (disposed) return
      unsubscribe?.()
      setSnapshot({ connection, attempt, result: { state: 'loading' } })
      unsubscribe = subscribeToAgentMapZones(connection, result => {
        if (disposed) return
        setSnapshot({ connection, attempt, result })
        if (result.state === 'ready' && !result.refreshing) failures = 0
        if (result.state === 'unavailable') {
          const delay = SUBSCRIPTION_RETRY_DELAYS_MS[failures++]
          if (delay !== undefined) retryTimer = setTimeout(subscribe, delay)
        }
      })
    }

    subscribe()
    return () => {
      disposed = true
      clearTimeout(retryTimer)
      unsubscribe?.()
    }
  }, [connection, attempt])

  if (status === 'disabled') return { state: 'unavailable' }
  if (status === 'degraded') return { state: 'unavailable', retry }
  const result =
    snapshot?.connection === connection && snapshot.attempt === attempt
      ? snapshot.result
      : { state: 'loading' as const }
  return { ...result, retry }
}
