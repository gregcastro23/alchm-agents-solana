'use client'

import { useCallback, useEffect, useState } from 'react'
import type { DbConnection } from '@/lib/spacetime/generated'
import {
  subscribeToAgentMapZones,
  type AgentMapZoneState,
} from '@/lib/spacetime/agent-map-zone-subscription'
import { useSpacetime } from '@/lib/spacetime/SpacetimeContext'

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
    return subscribeToAgentMapZones(connection, result =>
      setSnapshot({ connection, attempt, result })
    )
  }, [connection, attempt])

  if (status === 'disabled') return { state: 'unavailable' }
  if (status === 'degraded') return { state: 'unavailable', retry }
  const result =
    snapshot?.connection === connection && snapshot.attempt === attempt
      ? snapshot.result
      : { state: 'loading' as const }
  return { ...result, retry }
}
