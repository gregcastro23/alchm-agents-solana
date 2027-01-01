import { NextResponse } from 'next/server'
import { z } from 'zod'
import { AgentRequestIdSchema } from '@/lib/agents/request-id'
import { classifyAgent, isEconomyWallet } from '@/lib/agents/agent-type-model'
import { MOON_PHASES } from '@/lib/moon-phase-system'
import { prisma } from '@/lib/db'
import { auth } from '@/lib/auth'
import { EconomyService } from '@/lib/services/economyService'
import { isLocalDevelopment } from '@/lib/security/cron-auth'
import { bearerToken, safeEqualAny } from '@/lib/security/secure-compare'

export const dynamic = 'force-dynamic'
export const revalidate = 0

const MoonPhaseSlugs = new Set(
  Object.values(MOON_PHASES).map(phase => phase.name.toLowerCase().replace(/\s+/g, '-'))
)
function isCanonicalYieldSource(id: string): boolean {
  const classification = classifyAgent(id)
  if (classification.degree !== undefined) {
    return (
      classification.degree < 30 &&
      id === `planetary-${classification.planet}-${classification.sign}-${classification.degree}`
    )
  }
  const moon = id.match(/^moon-phase-([a-z-]+)-(0|[1-9]\d{0,2})$/)
  return Boolean(moon && MoonPhaseSlugs.has(moon[1]) && Number(moon[2]) < 360)
}

const YieldClaimRequestSchema = z.object({
  historicalAgentId: AgentRequestIdSchema.refine(isEconomyWallet),
  planetaryAgentId: AgentRequestIdSchema.refine(id => {
    const classification = classifyAgent(id)
    return (
      classification.isSprite &&
      (classification.degree === undefined || classification.degree < 30) &&
      (!id.startsWith('moon-phase-') || isCanonicalYieldSource(id))
    )
  }),
})

/**
 * POST /api/economy/claim-yield
 *
 * Request body:
 *   {
 *     "historicalAgentId": "socrates",
 *     "planetaryAgentId": "planetary-mars-gemini-22"
 *   }
 *
 * Returns: { success, amount, balances }
 *
 * Moves real token balances, so production requires either a signed-in
 * session or a service secret (CRON_SECRET / INTERNAL_API_SECRET) — the
 * same fail-closed pattern as app/api/cron/agents/claim-yield.
 */
async function isAuthorized(req: Request): Promise<boolean> {
  const token = bearerToken(req.headers.get('authorization'))
  if (safeEqualAny(token, [process.env.CRON_SECRET, process.env.INTERNAL_API_SECRET])) return true

  // Mirror the cron routes: only a developer's own `next dev` skips the check.
  if (isLocalDevelopment()) return true

  try {
    const session = await auth()
    return Boolean(session?.user)
  } catch {
    return false
  }
}

export async function POST(req: Request) {
  try {
    if (!(await isAuthorized(req))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body: unknown = await req.json().catch(() => null)
    const parsed = YieldClaimRequestSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'A historical wallet agent and valid planetary yield source are required' },
        { status: 400 }
      )
    }
    const { historicalAgentId, planetaryAgentId } = parsed.data
    // Canonical sprites are generated on demand. A legacy alias must actually
    // exist in the roster before it can open a separate reservoir identity.
    if (!isCanonicalYieldSource(planetaryAgentId)) {
      const registered = await prisma.historical_agents.findUnique({
        where: { agentId: planetaryAgentId },
        select: { agentId: true },
      })
      if (!registered) {
        return NextResponse.json({ error: 'Unknown planetary yield source' }, { status: 400 })
      }
    }

    const result = await EconomyService.claimPlanetaryYield(historicalAgentId, planetaryAgentId)

    if ('alreadyClaimed' in result && result.alreadyClaimed) {
      return NextResponse.json(result, { status: 409 })
    }

    return NextResponse.json(result)
  } catch (error) {
    console.error('Error claiming planetary yield:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    )
  }
}
