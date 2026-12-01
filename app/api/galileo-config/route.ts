import { NextResponse } from 'next/server'
import { z } from 'zod'
import { adminErrorResponse, requireAdmin } from '@/lib/admin-auth'
import { recordAdminAction } from '@/lib/admin/audit'
import { requireAdminRequest } from '@/lib/security/privileged-api-auth'
import {
  getGalileoConfig,
  isQuantitiesTrackingConfigured,
  logQuantitiesToGalileo,
  type AlchemicalMetrics,
} from '@/lib/galileo-logger'
import {
  getAgentLoggingConfig,
  isAgentLoggingConfigured,
  testAgentLogging,
  logAgentConversation,
  createConversationContext,
  getRecentFailedLogs,
  clearFailedLogs,
  getFailureStats,
  type AgentInteractionData,
} from '@/lib/galileo-agent-logger'

const NO_STORE = { 'Cache-Control': 'no-store' }
const SENSITIVE_KEYS = new Set([
  'user_message',
  'agent_response',
  'session_id',
  'prompt',
  'response',
  'messages',
  'usermessage',
  'agentresponse',
  'sessionid',
  'authorization',
  'api_key',
  'apikey',
  'token',
  'cookie',
  'password',
  'email',
])
const MAX_REDACT_DEPTH = 16

function redactLogValue(value: unknown, seen: WeakSet<object> = new WeakSet(), depth = 0): unknown {
  if (depth > MAX_REDACT_DEPTH) {
    return '[redacted]'
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) return '[circular]'
    seen.add(value)
    return value.map(item => redactLogValue(item, seen, depth + 1))
  }
  if (value && typeof value === 'object') {
    if (seen.has(value)) return '[circular]'
    seen.add(value)
    const out: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value)) {
      const normalizedKey = key.toLowerCase()
      if (SENSITIVE_KEYS.has(normalizedKey)) {
        out[key] = '[redacted]'
      } else if (
        (normalizedKey === 'input' || normalizedKey === 'output') &&
        typeof entry === 'string'
      ) {
        try {
          out[key] = JSON.stringify(redactLogValue(JSON.parse(entry), seen, depth + 1))
        } catch {
          out[key] = '[redacted]'
        }
      } else {
        out[key] = redactLogValue(entry, seen, depth + 1)
      }
    }
    return out
  }
  return value
}

const GalileoQuantitiesSchema = z.object({
  Spirit: z.number(),
  Essence: z.number(),
  Matter: z.number(),
  Substance: z.number(),
  ANumber: z.number().default(0),
  DayEssence: z.number(),
  NightEssence: z.number(),
})

const GalileoTestDataSchema = z.object({
  quantities: GalileoQuantitiesSchema,
  dominantElement: z.string().max(50),
  heat: z.number(),
  entropy: z.number(),
  reactivity: z.number(),
  energy: z.number(),
  sunSign: z.string().max(50),
  chartRuler: z.string().max(50),
  timestamp: z
    .string()
    .max(80)
    .default(() => new Date().toISOString()),
  planetaryPositions: z.record(z.string(), z.unknown()).optional(),
})

const GalileoConfigPostSchema = z.object({
  action: z.literal('clearFailures').optional(),
  testType: z.enum(['quantities', 'agent', 'tarot']).default('quantities'),
  testData: GalileoTestDataSchema.optional(),
})

