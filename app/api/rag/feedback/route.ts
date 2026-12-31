/**
 * RAG Feedback API
 * Endpoint for submitting user feedback on RAG-enhanced responses
 */

import { NextRequest, NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { RagFeedbackQuerySchema, isOrderedRagDateRange } from '@/lib/rag/admin-query-filters'
import { prisma } from '@/lib/db'
import { requireAdminOrService, requireUserOrService } from '@/lib/security/privileged-api-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NonblankString = z.string().refine(value => value.trim().length > 0)
const SubmitFeedbackSchema = z.object({
  queryId: NonblankString,
  agentId: NonblankString,
  sessionId: NonblankString,
  userId: NonblankString.nullish(),
  thumbsUp: z.boolean().nullish(),
  starRating: z.number().int().min(1).max(5).nullish(),
  sourcesHelpful: z.boolean().default(false),
  comment: z.string().max(500).nullish(),
})

/**
 * POST /api/rag/feedback - Submit user feedback on RAG response
 */
export async function POST(request: NextRequest) {
  const access = await requireUserOrService(request, { allowAnonymous: true })
  if (!access.ok) return access.response

  try {
    const rawBody: unknown = await request.json().catch(() => null)
    const parsed = SubmitFeedbackSchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid RAG feedback payload' }, { status: 400 })
    }
    const body = parsed.data

    const query = await prisma.rAGQuery.findUnique({
      where: { id: body.queryId },
      select: { id: true, agentId: true, sessionId: true, userId: true },
    })

    if (!query) {
      return NextResponse.json({ error: 'RAG query not found' }, { status: 404 })
    }
    if (query.agentId !== body.agentId || query.sessionId !== body.sessionId) {
      return NextResponse.json(
        { error: 'Feedback does not match the persisted RAG query' },
        { status: 409 }
      )
    }
    if (access.kind === 'user' && query.userId !== access.user.id) {
      return NextResponse.json(
        { error: 'Feedback query is not owned by this user' },
        { status: 403 }
      )
    }
    if (access.kind === 'anonymous' && query.userId !== null) {
      return NextResponse.json(
        { error: 'Feedback query is owned by a signed-in user' },
        { status: 403 }
      )
    }

    // Create feedback only after the foreign-key target and ownership match.
    const feedback = await prisma.rAGFeedback.create({
      data: {
        queryId: body.queryId,
        agentId: body.agentId,
        sessionId: body.sessionId,
        userId:
          access.kind === 'user' ? access.user.id : access.kind === 'service' ? body.userId : null,
        thumbsUp: body.thumbsUp,
        starRating: body.starRating,
        sourcesHelpful: body.sourcesHelpful,
        comment: body.comment,
      },
    })

    return NextResponse.json({
      success: true,
      feedbackId: feedback.id,
      message: 'Feedback submitted successfully',
    })
  } catch (error) {
    console.error('[RAG Feedback API] Error submitting feedback:', error)
    return NextResponse.json(
      {
        error: 'Failed to submit feedback',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    )
  }
}

/**
 * GET /api/rag/feedback - Query feedback data
 */
export async function GET(request: NextRequest) {
  const access = await requireAdminOrService(request)
  if (!access.ok) return access.response

  try {
    const { searchParams } = new URL(request.url)
    const parsed = RagFeedbackQuerySchema.refine(isOrderedRagDateRange).safeParse(
      Object.fromEntries(searchParams)
    )
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid feedback query filters' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    const { queryId, agentId, startDate, endDate, minRating, thumbsUp, limit, offset } = parsed.data

    // Build query filters
    const where: Prisma.RAGFeedbackWhereInput = {}
    if (queryId) where.queryId = queryId
    if (agentId) where.agentId = agentId
    if (thumbsUp !== undefined) {
      where.thumbsUp = thumbsUp
    }
    if (minRating) {
      where.starRating = { gte: minRating }
    }
    if (startDate || endDate) {
      where.timestamp = {
        ...(startDate ? { gte: startDate } : {}),
        ...(endDate ? { lte: endDate } : {}),
      }
    }

    // Return only operational metadata. Comments, query/session IDs, and user
    // IDs are retained in Postgres but are not part of the default console API.
    const feedback = await prisma.rAGFeedback.findMany({
      where,
      select: {
        timestamp: true,
        agentId: true,
        thumbsUp: true,
        starRating: true,
        sourcesHelpful: true,
      },
      orderBy: {
        timestamp: 'desc',
      },
      take: limit,
      skip: offset,
    })

    // Get total count
    const totalCount = await prisma.rAGFeedback.count({ where })

    // Calculate aggregate stats
    const stats = await prisma.rAGFeedback.aggregate({
      where,
      _avg: {
        starRating: true,
      },
      _count: {
        id: true,
        thumbsUp: true,
        starRating: true,
      },
    })

    // Count positive/negative feedback
    const positiveCount = await prisma.rAGFeedback.count({
      where: { ...where, thumbsUp: true },
    })
    const negativeCount = await prisma.rAGFeedback.count({
      where: { ...where, thumbsUp: false },
    })
    const sourcesHelpfulCount = await prisma.rAGFeedback.count({
      where: { ...where, sourcesHelpful: true },
    })

    return NextResponse.json(
      {
        feedback: feedback.map(f => ({ ...f, timestamp: f.timestamp.toISOString() })),
        pagination: {
          total: totalCount,
          limit,
          offset,
          hasMore: offset + limit < totalCount,
        },
        stats: {
          totalFeedback: stats._count.id,
          avgStarRating: stats._avg.starRating || 0,
          positiveCount,
          negativeCount,
          sourcesHelpfulCount,
          positiveRate: stats._count.id > 0 ? positiveCount / stats._count.id : 0,
          feedbackWithRating: stats._count.starRating || 0,
          feedbackWithThumb: stats._count.thumbsUp || 0,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (error) {
    console.error('[RAG Feedback API] Error querying feedback:', error)
    return NextResponse.json(
      {
        error: 'Failed to query feedback',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
