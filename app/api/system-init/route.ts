/**
 * System Initialization API
 * ==========================
 *
 * Initialize background services on application startup
 */

import { recordAdminAction } from '@/lib/admin/audit'
import { requireAdminOrService, toAdminAuditActor } from '@/lib/security/privileged-api-auth'
import {
  initializeBackgroundServices,
  getSchedulerStatus,
} from '@/lib/startup/transit-scheduler-init'

let initialized = false

const NO_STORE_JSON_HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
}

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * POST /api/system-init
 * Initialize background services
 */
export async function POST(request: Request) {
  const access = await requireAdminOrService(request)
  if (!access.ok) return access.response

  try {
    if (initialized) {
      return new Response(
        JSON.stringify({
          success: true,
          message: 'Background services already initialized',
          status: getSchedulerStatus(),
        }),
        { status: 200, headers: NO_STORE_JSON_HEADERS }
      )
    }

    const audit = await recordAdminAction(toAdminAuditActor(access), {
      action: 'system.init',
      targetType: 'system',
      targetId: 'background_services',
    })
    if (!audit.recorded) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Audit log unavailable; mutation aborted',
        }),
        { status: 503, headers: NO_STORE_JSON_HEADERS }
      )
    }

    console.log('🚀 Initializing background services via API...')

    const services = initializeBackgroundServices()
    initialized = true

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Background services initialized successfully',
        services: {
          scheduler: {
            isActive: services.scheduler?.isActive() || false,
            intervalMinutes: (services.scheduler as any)?.intervalMinutes || null,
          },
        },
      }),
      { status: 200, headers: NO_STORE_JSON_HEADERS }
    )
  } catch (error) {
    console.error('Failed to initialize background services:', error)
    return new Response(
      JSON.stringify({
        success: false,
        error: 'Failed to initialize background services',
      }),
      { status: 500, headers: NO_STORE_JSON_HEADERS }
    )
  }
}

/**
 * GET /api/system-init
 * Get initialization status
 */
export async function GET(request: Request) {
  const access = await requireAdminOrService(request)
  if (!access.ok) return access.response

  try {
    const schedulerStatus = getSchedulerStatus()

    return new Response(
      JSON.stringify({
        initialized,
        scheduler: schedulerStatus,
        timestamp: new Date().toISOString(),
      }),
      { status: 200, headers: NO_STORE_JSON_HEADERS }
    )
  } catch (error) {
    console.error('Failed to get initialization status:', error)
    return new Response(
      JSON.stringify({
        error: 'Failed to get initialization status',
      }),
      { status: 500, headers: NO_STORE_JSON_HEADERS }
    )
  }
}
