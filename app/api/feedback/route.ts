/**
 * Feedback API Endpoint
 * Collects user feedback for beta testing and improvement
 */

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { adminErrorResponse, requireAdmin } from '@/lib/admin-auth'
import { withErrorHandling } from '@/lib/error-handling'
import { prisma } from '@/lib/db'
import { logger } from '@/lib/structured-logger'

const CategorySchema = z.enum(['bug', 'feature', 'ui', 'performance', 'general'])
const RouteSchema = z
  .string()
  .trim()
  .refine(value => value.startsWith('/') && !value.startsWith('//') && !/[\\\r\n]/.test(value))
const HttpUrlSchema = z.string().refine(value => {
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password
  } catch {
    return false
  }
})
const FeedbackRequestSchema = z
  .object({
    category: CategorySchema.optional(),
    message: z.string().trim().min(1),
    rating: z
      .number()
      .int()
      .min(0)
      .max(5)
      .nullish()
      .transform(value => (value ? value : null)),
    userId: z.string().optional(),
    userAgent: z.string().optional(),
    url: z.union([HttpUrlSchema, RouteSchema, z.literal('')]).optional(),
    route: RouteSchema.optional(),
    timestamp: z.string().datetime({ offset: true }).optional(),
  })
  .refine(
    feedback => feedback.category !== undefined || feedback.route !== undefined,
    'Category or route is required'
  )

export async function POST(request: NextRequest) {
  const body: unknown = await request.json().catch(() => null)
  const parsed = FeedbackRequestSchema.safeParse(body)
  if (!parsed.success)
    return NextResponse.json({ success: false, error: 'Invalid feedback request' }, { status: 400 })

  const feedback = parsed.data
  const result = await withErrorHandling(
    async () => {
      const session = await auth().catch(() => null)
      const userId = session?.user?.id ?? null
      const category = feedback.category ?? 'general'
      const url = feedback.url || feedback.route || null
      const ip =
        request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown'
      const userAgent = feedback.userAgent || request.headers.get('user-agent') || 'unknown'

      const savedFeedback = await prisma.feedback.create({
        data: {
          userId,
          category,
          rating: feedback.rating,
          message: feedback.message,
          url,
          userAgent,
          ip,
        },
      })

      logger.info('User feedback received', {
        system: 'feedback',
        operation: 'collect',
        userId: userId ?? undefined,
        metadata: {
          feedbackId: savedFeedback.id,
          category,
          rating: feedback.rating,
          messageLength: feedback.message.length,
          hasUserId: !!userId,
          url,
        },
      })

      return NextResponse.json({
        success: true,
        message: 'Thank you for your feedback!',
        feedbackId: savedFeedback.id,
      })
    },
    {
      system: 'api',
      operation: 'feedback_submit',
      severity: 'low',
    }
  )

  if (!(result instanceof NextResponse)) {
    return NextResponse.json(
      {
        success: false,
        error: result.userMessage,
        context: result.context,
      },
      { status: 500 }
    )
  }
  return result
}

// GET endpoint to retrieve feedback statistics (admin only)
export async function GET(_request: NextRequest) {
  const admin = await requireAdmin()
  if (!admin.ok) return adminErrorResponse(admin)

  const result = await withErrorHandling(
    async () => {
      const [totalFeedback, ratingStats, categoryCounts, recentFeedback] = await Promise.all([
        prisma.feedback.count(),
        prisma.feedback.aggregate({ _avg: { rating: true } }),
        prisma.feedback.groupBy({
          by: ['category'],
          _count: { category: true },
        }),
        prisma.feedback.findMany({
          orderBy: { createdAt: 'desc' },
          take: 10,
          select: {
            id: true,
            category: true,
            rating: true,
            message: true,
            url: true,
            status: true,
            createdAt: true,
          },
        }),
      ])

      const categories = Object.fromEntries(
        ['bug', 'feature', 'ui', 'performance', 'general'].map(category => [category, 0])
      )

      for (const category of categoryCounts) {
        categories[category.category] = category._count.category
      }

      const stats = {
        totalFeedback,
        averageRating: ratingStats._avg.rating ?? 0,
        categories,
        recentFeedback: recentFeedback.map(feedback => ({
          id: feedback.id,
          category: feedback.category,
          rating: feedback.rating,
          message: feedback.message,
          url: feedback.url,
          status: feedback.status,
          timestamp: feedback.createdAt.toISOString(),
        })),
      }

      logger.info('Feedback statistics requested', {
        system: 'feedback',
        operation: 'stats',
        metadata: { totalFeedback },
      })

      return NextResponse.json(
        {
          success: true,
          data: stats,
        },
        { headers: { 'Cache-Control': 'no-store' } }
      )
    },
    {
      system: 'api',
      operation: 'feedback_stats',
      severity: 'low',
    }
  )

  if (!(result instanceof NextResponse)) {
    return NextResponse.json(
      {
        success: false,
        error: result.userMessage,
        context: result.context,
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
  result.headers.set('Cache-Control', 'no-store')
  return result
}