// Test function for tarot agent logging
async function testTarotAgentLogging(): Promise<{
  success: boolean
  message: string
  details?: any
}> {
  try {
    const testContext = createConversationContext('The Fool', 'Major Arcana', '0')

    const testInteraction: AgentInteractionData = {
      sessionId: testContext.sessionId,
      userMessage: 'Test tarot reading request',
      agentResponse:
        'Test response from The Fool tarot agent representing new beginnings and spiritual journey',
      planet: 'The Fool',
      sign: 'Major Arcana',
      degree: '0',
      dignity: 'neutral',
      elementalInfo: {
        signElement: 'Air',
        planetElement: 'Air',
        elementalAffinity: 1.0,
        isDiurnal: true,
      },
      aNumberInfo: {
        aNumber: 1.0,
        category: 'Tarot Reading',
        components: {
          spirit: 0.3,
          essence: 0.0,
          matter: 0.0,
          substance: 0.7,
        },
      },
      processingTimeMs: 180,
      agentType: 'tarot',
    }

    testContext.conversationCount = 1

    const success = await logAgentConversation(testInteraction, testContext)

    return {
      success,
      message: success
        ? 'Tarot agent logging test completed successfully'
        : 'Tarot agent logging test completed with fallback',
      details: {
        sessionId: testContext.sessionId,
        cardName: 'The Fool',
        agentType: 'tarot',
      },
    }
  } catch (error) {
    console.error('Error testing tarot agent logging:', error)
    return {
      success: false,
      message: 'Failed to test tarot agent logging',
    }
  }
}

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(req: Request) {
  const admin = await requireAdmin()
  if (!admin.ok) return adminErrorResponse(admin)

  try {
    const { searchParams } = new URL(req.url)
    const action = searchParams.get('action')

    // Handle recent failures action (redacted)
    if (action === 'recentFailures') {
      const failures = getRecentFailedLogs().map(entry => ({
        timestamp: entry.timestamp,
        error: entry.error,
        sessionId: '[redacted]',
        payload: redactLogValue(entry.payload),
      }))
      const stats = getFailureStats()

      return NextResponse.json(
        {
          failures,
          stats,
          message: `Found ${failures.length} recent failed logging attempts`,
        },
        { headers: NO_STORE }
      )
    }

    // State-changing clearFailures must not execute over GET
    if (action === 'clearFailures') {
      return NextResponse.json(
        { error: 'Use DELETE /api/galileo-config to clear failures' },
        { status: 405, headers: { ...NO_STORE, Allow: 'GET, POST, DELETE' } }
      )
    }

    // Default: return configuration info
    const quantitiesConfig = getGalileoConfig()
    const agentConfig = getAgentLoggingConfig()
    const failureStats = getFailureStats()

    return NextResponse.json(
      {
        configured: isQuantitiesTrackingConfigured() && isAgentLoggingConfigured(),
        quantitiesConfig,
        agentConfig,
        failureStats,
        recommendations: {
          nextSteps:
            isQuantitiesTrackingConfigured() && isAgentLoggingConfigured()
              ? [
                  'Galileo is configured! Quantities and agent conversations are being tracked in your dashboard.',
                  'Visit your chart-of-the-moment page and chat with planetary agents to see logging in action.',
                  'Use the new tarot agent chat feature to test tarot card readings with logging.',
                ]
              : [
                  'Set GALILEO_API_KEY in your environment variables',
                  'Optionally set GALILEO_PROJECT (default: AlchmPlanetaryAgents)',
                  'Optionally set GALILEO_LOG_STREAM (default: test) for agent conversations',
                  'Restart your application after setting environment variables',
                ],
        },
      },
      { headers: NO_STORE }
    )
  } catch (error) {
    console.error('Error checking Galileo config:', error)
    return NextResponse.json(
      { error: 'Failed to check Galileo configuration' },
      { status: 500, headers: NO_STORE }
    )
  }
}

export async function DELETE(req: Request) {
  const access = await requireAdminRequest(req)
  if (!access.ok) return access.response

  try {
    const audit = await recordAdminAction(access.admin, {
      action: 'galileo.failures.clear',
      targetType: 'galileo_logger',
      targetId: 'failure_buffer',
    })
    if (!audit.recorded) {
      return NextResponse.json(
        { success: false, error: 'Audit log unavailable; mutation aborted' },
        { status: 503, headers: NO_STORE }
      )
    }

    clearFailedLogs()
    return NextResponse.json(
      {
        success: true,
        message: 'Failed logs buffer cleared successfully',
      },
      { headers: NO_STORE }
    )
  } catch (error) {
    console.error('Error clearing Galileo failed logs:', error)
    return NextResponse.json(
      { success: false, error: 'Failed to clear Galileo failed logs' },
      { status: 500, headers: NO_STORE }
    )
  }
}

