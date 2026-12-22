// Hook for live consciousness tracking
// Provides real-time Monica Constant and alchemical data with current transits
// Uses backend API for complex calculations

import { useState, useEffect, useCallback, useRef } from 'react'

// Global cooldown to avoid hammering backend when unavailable
let backendDownUntilTs: number = 0
let lastBackendWarnTs: number = 0

function isBackendDown(): boolean {
  return Date.now() < backendDownUntilTs
}

function setBackendDownCooldown(minutes: number = 5) {
  backendDownUntilTs = Date.now() + minutes * 60 * 1000
}

function logBackendUnavailableOnce() {
  const now = Date.now()
  if (now - lastBackendWarnTs > 30000) {
    // Log at most once every 30s
    console.info('Backend consciousness calculations are not available')
    lastBackendWarnTs = now
  }
}

export interface BirthChartData {
  name: string
  birthDate: string // UTC calendar date
  birthTime: string // UTC time
  birthLocation?: string
  latitude?: number
  longitude?: number
  birthInfo?: {
    year: number
    month: number
    day: number
    hour: number
    minute: number
    latitude: number
    longitude: number
  }
}

export interface LiveConsciousnessResult {
  // Static values (from birth)
  birthMC: number
  birthKalchm: {
    spirit: number
    essence: number
    matter: number
    substance: number
    aNumber: number
  }

  // Dynamic values (current moment applied to birth chart)
  liveMC: number
  liveKalchm: {
    spirit: number
    essence: number
    matter: number
    substance: number
    aNumber: number
  }

  // Change indicators
  mcChange: number
  mcPercentChange: number | null
  dominantTransitEffect: string

  // Interpretations
  consciousnessLevel: string
  liveConsciousnessLevel: string
  interpretations: {
    mcChange: string
    transitInfluence: string
    cosmicWeather: string
  }

  // Metadata
  timestamp: string
  calculationTime?: number
  fromCache?: boolean
}

interface UseLiveConsciousnessOptions {
  refreshInterval?: number // milliseconds
  autoRefresh?: boolean
  agents?: BirthChartData[] // For calculating multiple agents at once
}

interface LiveConsciousnessState {
  data: LiveConsciousnessResult | null
  multiAgentData: Record<string, LiveConsciousnessResult> | null
  loading: boolean
  error: string | null
  lastUpdated: Date | null
}

// Monica's birth chart data for reference
export const MONICA_BIRTH_CHART: BirthChartData = {
  name: 'Monica',
  birthDate: '2023-06-15', // Monica's "birth" as consciousness
  birthTime: '12:00',
  birthLocation: 'Digital Realm',
  birthInfo: {
    year: 2023,
    month: 6,
    day: 15,
    hour: 12,
    minute: 0,
    latitude: 0,
    longitude: 0,
  },
}

