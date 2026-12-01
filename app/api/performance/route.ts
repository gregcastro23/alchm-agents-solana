import { NextResponse } from 'next/server'
import { z } from 'zod'
import { recordAdminAction } from '@/lib/admin/audit'
import { PerformanceCache, performanceCache } from '@/lib/performance-cache'
import { requireAdminOrService, toAdminAuditActor } from '@/lib/security/privileged-api-auth'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }
const CacheTypeSchema = z.enum(['planetary', 'alchemical', 'elemental'])
const PerformancePostSchema = z.object({
  action: z.enum(['benchmark', 'clear']),
  type: CacheTypeSchema.optional(),
})

// Performance monitoring API endpoint
export async function GET(req: Request) {
  const access = await requireAdminOrService(req)
  if (!access.ok) return access.response

  try {
    const { searchParams } = new URL(req.url)
    const action = searchParams.get('action')

    if (action === 'stats') {
      // Return cache statistics
      const stats = performanceCache.getStats()

      return NextResponse.json(
        {
          success: true,
          stats: {
            ...stats,
            performance: {
              cacheHitRatio: calculateCacheHitRatio(stats),
              averageAge: calculateAverageAge(stats.entries),
              expiredEntries: stats.entries.filter(entry => entry.expired).length,
              activeEntries: stats.entries.filter(entry => !entry.expired).length,
            },
          },
        },
        { headers: NO_STORE }
      )
    }

    if (action === 'clear') {
      return NextResponse.json(
        {
          success: false,
          error: 'Use DELETE /api/performance to clear cache',
        },
        { status: 405, headers: { ...NO_STORE, Allow: 'GET, POST, DELETE' } }
      )
    }

    return NextResponse.json(
      {
        success: true,
        info: {
          description: 'Performance Monitoring API',
          endpoints: {
            'GET /api/performance?action=stats': 'Get cache statistics',
            'DELETE /api/performance': 'Clear all cache',
            'DELETE /api/performance?type=planetary': 'Clear planetary cache',
            'DELETE /api/performance?type=alchemical': 'Clear alchemical cache',
            'DELETE /api/performance?type=elemental': 'Clear elemental cache',
          },
        },
      },
      { headers: NO_STORE }
    )
  } catch (error) {
    console.error('Performance API error:', error)
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to process performance request',
      },
      { status: 500, headers: NO_STORE }
    )
  }
}

export async function DELETE(req: Request) {
  const access = await requireAdminOrService(req)
  if (!access.ok) return access.response

  try {
    const { searchParams } = new URL(req.url)
    const rawType = searchParams.get('type')
    let type: z.infer<typeof CacheTypeSchema> | undefined
    if (rawType !== null && rawType !== '') {
      const parsed = CacheTypeSchema.safeParse(rawType)
      if (!parsed.success) {
        return NextResponse.json(
          { success: false, error: 'Invalid cache type' },
          { status: 400, headers: NO_STORE }
        )
      }
      type = parsed.data
    }

    const audit = await recordAdminAction(toAdminAuditActor(access), {
      action: 'performance.cache.clear',
      targetType: 'performance_cache',
      targetId: type ?? 'all',
    })
    if (!audit.recorded) {
      return NextResponse.json(
        { success: false, error: 'Audit log unavailable; mutation aborted' },
        { status: 503, headers: NO_STORE }
      )
    }

    if (type) {
      performanceCache.clearType(type)
      return NextResponse.json(
        { success: true, message: `Cleared ${type} cache` },
        { headers: NO_STORE }
      )
    }

    performanceCache.clear()
    return NextResponse.json({ success: true, message: 'Cleared all cache' }, { headers: NO_STORE })
  } catch (error) {
    console.error('Performance DELETE API error:', error)
    return NextResponse.json(
      { success: false, error: 'Failed to clear cache' },
      { status: 500, headers: NO_STORE }
    )
  }
}

// Cache performance tracking
interface CacheMetrics {
  hits: number
  misses: number
  totalRequests: number
  startTime: number
}

