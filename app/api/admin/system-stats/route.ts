import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { adminErrorResponse, requireAdmin } from '@/lib/admin-auth'
import { recordAdminAction } from '@/lib/admin/audit'
import { performanceMonitor } from '@/lib/performance-monitor'
import { requireAdminRequest } from '@/lib/security/privileged-api-auth'

/**
 * Admin API for system statistics and monitoring
 * Requires admin privileges (canonical requireAdmin gate, same as the other
 * admin routes — the previous bespoke check queried a non-existent
 * `prisma.user` model and a divergent hardcoded email list).
 */

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }
const MAX_TIME_RANGE_HOURS = 24 * 90
const MAX_NOTIFICATION_RECIPIENTS = 100
const MAX_EXPORT_ROWS = 1000

const SystemStatsActionSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('clear_cache'),
      data: z.record(z.string(), z.unknown()).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('send_system_notification'),
      data: z
        .object({
          message: z.string().trim().min(1).max(2000),
          type: z.string().trim().min(1).max(60).optional(),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal('export_data'),
      data: z
        .object({
          format: z.enum(['json']).optional(),
          tables: z
            .array(z.enum(['users', 'interactions', 'evolutions']))
            .max(3)
            .optional(),
        })
        .strict()
        .optional(),
    })
    .strict(),
])

export async function GET(req: NextRequest) {
  try {
    const admin = await requireAdmin()
    if (!admin.ok) {
      return adminErrorResponse(admin)
    }

    const { searchParams } = new URL(req.url)
    const rawTimeRange = Number(searchParams.get('timeRange') ?? '24') // hours
    const timeRange = Number.isFinite(rawTimeRange)
      ? Math.max(1, Math.min(MAX_TIME_RANGE_HOURS, Math.round(rawTimeRange)))
      : 24

    // Get system health from performance monitor
    const systemHealth = performanceMonitor.getSystemHealth()

    // Database statistics
    const now = new Date()
    const timeRangeStart = new Date(now.getTime() - timeRange * 60 * 60 * 1000)

    const [
      totalUsers,
      activeUsers,
      totalInteractions,
      recentInteractions,
      totalAgentEvolutions,
      recentEvolutions,
      errorLogs,
      popularAgents,
    ] = await Promise.all([
      // Total users
      (prisma as any).users.count(),

      // Active users (had interaction in timeRange)
      (prisma as any).consciousness_interactions
        .findMany({
          where: {
            timestamp: { gte: timeRangeStart },
          },
          select: { userId: true },
          distinct: ['userId'],
        })
        .then((users: any[]) => users.length),

      // Total interactions
      (prisma as any).consciousness_interactions.count(),

      // Recent interactions
      (prisma as any).consciousness_interactions.count({
        where: {
          timestamp: { gte: timeRangeStart },
        },
      }),

      // Total agent evolutions
      (prisma as any).agent_evolution_states.count(),

      // Recent evolutions (level changes)
      (prisma as any).agent_evolution_states.count({
        where: {
          lastInteraction: { gte: timeRangeStart },
        },
      }),

      // Error logs from Monica interactions
      (prisma as any).monica_interactions.findMany({
        where: {
          createdAt: { gte: timeRangeStart },
          monicaResponse: { contains: 'error' },
        },
        select: {
          id: true,
          createdAt: true,
          pageUrl: true,
          monicaResponse: true,
        },
        take: 10,
        orderBy: { createdAt: 'desc' },
      }),

      // Popular agents by interaction count
      (prisma as any).consciousness_interactions.groupBy({
        by: ['agentId'],
        where: {
          timestamp: { gte: timeRangeStart },
        },
        _count: {
          agentId: true,
        },
        orderBy: {
          _count: {
            agentId: 'desc',
          },
        },
        take: 10,
      }),
    ])

    // Performance metrics
    const slowEndpoints = performanceMonitor.getSlowEndpoints(5)

    // User tier distribution
    const tierDistribution = await (prisma as any).userSubscription.groupBy({
      by: ['tier'],
      _count: {
        tier: true,
      },
    })

    // Agent evolution level distribution
    const evolutionLevels = await (prisma as any).agent_evolution_states.groupBy({
      by: ['currentLevel'],
      _count: {
        currentLevel: true,
      },
    })

    // Memory and system metrics
    const memoryUsage = process.memoryUsage()
    const systemMetrics = {
      memoryUsage: {
        heapUsed: Math.round(memoryUsage.heapUsed / 1024 / 1024), // MB
        heapTotal: Math.round(memoryUsage.heapTotal / 1024 / 1024), // MB
        external: Math.round(memoryUsage.external / 1024 / 1024), // MB
        rss: Math.round(memoryUsage.rss / 1024 / 1024), // MB
      },
      uptime: Math.round(process.uptime()),
      nodeVersion: process.version,
      platform: process.platform,
      loadAverage: process.platform === 'linux' ? require('os').loadavg() : [0, 0, 0],
    }

    return NextResponse.json(
      {
        success: true,
        systemStats: {
          overview: {
            totalUsers,
            activeUsers,
            totalInteractions,
            recentInteractions,
            totalAgentEvolutions,
            recentEvolutions,
            timeRange: `${timeRange} hours`,
          },
          performance: {
            systemHealth,
            slowEndpoints,
            systemMetrics,
          },
          users: {
            tierDistribution: tierDistribution.map((t: any) => ({
              tier: t.tier,
              count: t._count?.tier || 0,
            })),
            growthRate:
              totalUsers > 0 && activeUsers > 0
                ? `${((activeUsers / totalUsers) * 100).toFixed(1)}%`
                : '0%',
          },
          agents: {
            popularAgents: popularAgents.map((a: any) => ({
              agentId: a.agentId,
              interactionCount: a._count?.agentId || 0,
            })),
            evolutionLevels: evolutionLevels.map((l: any) => ({
              level: l.currentLevel,
              count: l._count?.currentLevel || 0,
            })),
          },
          errors: {
            recentErrorLogs: errorLogs.map((error: any) => ({
              id: error.id,
              timestamp: error.createdAt,
              source: error.pageUrl,
              message: error.monicaResponse?.substring(0, 200),
            })),
            errorRate: systemHealth.errorRate,
          },
          timestamp: now.toISOString(),
        },
      },
      { headers: NO_STORE }
    )
  } catch (error) {
    console.error('Admin system stats error:', error)
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to get system statistics',
      },
      { status: 500, headers: NO_STORE }
    )
  }
}