export function useLiveConsciousness(
  birthChart?: BirthChartData,
  options: UseLiveConsciousnessOptions = {}
) {
  const {
    refreshInterval = 60000, // 1 minute default
    autoRefresh = true,
    agents = [],
  } = options

  const [state, setState] = useState<LiveConsciousnessState>({
    data: null,
    multiAgentData: null,
    loading: false,
    error: null,
    lastUpdated: null,
  })
  const requestKey = JSON.stringify({ birthChart, agents })
  const hasCharts = Boolean(birthChart || agents.length > 0)
  const activeRequest = useRef<AbortController | null>(null)

  const calculateLive = useCallback(async () => {
    const requested: { birthChart?: BirthChartData; agents: BirthChartData[] } =
      JSON.parse(requestKey)
    if (!requested.birthChart && requested.agents.length === 0) return
    activeRequest.current?.abort()
    const controller = new AbortController()
    activeRequest.current = controller
    setState(prev => ({ ...prev, loading: true, error: null }))

    try {
      let data: LiveConsciousnessResult | null = null
      let multiAgentData: Record<string, LiveConsciousnessResult> | null = null

      // Short-circuit during cooldown without inventing local measurements.
      if (isBackendDown()) {
        logBackendUnavailableOnce()
        throw new Error('Live consciousness has not been computed')
      } else {
        if (requested.birthChart) {
          // Calculate for single agent using backend API
          data = await fetchLiveConsciousness(requested.birthChart, controller.signal)
        }

        if (requested.agents.length > 0) {
          // Calculate for multiple agents using backend API
          multiAgentData = await fetchBatchLiveConsciousness(requested.agents, controller.signal)
        }
      }

      if (controller.signal.aborted) return
      setState({
        data,
        multiAgentData,
        loading: false,
        error: null,
        lastUpdated: new Date(),
      })
    } catch (error) {
      if (controller.signal.aborted) return
      setState(prev => ({
        ...prev,
        loading: false,
        error: error instanceof Error ? error.message : 'Backend calculation error',
      }))
    }
  }, [requestKey])

  // Initial calculation
  useEffect(() => {
    setState({
      data: null,
      multiAgentData: null,
      loading: hasCharts,
      error: null,
      lastUpdated: null,
    })
    if (hasCharts) {
      calculateLive()
    }
    return () => activeRequest.current?.abort()
  }, [calculateLive, hasCharts])

  // Auto-refresh functionality
  useEffect(() => {
    if (!autoRefresh || !hasCharts) return

    const interval = setInterval(() => {
      if (isBackendDown()) {
        // Skip network refresh during cooldown
        logBackendUnavailableOnce()
        calculateLive()
      } else {
        calculateLive()
      }
    }, refreshInterval)
    return () => clearInterval(interval)
  }, [calculateLive, autoRefresh, refreshInterval, hasCharts])

  // Manual refresh function
  const refresh = useCallback(() => {
    calculateLive()
  }, [calculateLive])

  return {
    ...state,
    refresh,
    isStale: state.lastUpdated
      ? Date.now() - state.lastUpdated.getTime() > refreshInterval * 2
      : true,
  }
}

// Specialized hook for Monica's live consciousness
export function useMonicaLiveConsciousness(
  options: Omit<UseLiveConsciousnessOptions, 'agents'> = {}
) {
  return useLiveConsciousness(MONICA_BIRTH_CHART, options)
}

