import { act, renderHook } from '@testing-library/react'
import { Identity } from 'spacetimedb'
import { expect, it, vi } from 'vitest'
import { SPACETIME_TOKEN_STORAGE_KEY } from '@/lib/spacetime/config'
import { DbConnection } from '@/lib/spacetime/generated'
import { SpacetimeProvider, useSpacetime } from '@/lib/spacetime/SpacetimeContext'

it('retries after a failed dial and lets the map reconnect immediately after repeated failures', () => {
  vi.useFakeTimers()
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const attempts: {
    connection: DbConnection
    fail: () => void
    connect: (token: string) => void
  }[] = []
  type Builder = ReturnType<typeof DbConnection.builder>
  const mockBuilder = vi.spyOn(DbConnection, 'builder').mockImplementation(() => {
    let onConnect: Parameters<Builder['onConnect']>[0]
    let onError: Parameters<Builder['onConnectError']>[0]
    const connection = { disconnect: vi.fn() } as unknown as DbConnection
    const identity = Identity.fromString('1'.repeat(64))
    const builder = {
      withUri: () => builder,
      withDatabaseName: () => builder,
      withToken: () => builder,
      onConnect(callback: typeof onConnect) {
        onConnect = callback
        return builder
      },
      onConnectError(callback: typeof onError) {
        onError = callback
        return builder
      },
      onDisconnect: () => builder,
      build() {
        attempts.push({
          connection,
          fail: () => onError(connection, new Error('Feed unavailable')),
          connect: token => onConnect(connection, identity, token),
        })
        return connection
      },
    }
    return builder as unknown as Builder
  })
  const { result, unmount } = renderHook(useSpacetime, { wrapper: SpacetimeProvider })
  try {
    expect(result.current.status).toBe('connecting')
    act(() => attempts[0].fail())
    act(() => vi.advanceTimersByTime(1_000))
    act(() => attempts[1].fail())
    act(() => vi.advanceTimersByTime(2_000))
    act(() => attempts[2].fail())
    expect(result.current.status).toBe('degraded')

    act(() => result.current.retryConnection())
    expect(attempts).toHaveLength(4)
    act(() => attempts[2].connect('stale-token'))
    expect(result.current.connection).toBeNull()
    act(() => attempts[3].connect('current-token'))
    expect(result.current).toMatchObject({
      connection: attempts[3].connection,
      status: 'connected',
    })
    expect(localStorage.getItem(SPACETIME_TOKEN_STORAGE_KEY)).toBe('current-token')
    act(() => vi.advanceTimersByTime(30_000))
    expect(attempts).toHaveLength(4)
  } finally {
    unmount()
    mockBuilder.mockRestore()
    warning.mockRestore()
    localStorage.removeItem(SPACETIME_TOKEN_STORAGE_KEY)
    vi.useRealTimers()
  }
})
