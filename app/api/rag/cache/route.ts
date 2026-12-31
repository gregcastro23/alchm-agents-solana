/**
 * RAG Cache Statistics API
 *
 * GET /api/rag/cache - Get cache statistics
 * DELETE /api/rag/cache - Clear cache
 */

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { ragCache } from '@/lib/rag/rag-cache'
import { recordAdminAction } from '@/lib/admin/audit'
import { requireAdminOrService, toAdminAuditActor } from '@/lib/security/privileged-api-auth'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }
const CacheInvalidationSchema = z.union([
  z.object({
    agentId: z.string().refine(value => value.trim().length > 0),
    clearAll: z.literal(false).optional(),
  }),
  z.object({ clearAll: z.literal(true), agentId: z.undefined().optional() }),
])
const BackendInvalidationSchema = z.object({
  agentId: z.string(),
  deletedChunks: z.number().int().safe().nonnegative(),
  remainingChunks: z.number().int().safe().nonnegative(),
})

/**
 * GET /api/rag/cache
 * Get cache statistics
 */
export async function GET(request: NextRequest) {
  const access = await requireAdminOrService(request)
  if (!access.ok) return access.response

  try {
    const stats = ragCache.getStats()

    return NextResponse.json(
      {
        success: true,
        stats: {
          ...stats,
          // Add computed metrics
          avgHitsPerEntry: stats.cacheSize > 0 ? stats.totalHits / stats.cacheSize : 0,
          memoryUsageEstimate: `~${Math.round(stats.cacheSize * 2)}KB`, // Rough estimate
        },
      },
      { headers: NO_STORE }
    )
  } catch (error) {
    console.error('[RAG Cache API] Failed to get stats:', error)
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to get cache stats',
      },
      { status: 500, headers: NO_STORE }
    )
  }
}

/**
 * DELETE /api/rag/cache
 * Clear cache (admin only in production)
 */
export async function DELETE(request: NextRequest) {
  const access = await requireAdminOrService(request)
  if (!access.ok) return access.response

  try {
    const audit = await recordAdminAction(toAdminAuditActor(access), {
      action: 'rag.cache.clear.requested',
      targetType: 'rag_cache',
      targetId: 'all',
      before: { stats: ragCache.getStats() },
      after: { cacheSize: 0 },
    })
    if (!audit.recorded) {
      return NextResponse.json(
        { success: false, error: `Mandatory audit write failed: ${audit.reason}` },
        { status: 503, headers: NO_STORE }
      )
    }

    ragCache.clear()

    return NextResponse.json(
      {
        success: true,
        message: 'Cache cleared successfully',
        audit,
      },
      { headers: NO_STORE }
    )
  } catch (error) {
    console.error('[RAG Cache API] Failed to clear cache:', error)
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to clear cache',
      },
      { status: 500, headers: NO_STORE }
    )
  }
}

/**
 * POST /api/rag/cache/invalidate
 * Invalidate specific cache entries
 */
export async function POST(request: NextRequest) {
  const access = await requireAdminOrService(request)
  if (!access.ok) return access.response

  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return NextResponse.json(
      { success: false, error: 'Invalid JSON body' },
      { status: 400, headers: NO_STORE }
    )
  }

  try {
    const parsed = CacheInvalidationSchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: 'Invalid request: provide agentId or clearAll=true',
        },
        { status: 400, headers: NO_STORE }
      )
    }

    const body = parsed.data
    const targetId = body.agentId ?? 'all'
    const audit = await recordAdminAction(toAdminAuditActor(access), {
      action: body.agentId ? 'rag.cache.invalidate-agent.requested' : 'rag.cache.clear.requested',
      targetType: 'rag_cache',
      targetId,
      before: { stats: ragCache.getStats() },
      after: body.agentId ? { agentId: targetId, invalidated: true } : { cacheSize: 0 },
    })
    if (!audit.recorded) {
      return NextResponse.json(
        { success: false, error: `Mandatory audit write failed: ${audit.reason}` },
        { status: 503, headers: NO_STORE }
      )
    }

    // Support invalidating by agent or query pattern
    if (body.agentId) {
      const agentId = body.agentId

      // 1. Clear the in-memory rag-cache entries for this agent. This
      //    is the fast path that affects subsequent chats on this Next
      //    instance immediately.
      const inMemoryRemoved = await ragCache.invalidateAgent(agentId)

      // 2. Fire-and-not-quite-forget the backend ChromaDB invalidation.
      //    Failure here doesn't break the in-memory invalidation that
      //    already succeeded — we report the partial result so the
      //    caller can decide to retry the backend hop separately.
      let backendResult: { deletedChunks: number; remainingChunks: number } | null = null
      let backendError: string | null = null
      try {
        const backendUrl =
          process.env.NEXT_PUBLIC_BACKEND_URL ||
          process.env.PLANETARY_AGENTS_BACKEND_URL ||
          'http://localhost:8000'
        const internalSecret = process.env.INTERNAL_API_SECRET
        if (!internalSecret) {
          backendError = 'INTERNAL_API_SECRET missing — ChromaDB invalidation skipped.'
        } else {
          const response = await fetch(
            `${backendUrl.replace(/\/$/, '')}/api/rag/agents/${encodeURIComponent(agentId)}`,
            {
              method: 'DELETE',
              headers: {
                'X-Internal-Secret': internalSecret,
              },
              signal: AbortSignal.timeout(10_000),
            }
          )
          if (response.ok) {
            const payload: unknown = await response.json().catch(() => null)
            const result = BackendInvalidationSchema.safeParse(payload)
            if (result.success && result.data.agentId === agentId) {
              const { deletedChunks, remainingChunks } = result.data
              backendResult = { deletedChunks, remainingChunks }
            } else {
              backendError = 'Invalid backend ChromaDB invalidation response'
            }
          } else {
            const errorText = await response.text().catch(() => '')
            console.error(`[RAG Cache API] Backend responded ${response.status}:`, errorText)
            backendError = `Backend responded ${response.status}`
          }
        }
      } catch (err) {
        console.error('[RAG Cache API] Backend invalidation error:', err)
        backendError = 'Backend ChromaDB invalidation failed'
      }

      return NextResponse.json(
        {
          success: backendError === null,
          agentId,
          inMemoryRemoved,
          chromaDb: backendResult ?? { error: backendError },
          audit,
        },
        { headers: NO_STORE }
      )
    }

    if (body.clearAll) {
      ragCache.clear()
      return NextResponse.json(
        {
          success: true,
          message: 'All cache entries cleared',
          audit,
        },
        { headers: NO_STORE }
      )
    }

    return NextResponse.json(
      { success: false, error: 'Invalid cache invalidation request' },
      { status: 400, headers: NO_STORE }
    )
  } catch (error) {
    console.error('[RAG Cache API] Failed to invalidate cache:', error)
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to invalidate cache',
      },
      { status: 500, headers: NO_STORE }
    )
  }
}
