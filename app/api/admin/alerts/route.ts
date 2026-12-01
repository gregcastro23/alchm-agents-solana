import { NextResponse, type NextRequest } from 'next/server'
import { adminErrorResponse, requireAdmin } from '@/lib/admin-auth'
import { prisma } from '@/lib/db'
import { classifyDbError } from '@/lib/db-error'
import {
  alertIf,
  countBySeverity,
  healthPosture,
  sortAlerts,
  type AdminAlert,
} from '@/lib/admin/alerts'
import { loadAgentsReport } from '@/lib/admin/agents'
import { loadBuildHealthReport } from '@/lib/admin/build-health'
import { loadChatsReport } from '@/lib/admin/chats'
import { loadCodebaseHealthReport } from '@/lib/admin/codebase-health'
import { loadDashboard } from '@/lib/admin/dashboard'
import { loadEconomyReport } from '@/lib/admin/economy'
import { loadJobsReport } from '@/lib/admin/jobs'
import { loadLevelingReport } from '@/lib/admin/leveling'
import { memoizeAdmin, withConcurrencyLimit } from '@/lib/admin/memory-cache'
import { loadOnboardingReport } from '@/lib/admin/onboarding'
import { loadPlanetaryReport } from '@/lib/admin/planetary'
import { loadRecipeActivity } from '@/lib/admin/recipe-activity'
import { loadRecipeLatency } from '@/lib/admin/recipe-latency'
import { minutesSince } from '@/lib/admin/serialize'
import { loadSolanaChainReport } from '@/lib/admin/solana-chain'
import { loadWtenLinkReport } from '@/lib/admin/wten-link'

export const dynamic = 'force-dynamic'

/**
 * Unified problem digest — "what is wrong right now".
 *
 * Calls each subsystem's in-process loader directly (bounded concurrency 4,
 * 15s single-flight memo) rather than loopback HTTP self-fetches, eliminating
 * Host-header SSRF, cookie forwarding, and 14x redundant auth/HTTP overhead.
 */

type SubsystemEntry = {
  id: string
  label: string
  requiresDb: boolean
  load: () => Promise<{ alerts?: AdminAlert[] }>
}

const SUBSYSTEMS: readonly SubsystemEntry[] = [
  { id: 'economy', label: 'Token economy', requiresDb: true, load: loadEconomyReport },
  {
    id: 'planetary',
    label: 'Planetary integration',
    requiresDb: true,
    load: loadPlanetaryReport,
  },
  { id: 'codebase', label: 'Codebase health', requiresDb: true, load: loadCodebaseHealthReport },
  { id: 'onboarding', label: 'Onboarding funnel', requiresDb: true, load: loadOnboardingReport },
  { id: 'jobs', label: 'Jobs & crons', requiresDb: true, load: loadJobsReport },
  { id: 'wten-link', label: 'WTEN link', requiresDb: true, load: loadWtenLinkReport },
  {
    id: 'recipes',
    label: 'Recipe generation',
    requiresDb: false,
    load: () => loadRecipeLatency({ windowMinutes: 1440 }),
  },
  {
    id: 'recipe-activity',
    label: 'Recipe catalog & publishing',
    requiresDb: true,
    load: loadRecipeActivity,
  },
  { id: 'solana', label: 'Solana & chain', requiresDb: true, load: loadSolanaChainReport },
  { id: 'agents', label: 'Agent roster', requiresDb: true, load: loadAgentsReport },
  { id: 'leveling', label: 'Vessel progression', requiresDb: true, load: loadLevelingReport },
  { id: 'chats', label: 'Chats & providers', requiresDb: true, load: loadChatsReport },
  { id: 'build', label: 'Build health', requiresDb: false, load: loadBuildHealthReport },
  { id: 'infrastructure', label: 'Core reads', requiresDb: true, load: loadDashboard },
] as const