export async function POST(req: NextRequest) {
  const access = await requireAdminRequest(req)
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

  const parsed = SystemStatsActionSchema.safeParse(rawBody)
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: 'Invalid admin action' },
      { status: 400, headers: NO_STORE }
    )
  }

  try {
    const audit = await recordAdminAction(access.admin, {
      action: `system.${parsed.data.action}.requested`,
      targetType: 'system',
      targetId: parsed.data.action,
      after: { requested: true },
    })
    if (!audit.recorded) {
      console.error('[admin/system-stats] Mandatory audit write failed:', audit.reason)
      return NextResponse.json(
        { success: false, error: 'Mandatory audit log unavailable; mutation aborted' },
        { status: 503, headers: NO_STORE }
      )
    }

    switch (parsed.data.action) {
      case 'clear_cache':
        // Clear performance metrics
        performanceMonitor.clearMetrics()
        return NextResponse.json(
          {
            success: true,
            message: 'Performance cache cleared',
            audit,
          },
          { headers: NO_STORE }
        )

      case 'send_system_notification': {
        const { message, type } = parsed.data.data
        const notificationType = type || 'system_announcement'
        const users = await prisma.users.findMany({
          take: MAX_NOTIFICATION_RECIPIENTS,
          orderBy: { createdAt: 'desc' },
          select: { id: true },
        })

        if (users.length > 0) {
          await prisma.notifications.createMany({
            data: users.map(user => ({
              userId: user.id,
              type: notificationType,
              title: 'System Announcement',
              message,
              data: { channel: 'system', adminSent: true },
            })),
          })
        }

        return NextResponse.json(
          {
            success: true,
            deliveredCount: users.length,
            message: `System notification recorded for ${users.length} user(s)`,
            audit,
          },
          { headers: NO_STORE }
        )
      }

      case 'export_data': {
        const format = parsed.data.data?.format ?? 'json'
        const tables = parsed.data.data?.tables ?? []
        const exportData: Record<string, unknown> = {}

        if (tables.includes('users')) {
          exportData.users = await prisma.users.findMany({
            take: MAX_EXPORT_ROWS,
            orderBy: { createdAt: 'desc' },
            select: {
              email: true,
              name: true,
              createdAt: true,
              verified: true,
              provider: true,
            },
          })
        }

        if (tables.includes('interactions')) {
          exportData.interactions = await prisma.consciousness_interactions.findMany({
            take: MAX_EXPORT_ROWS,
            orderBy: { timestamp: 'desc' },
          })
        }

        if (tables.includes('evolutions')) {
          exportData.evolutions = await prisma.agent_evolution_states.findMany({
            take: MAX_EXPORT_ROWS,
          })
        }

        return NextResponse.json(
          {
            success: true,
            exportData,
            timestamp: new Date().toISOString(),
            format,
            audit,
          },
          { headers: NO_STORE }
        )
      }
    }
  } catch (error) {
    console.error('Admin action error:', error)
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to execute admin action',
      },
      { status: 500, headers: NO_STORE }
    )
  }
}