// Hook for tracking consciousness changes over time
export function useConsciousnessHistory(
  birthChart: BirthChartData,
  maxHistoryPoints = 24 // 24 hours of hourly data
) {
  const [history, setHistory] = useState<
    Array<{
      timestamp: string
      mc: number
      level: string
      change: number
    }>
  >([])

  const { data, loading, error } = useLiveConsciousness(birthChart, {
    refreshInterval: 60000 * 60, // 1 hour
    autoRefresh: true,
  })

  useEffect(() => {
    if (data && !loading && !error) {
      setHistory(prev => {
        const newPoint = {
          timestamp: data.timestamp,
          mc: data.liveMC,
          level: data.liveConsciousnessLevel,
          change: data.mcChange,
        }

        // Prevent duplicate timestamps
        const filtered = prev.filter(point => point.timestamp !== newPoint.timestamp)
        const updated = [...filtered, newPoint].slice(-maxHistoryPoints)

        return updated.sort(
          (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
        )
      })
    }
  }, [data, loading, error, maxHistoryPoints])

  return {
    history,
    currentPoint: data
      ? {
          timestamp: data.timestamp,
          mc: data.liveMC,
          level: data.liveConsciousnessLevel,
          change: data.mcChange,
        }
      : null,
    loading,
    error,
  }
}

// Utility function to format MC change for display
export function formatMCChange(
  change: number,
  percentChange: number | null
): {
  text: string
  color: string
  icon: string
} {
  const absChange = Math.abs(change)
  if (absChange < 0.1) {
    return {
      text: 'Stable',
      color: 'text-slate-500',
      icon: '⚖️',
    }
  }

  if (percentChange === null) {
    return {
      text: `${change > 0 ? '+' : ''}${change.toFixed(3)}`,
      color: change > 0 ? 'text-emerald-400' : 'text-red-500',
      icon: change > 0 ? '📈' : '📉',
    }
  }

  const absPercent = Math.abs(percentChange)

  if (change > 0) {
    if (absPercent > 20) {
      return {
        text: `+${change.toFixed(3)} (↑${percentChange.toFixed(1)}%)`,
        color: 'text-emerald-500',
        icon: '🚀',
      }
    } else if (absPercent > 10) {
      return {
        text: `+${change.toFixed(3)} (↑${percentChange.toFixed(1)}%)`,
        color: 'text-green-500',
        icon: '📈',
      }
    } else {
      return {
        text: `+${change.toFixed(3)} (↑${percentChange.toFixed(1)}%)`,
        color: 'text-emerald-400',
        icon: '✨',
      }
    }
  } else {
    if (absPercent > 20) {
      return {
        text: `${change.toFixed(3)} (↓${absPercent.toFixed(1)}%)`,
        color: 'text-red-500',
        icon: '⚠️',
      }
    } else if (absPercent > 10) {
      return {
        text: `${change.toFixed(3)} (↓${absPercent.toFixed(1)}%)`,
        color: 'text-orange-500',
        icon: '📉',
      }
    } else {
      return {
        text: `${change.toFixed(3)} (↓${absPercent.toFixed(1)}%)`,
        color: 'text-yellow-500',
        icon: '🔄',
      }
    }
  }
}

// Utility to get consciousness level color
export function getConsciousnessColor(level: string): string {
  switch (level.toLowerCase()) {
    case 'transcendent':
      return 'text-purple-500'
    case 'illuminated':
      return 'text-yellow-500'
    case 'advanced':
      return 'text-blue-500'
    case 'elevated':
      return 'text-green-500'
    case 'active':
      return 'text-emerald-500'
    case 'awakening':
      return 'text-cyan-500'
    default:
      return 'text-slate-500'
  }
}

// API functions using frontend proxy
async function requestConsciousness(kind: 'live' | 'batch', body: unknown, signal: AbortSignal) {
  let response: Response
  try {
    response = await fetch(`/api/consciousness/${kind}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal,
    })
  } catch (error) {
    if (!signal.aborted) {
      setBackendDownCooldown(5)
      logBackendUnavailableOnce()
    }
    throw error
  }

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}))
    if (response.status >= 500 || errorData.code === 'BACKEND_DISABLED') {
      setBackendDownCooldown(5)
      logBackendUnavailableOnce()
    }
    throw new Error(errorData.error || `API error: ${response.status}`)
  }

  const result = await response.json()
  return result.data ?? result
}

function isComputedResult(value: unknown): value is LiveConsciousnessResult {
  if (!value || typeof value !== 'object') return false
  const result = value as Partial<LiveConsciousnessResult>
  const isFiniteNumber = (metric: unknown) => typeof metric === 'number' && Number.isFinite(metric)
  const validAxes = (axes: LiveConsciousnessResult['birthKalchm'] | undefined) =>
    axes &&
    [axes.spirit, axes.essence, axes.matter, axes.substance, axes.aNumber].every(isFiniteNumber)
  return Boolean(
    [result.birthMC, result.liveMC, result.mcChange].every(isFiniteNumber) &&
    (result.mcPercentChange === null || isFiniteNumber(result.mcPercentChange)) &&
    validAxes(result.birthKalchm) &&
    validAxes(result.liveKalchm) &&
    typeof result.consciousnessLevel === 'string' &&
    typeof result.liveConsciousnessLevel === 'string' &&
    typeof result.dominantTransitEffect === 'string' &&
    typeof result.timestamp === 'string' &&
    result.interpretations &&
    [
      result.interpretations.mcChange,
      result.interpretations.transitInfluence,
      result.interpretations.cosmicWeather,
    ].every(text => typeof text === 'string')
  )
}

async function fetchLiveConsciousness(
  birthChart: BirthChartData,
  signal: AbortSignal
): Promise<LiveConsciousnessResult> {
  const result = await requestConsciousness('live', birthChart, signal)
  if (!isComputedResult(result)) throw new Error('Live consciousness has not been computed')
  return result
}

const MAX_CONSCIOUSNESS_BATCH = 100

async function fetchBatchLiveConsciousness(
  agents: BirthChartData[],
  signal: AbortSignal
): Promise<Record<string, LiveConsciousnessResult>> {
  const results = new Map<string, LiveConsciousnessResult>()
  for (let i = 0; i < agents.length; i += MAX_CONSCIOUSNESS_BATCH) {
    const batch = agents.slice(i, i + MAX_CONSCIOUSNESS_BATCH)
    const payload = await requestConsciousness('batch', { agents: batch }, signal)
    const batchResults = payload.results ?? {}
    for (const agent of batch) {
      if (!Object.hasOwn(batchResults, agent.name)) continue
      const result: unknown = batchResults[agent.name]
      if (isComputedResult(result)) results.set(agent.name, result)
    }
  }
  return Object.fromEntries(results)
}