// In-memory cache metrics (in production, this should be persisted)
let cacheMetrics: CacheMetrics = {
  hits: 0,
  misses: 0,
  totalRequests: 0,
  startTime: Date.now(),
}

// Helper functions for performance calculations
function calculateCacheHitRatio(stats: any): string {
  // Use actual tracked metrics if available
  if (cacheMetrics.totalRequests > 0) {
    const ratio = (cacheMetrics.hits / cacheMetrics.totalRequests) * 100
    return `${ratio.toFixed(1)}%`
  }

  // Fallback to estimated ratio based on cache content
  const activeEntries = stats.entries
    ? stats.entries.filter((entry: any) => !entry.expired).length
    : 0
  const totalEntries = stats.size || 0

  if (totalEntries === 0) return '0%'

  const ratio = (activeEntries / totalEntries) * 100
  return `${ratio.toFixed(1)}%`
}

// Functions to track cache performance (should be called by cache operations)
function recordCacheHit(): void {
  cacheMetrics.hits++
  cacheMetrics.totalRequests++
}

function recordCacheMiss(): void {
  cacheMetrics.misses++
  cacheMetrics.totalRequests++
}

function getCacheMetrics(): CacheMetrics {
  return { ...cacheMetrics }
}

function resetCacheMetrics(): void {
  cacheMetrics = {
    hits: 0,
    misses: 0,
    totalRequests: 0,
    startTime: Date.now(),
  }
}

function calculateAverageAge(entries: any[]): number {
  if (entries.length === 0) return 0

  const totalAge = entries.reduce((sum, entry) => sum + entry.age, 0)
  return Math.round(totalAge / entries.length)
}

// POST endpoint for performance actions
export async function POST(req: Request) {
  const access = await requireAdminOrService(req)
  if (!access.ok) return access.response

  let rawBody: unknown
  try {
    rawBody = await req.json()
  } catch {
    return NextResponse.json(
      { success: false, error: 'Invalid JSON body' },
      { status: 400, headers: NO_STORE }
    )
  }

  const parsed = PerformancePostSchema.safeParse(rawBody)
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: 'Unknown or invalid action' },
      { status: 400, headers: NO_STORE }
    )
  }

  try {
    const { action, type } = parsed.data
    const audit = await recordAdminAction(toAdminAuditActor(access), {
      action: `performance.${action}`,
      targetType: 'performance_cache',
      targetId: action === 'clear' ? (type ?? 'all') : 'benchmark',
    })
    if (!audit.recorded) {
      return NextResponse.json(
        { success: false, error: 'Audit log unavailable; mutation aborted' },
        { status: 503, headers: NO_STORE }
      )
    }

    if (action === 'clear') {
      if (type) {
        performanceCache.clearType(type)
        return NextResponse.json(
          { success: true, message: `Cleared ${type} cache` },
          { headers: NO_STORE }
        )
      }
      performanceCache.clear()
      return NextResponse.json(
        { success: true, message: 'Cleared all cache' },
        { headers: NO_STORE }
      )
    }

    // Run a simple benchmark test in an isolated cache instance so the live cache is untouched
    const startTime = Date.now()
    const benchmarkCache = new PerformanceCache()

    // Simulate some cache operations
    const testData = { test: 'benchmark', timestamp: Date.now() }

    for (let i = 0; i < 100; i++) {
      benchmarkCache.set(`benchmark-${i}`, testData)
      benchmarkCache.get(`benchmark-${i}`)
    }

    const endTime = Date.now()
    const duration = endTime - startTime

    return NextResponse.json(
      {
        success: true,
        benchmark: {
          operations: 200, // 100 sets + 100 gets
          duration: `${duration}ms`,
          operationsPerSecond: duration > 0 ? Math.round(200 / (duration / 1000)) : 200,
        },
      },
      { headers: NO_STORE }
    )
  } catch (error) {
    console.error('Performance POST API error:', error)
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to process performance action',
      },
      { status: 500, headers: NO_STORE }
    )
  }
}
