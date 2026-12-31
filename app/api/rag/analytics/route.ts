/**
 * RAG Analytics API
 * Endpoints for persisting and querying RAG analytics data
 */

import { NextRequest, NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { InputJsonSchema } from '@/lib/security/json-input'
import { RagAdminQuerySchema, isOrderedRagDateRange } from '@/lib/rag/admin-query-filters'
import { prisma } from '@/lib/db'
import { requireAdminOrService, requireUserOrService } from '@/lib/security/privileged-api-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NonblankString = z.string().refine(value => value.trim().length > 0)
const DatabaseCount = z.number().int().min(0).max(2147483647)
const FiniteNumber = z.number().finite()
const SourceSchema = z.object({
  documentId: NonblankString,
  agentId: NonblankString,
  agentName: NonblankString,
  title: z.string(),
  content: z.string(),
  relevanceScore: FiniteNumber,
  era: z.string().nullish(),
  category: z.string().nullish(),
  tags: z
    .array(z.string())
    .nullish()
    .transform(value => value ?? undefined),
  metadata: InputJsonSchema.nullish().transform(value => value ?? undefined),
})
const LogQuerySchema = z.object({
  agentId: NonblankString,
  agentName: NonblankString,
  query: NonblankString,
  queryLength: DatabaseCount,
  ragUsed: z.boolean(),
  sourcesRetrieved: DatabaseCount,
  retrievalTime: DatabaseCount,
  generationTime: DatabaseCount.nullish(),
  totalTime: DatabaseCount,
  success: z.boolean(),
  error: z.string().nullish(),
  relevanceScores: z.array(FiniteNumber),
  averageRelevance: FiniteNumber,
  sessionId: NonblankString,
  userId: NonblankString.nullish(),
  modelUsed: z.string().nullish(),
  temperature: FiniteNumber.nullish(),
  metadata: InputJsonSchema.nullish().transform(value => value ?? undefined),
  sources: z.array(SourceSchema).optional(),
})

/**
 * POST /api/rag/analytics - Log a RAG query
 */
export async function POST(request: NextRequest) {
  // Public gallery chat may be used before sign-in. The CUID returned below,
  // paired with the browser session id, is the anonymous feedback capability.
  const access = await requireUserOrService(request, { allowAnonymous: true })
  if (!access.ok) return access.response

  try {
    const rawBody: unknown = await request.json().catch(() => null)
    const parsed = LogQuerySchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid RAG query payload' }, { status: 400 })
    }
    const body = parsed.data

    // Create RAG query record with related sources
    const queryRecord = await prisma.rAGQuery.create({
      data: {
        agentId: body.agentId,
        agentName: body.agentName,
        query: body.query,
        queryLength: body.queryLength,
        ragUsed: body.ragUsed,
        sourcesRetrieved: body.sourcesRetrieved,
        retrievalTime: body.retrievalTime,
        generationTime: body.generationTime,
        totalTime: body.totalTime,
        success: body.success,
        error: body.error,
        relevanceScores: body.relevanceScores,
        avgRelevance: body.averageRelevance,
        sessionId: body.sessionId,
        // Browser input never chooses the stored identity. Service callers may
        // supply one when importing server-side telemetry.
        userId:
          access.kind === 'user' ? access.user.id : access.kind === 'service' ? body.userId : null,
        modelUsed: body.modelUsed,
        temperature: body.temperature,
        metadata: body.metadata,
        // Create related sources
        sources: body.sources
          ? {
              create: body.sources.map(source => ({
                documentId: source.documentId,
                agentId: source.agentId,
                agentName: source.agentName,
                title: source.title,
                content: source.content,
                relevanceScore: source.relevanceScore,
                era: source.era,
                category: source.category,
                tags: source.tags,
                metadata: source.metadata,
              })),
            }
          : undefined,
      },
      include: {
        sources: true,
      },
    })

    return NextResponse.json({
      success: true,
      queryId: queryRecord.id,
      sourcesCreated: queryRecord.sources.length,
    })
  } catch (error) {
    console.error('[RAG Analytics API] Error logging query:', error)
    return NextResponse.json(
      {
        error: 'Failed to log RAG query',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    )
  }
}

/**
 * GET /api/rag/analytics - Query analytics data
 */
export async function GET(request: NextRequest) {
  const access = await requireAdminOrService(request)
  if (!access.ok) return access.response

  try {
    const { searchParams } = new URL(request.url)
    const parsed = RagAdminQuerySchema.refine(isOrderedRagDateRange).safeParse(
      Object.fromEntries(searchParams)
    )
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid analytics query filters' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    const { agentId, startDate, endDate, limit, offset } = parsed.data

    // Build query filters
    const where: Prisma.RAGQueryWhereInput = {}
    if (agentId) where.agentId = agentId
    if (startDate || endDate) {
      where.timestamp = {
        ...(startDate ? { gte: startDate } : {}),
        ...(endDate ? { lte: endDate } : {}),
      }
    }

    // Recent records intentionally exclude prompts, user/session identifiers,
    // source content, feedback comments, and error text. The operations UI
    // needs performance metadata, not a second copy of user content.
    const queries = await prisma.rAGQuery.findMany({
      where,
      select: {
        id: true,
        timestamp: true,
        agentId: true,
        agentName: true,
        queryLength: true,
        ragUsed: true,
        sourcesRetrieved: true,
        retrievalTime: true,
        generationTime: true,
        totalTime: true,
        success: true,
        avgRelevance: true,
      },
      orderBy: {
        timestamp: 'desc',
      },
      take: limit,
      skip: offset,
    })

    // Get total count for pagination
    const totalCount = await prisma.rAGQuery.count({ where })

    // Calculate aggregate stats
    const stats = await prisma.rAGQuery.aggregate({
      where,
      _avg: {
        retrievalTime: true,
        generationTime: true,
        totalTime: true,
        avgRelevance: true,
      },
      _sum: {
        sourcesRetrieved: true,
      },
      _count: {
        id: true,
      },
    })

    // Count success/failure
    const successCount = await prisma.rAGQuery.count({
      where: { ...where, success: true },
    })
    const ragUsedCount = await prisma.rAGQuery.count({
      where: { ...where, ragUsed: true },
    })

    const dataStatus = stats._count.id > 0 ? ('ok' as const) : ('empty' as const)
    const healthStatus =
      dataStatus === 'empty'
        ? ('empty' as const)
        : successCount / stats._count.id >= 0.95
          ? ('excellent' as const)
          : successCount / stats._count.id >= 0.8
            ? ('good' as const)
            : successCount / stats._count.id >= 0.6
              ? ('fair' as const)
              : ('poor' as const)

    return NextResponse.json(
      {
        contract: {
          version: 1,
          generatedAt: new Date().toISOString(),
          source: 'postgres',
          status: dataStatus,
          healthStatus,
          content: 'redacted',
        },
        queries: queries.map(q => ({
          ...q,
          timestamp: q.timestamp.toISOString(),
        })),
        pagination: {
          total: totalCount,
          limit,
          offset,
          hasMore: offset + limit < totalCount,
        },
        stats: {
          totalQueries: stats._count.id,
          ragUsageRate: stats._count.id > 0 ? ragUsedCount / stats._count.id : 0,
          successRate: stats._count.id > 0 ? successCount / stats._count.id : 0,
          avgRetrievalTime: stats._avg.retrievalTime || 0,
          avgGenerationTime: stats._avg.generationTime || 0,
          avgTotalTime: stats._avg.totalTime || 0,
          avgRelevance: stats._avg.avgRelevance || 0,
          totalSources: stats._sum.sourcesRetrieved || 0,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (error) {
    console.error('[RAG Analytics API] Error querying analytics:', error)
    return NextResponse.json(
      {
        error: 'Failed to query analytics',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