const SUBSYSTEM_TIMEOUT_MS = 15_000
const DB_PROBE_TIMEOUT_MS = 5_000
const SUBSYSTEM_CONCURRENCY = 4
const ALERTS_CACHE_TTL_MS = 15_000

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Timed out after ${timeoutMs}ms`)), timeoutMs)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

async function collectAlertsDigest() {
  const started = Date.now()

  // Probe primary DB first so a dead DB short-circuits DB-dependent subsystems.
  let database: {
    ok: boolean
    latencyMs: number
    error: string | null
    failureKind?: string
    remediation?: string
  }
  const dbStart = Date.now()
  try {
    await withTimeout(prisma.$queryRaw`SELECT 1`, DB_PROBE_TIMEOUT_MS)
    database = { ok: true, latencyMs: Date.now() - dbStart, error: null }
  } catch (error) {
    const classified = classifyDbError(error)
    database = {
      ok: false,
      latencyMs: Date.now() - dbStart,
      error: classified.summary,
      failureKind: classified.kind,
      remediation: classified.remediation,
    }
  }

  const results = await withConcurrencyLimit(SUBSYSTEMS, SUBSYSTEM_CONCURRENCY, async subsystem => {
    if (!database.ok && subsystem.requiresDb) {
      return {
        id: subsystem.id,
        label: subsystem.label,
        ok: false,
        latencyMs: 0,
        alerts: [] as AdminAlert[],
        error: database.error ?? 'Database unavailable',
      }
    }

    const subsystemStart = Date.now()
    try {
      const payload = await withTimeout(subsystem.load(), SUBSYSTEM_TIMEOUT_MS)
      return {
        id: subsystem.id,
        label: subsystem.label,
        ok: true,
        latencyMs: Date.now() - subsystemStart,
        alerts: Array.isArray(payload?.alerts) ? payload.alerts : [],
        error: null as string | null,
      }
    } catch (error) {
      console.error(`[admin/alerts] Subsystem "${subsystem.id}" failed:`, error)
      return {
        id: subsystem.id,
        label: subsystem.label,
        ok: false,
        latencyMs: Date.now() - subsystemStart,
        alerts: [] as AdminAlert[],
        error:
          error instanceof Error && error.message.startsWith('Timed out')
            ? error.message
            : 'Subsystem loader failed',
      }
    }
  })

  const merged: AdminAlert[] = results.flatMap(result => result.alerts)

  for (const failed of results.filter(result => !result.ok)) {
    merged.push({
      id: `digest:subsystem-unreachable:${failed.id}`,
      severity: 'critical',
      source: 'infrastructure',
      title: `${failed.label} diagnostics could not be collected`,
      detail: `${failed.error} after ${failed.latencyMs}ms. Nothing below reflects that subsystem — treat its state as unknown, not healthy.`,
      href: `tab:${failed.id}`,
    })
  }

  alertIf(merged, !database.ok, {
    id: 'infrastructure:database-down',
    severity: 'critical',
    source: 'infrastructure',
    title:
      database.failureKind === 'quota_exceeded'
        ? 'Database quota exceeded (PG 53000)'
        : 'Database is not answering',
    detail: database.error ?? 'SELECT 1 failed.',
    remediation: database.remediation,
    href: '/admin/infrastructure',
  })

  const providers = [
    { id: 'anthropic', env: 'ANTHROPIC_API_KEY', role: 'Paid tiers + prompt caching' },
    { id: 'openai', env: 'OPENAI_API_KEY', role: 'Monica + last-ditch paid fallback' },
    { id: 'groq', env: 'GROQ_API_KEY', role: 'Free tier first choice' },
    { id: 'cerebras', env: 'CEREBRAS_API_KEY', role: 'Free chain #2' },
    { id: 'gemini', env: 'GEMINI_API_KEY', role: 'Free chain #3' },
    { id: 'openrouter', env: 'OPENROUTER_API_KEY', role: 'Free chain #4' },
  ].map(provider => ({ ...provider, configured: Boolean(process.env[provider.env]) }))

  const freeChain = providers.filter(p =>
    ['groq', 'cerebras', 'gemini', 'openrouter'].includes(p.id)
  )
  const configuredFree = freeChain.filter(p => p.configured)

  alertIf(merged, configuredFree.length === 0, {
    id: 'infrastructure:no-free-provider',
    severity: 'critical',
    source: 'infrastructure',
    title: 'No free-tier model provider is configured',
    detail:
      'Historical agent chat defaults to the free tier. With Groq, Cerebras, Gemini and OpenRouter all unset, every default-tier request falls through to paid OpenAI.',
    href: '/admin/chats',
    remediation: 'Set at least GROQ_API_KEY.',
  })

  alertIf(merged, !providers.find(p => p.id === 'anthropic')?.configured, {
    id: 'infrastructure:no-anthropic',
    severity: 'info',
    source: 'infrastructure',
    title: 'ANTHROPIC_API_KEY is not set',
    detail:
      'Opt-in cheap_fast / primary / reflective tiers and persona prompt-caching are unavailable; those requests will walk the fallback chain instead.',
  })

  const requiredSecrets = [
    {
      env: 'CRON_SECRET',
      impact: 'All scheduled jobs reject their own invocations in production.',
    },
    { env: 'INTERNAL_API_SECRET', impact: 'The MCP telemetry proxies fail closed with 503.' },
    { env: 'DATABASE_URL', impact: 'No database access at all.' },
  ].map(secret => ({ ...secret, configured: Boolean(process.env[secret.env]) }))

  for (const secret of requiredSecrets.filter(s => !s.configured)) {
    merged.push({
      id: `infrastructure:secret-missing:${secret.env}`,
      severity: secret.env === 'DATABASE_URL' ? 'critical' : 'warning',
      source: 'infrastructure',
      title: `${secret.env} is not set`,
      detail: secret.impact,
    })
  }

  let recentFailures: {
    mcpFailures24h: number
    mcpTotal24h: number
    lastConversationMinutesAgo: number | null
  } | null = null

  if (database.ok) {
    try {
      const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000)
      const [mcpFailures, mcpTotal, lastConversation] = await withTimeout(
        Promise.all([
          prisma.mcp_invocations.count({ where: { calledAt: { gte: since24h }, success: false } }),
          prisma.mcp_invocations.count({ where: { calledAt: { gte: since24h } } }),
          prisma.agentConversation.aggregate({ _max: { createdAt: true } }),
        ]),
        DB_PROBE_TIMEOUT_MS
      )
      recentFailures = {
        mcpFailures24h: mcpFailures,
        mcpTotal24h: mcpTotal,
        lastConversationMinutesAgo: minutesSince(lastConversation._max.createdAt),
      }

      alertIf(merged, mcpTotal > 0 && mcpFailures / mcpTotal > 0.1, {
        id: 'infrastructure:mcp-error-rate',
        severity: 'warning',
        source: 'infrastructure',
        title: 'MCP tool error rate above 10%',
        detail: `${mcpFailures} of ${mcpTotal} invocations failed in the last 24 hours.`,
        href: 'tab:mcp',
      })
    } catch {
      // Non-fatal: the digest still stands on the subsystem alerts.
    }
  }

  const sorted = sortAlerts(merged)
  const counts = countBySeverity(sorted)

  return {
    success: true,
    generatedAt: new Date().toISOString(),
    collectionMs: Date.now() - started,
    posture: healthPosture(sorted),
    counts,
    alerts: sorted,
    subsystems: results.map(({ alerts, ...rest }) => ({ ...rest, alertCount: alerts.length })),
    database: {
      ok: database.ok,
      latencyMs: database.latencyMs,
      error: database.error,
      ...(database.failureKind ? { failureKind: database.failureKind } : {}),
    },
    providers,
    requiredSecrets,
    recentFailures,
  }
}

export async function GET(req: NextRequest) {
  const admin = await requireAdmin()
  if (!admin.ok) return adminErrorResponse(admin)

  const fresh = req.nextUrl.searchParams.get('fresh') === '1'
  const payload = await memoizeAdmin(
    'admin:alerts-digest',
    ALERTS_CACHE_TTL_MS,
    () => collectAlertsDigest(),
    { fresh }
  )

  return NextResponse.json(payload, { headers: { 'Cache-Control': 'no-store' } })
}