export async function POST(req: Request) {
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

  const parsed = GalileoConfigPostSchema.safeParse(rawBody)
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: 'Invalid Galileo config payload' },
      { status: 400, headers: NO_STORE }
    )
  }

  try {
    const isClearAction = parsed.data.action === 'clearFailures'
    if (!isClearAction && (!isQuantitiesTrackingConfigured() || !isAgentLoggingConfigured())) {
      return NextResponse.json(
        {
          success: false,
          message: 'Galileo is not properly configured. Please check your environment variables.',
        },
        { status: 400, headers: NO_STORE }
      )
    }

    const auditAction = isClearAction
      ? 'galileo.failures.clear'
      : `galileo.test.${parsed.data.testType}`
    const audit = await recordAdminAction(access.admin, {
      action: auditAction,
      targetType: 'galileo_logger',
      targetId: parsed.data.action ?? parsed.data.testType,
    })
    if (!audit.recorded) {
      return NextResponse.json(
        { success: false, error: 'Audit log unavailable; mutation aborted' },
        { status: 503, headers: NO_STORE }
      )
    }

    if (isClearAction) {
      clearFailedLogs()
      return NextResponse.json(
        {
          success: true,
          message: 'Failed logs buffer cleared successfully',
        },
        { headers: NO_STORE }
      )
    }

    const { testData, testType } = parsed.data

    if (testType === 'agent') {
      // Test agent conversation logging
      const agentTestResult = await testAgentLogging()

      return NextResponse.json(
        {
          success: agentTestResult.success,
          message: agentTestResult.message,
          details: agentTestResult.details,
          testType: 'agent',
        },
        { headers: NO_STORE }
      )
    }

    if (testType === 'tarot') {
      // Test tarot agent conversation logging
      const tarotTestResult = await testTarotAgentLogging()

      return NextResponse.json(
        {
          success: tarotTestResult.success,
          message: tarotTestResult.message,
          details: tarotTestResult.details,
          testType: 'tarot',
        },
        { headers: NO_STORE }
      )
    }

    // Test quantities logging (default)
    const testMetrics: AlchemicalMetrics = testData ?? {
      quantities: {
        Spirit: 42.5,
        Essence: 33.7,
        Matter: 18.9,
        Substance: 27.3,
        ANumber: 0,
        DayEssence: 15.2,
        NightEssence: 18.5,
      },
      dominantElement: 'Fire',
      heat: 0.85,
      entropy: 0.62,
      reactivity: 0.73,
      energy: 0.91,
      sunSign: 'Leo',
      chartRuler: 'Sun',
      timestamp: new Date().toISOString(),
      planetaryPositions: {
        Sun: { sign: 'Leo', degree: '15.42' },
        Moon: { sign: 'Cancer', degree: '8.93' },
      },
    }

    const success = await logQuantitiesToGalileo(testMetrics, {
      test_mode: true,
      api_endpoint: '/api/galileo-config',
      description: 'Test log entry for Galileo configuration validation',
    })

    return NextResponse.json(
      {
        success,
        message: success
          ? 'Test data successfully logged to Galileo! Check your dashboard.'
          : 'Failed to log test data. Check console logs for details.',
        testData: testMetrics,
        testType: 'quantities',
      },
      { headers: NO_STORE }
    )
  } catch (error) {
    console.error('Error testing Galileo logging:', error)
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to test Galileo logging',
      },
      { status: 500, headers: NO_STORE }
    )
  }
}
