'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { getSpacetimeConfig, SPACETIME_TOKEN_STORAGE_KEY } from './config'
import { DbConnection } from './generated'

export type SpacetimeStatus = 'disabled' | 'connecting' | 'connected' | 'degraded'

interface SpacetimeContextValue {
  connection: DbConnection | null
  status: SpacetimeStatus
  identityHex: string | null
  retryConnection: () => void
}

const SpacetimeContext = createContext<SpacetimeContextValue>({
  connection: null,
  status: 'disabled',
  identityHex: null,
  retryConnection: () => {},
})

const DEGRADED_AFTER_FAILURES = 3
const CONNECT_TIMEOUT_MS = 10_000
const BACKOFF_BASE_MS = 1_000
const BACKOFF_CAP_MS = 30_000

function readStoredToken(): string | undefined {
  if (typeof window === 'undefined') return undefined
  try {
    return window.localStorage.getItem(SPACETIME_TOKEN_STORAGE_KEY) ?? undefined
  } catch {
    return undefined
  }
}

function storeToken(token: string) {
  try {
    window.localStorage.setItem(SPACETIME_TOKEN_STORAGE_KEY, token)
  } catch {
    // ignore
  }
}

export function SpacetimeProvider({ children }: { children: ReactNode }) {
  const config = useMemo(() => getSpacetimeConfig(), [])
  const [status, setStatus] = useState<SpacetimeStatus>(config ? 'connecting' : 'disabled')
  const [connection, setConnection] = useState<DbConnection | null>(null)
  const [identityHex, setIdentityHex] = useState<string | null>(null)
  const [connectionAttempt, setConnectionAttempt] = useState(0)
  const retryConnection = useCallback(() => setConnectionAttempt(attempt => attempt + 1), [])

  useEffect(() => {
    if (!config) return
    let disposed = false
    let failures = 0
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    let connectTimer: ReturnType<typeof setTimeout> | undefined
    let activeConnection: DbConnection | undefined

    setStatus('connecting')
    setConnection(null)

    const connect = () => {
      if (disposed) return
      let failed = false
      const reconnect = (error?: string) => {
        if (disposed || failed) return
        failed = true
        clearTimeout(connectTimer)
        if (error) console.warn('[pa-spacetime] connection unavailable:', error)
        setConnection(null)
        failures += 1
        setStatus(failures >= DEGRADED_AFTER_FAILURES ? 'degraded' : 'connecting')
        const delay = Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** Math.min(failures - 1, 5))
        retryTimer = setTimeout(connect, delay)
      }

      try {
        connectTimer = setTimeout(() => {
          reconnect('Connection timed out')
          activeConnection?.disconnect()
        }, CONNECT_TIMEOUT_MS)
        activeConnection = DbConnection.builder()
          .withUri(config.uri)
          .withDatabaseName(config.moduleName)
          .withToken(readStoredToken())
          .onConnect((nextConnection, identity, token) => {
            if (disposed || failed) return
            clearTimeout(connectTimer)
            failures = 0
            storeToken(token)
            setIdentityHex(identity.toHexString())
            setConnection(nextConnection)
            setStatus('connected')
          })
          .onConnectError((_ctx, error) => reconnect(error.message))
          .onDisconnect(() => reconnect())
          .build()
      } catch (error) {
        reconnect(error instanceof Error ? error.message : undefined)
      }
    }

    connect()

    return () => {
      disposed = true
      clearTimeout(retryTimer)
      clearTimeout(connectTimer)
      try {
        activeConnection?.disconnect()
      } catch {
        // Already closed.
      }
    }
  }, [config, connectionAttempt])

  const value = useMemo(
    () => ({ connection, status, identityHex, retryConnection }),
    [connection, status, identityHex, retryConnection]
  )

  return <SpacetimeContext.Provider value={value}>{children}</SpacetimeContext.Provider>
}

export function useSpacetime(): SpacetimeContextValue {
  return useContext(SpacetimeContext)
}
