/**
 * Agent Action Service
 * ====================
 *
 * Core engine for the Agentic User system on alchm.kitchen.
 *
 * Responsibilities:
 *  1. **Daily Yield** — Automatically claims ESMS tokens for every active
 *     agentic user based on their natal chart and current transits.
 *  2. **Activation Evaluation** — Computes a resonance score between each
 *     agent's natal chart and the current celestial weather (planetary hour,
 *     transit aspects). If the score exceeds `AGENT_ACTIVATION_THRESHOLD`,
 *     the agent is marked for action.
 *  3. **Action Execution** — Activated agents spend tokens to post insights
 *     to the community feed or perform token transmutations.
 *
 * All token mutations are atomic (single Prisma transaction) to prevent
 * double-spending or partial writes.
 */

import { prisma } from '@/lib/db'
import { Prisma } from '@prisma/client'
import {
  AGENT_ACTIVATION_THRESHOLD,
  AGENT_DAILY_YIELD,
  AGENT_OPERATION_COSTS,
  TOKEN_TYPES,
  type TokenType,
  AXIS_FLOOR,
  Y_MIN,
  Y_MAX,
} from '@/lib/economy-config'
import { EconomyService, type TokenBalances } from '@/lib/services/economyService'
import { loadCanonicalPriceIndex } from '@/lib/economy/canonical-price-index'
import { circleStep } from '@/lib/services/agent-circle-trading'
import { pastBudget } from '@/lib/cron/registry'
import { syncDebitToAlchm } from '@/lib/alchm-debit-sync'
import { syncCreditToAlchm } from '@/lib/alchm-credit-sync'
import { syncEventToAlchm } from '@/lib/alchm-event-sync'
import { loadAlchmSyncConfig } from '@/lib/alchmSyncConfig'
import {
  MAX_WTEN_BALANCE_PROBES_PER_TICK,
  computeWtenPauseUntilMs,
  getLatestWtenCreditSignal,
  isUnderfundedDebitRefusal,
  isWtenSnapshotExpired,
  nextWtenGateSeq,
  normalizeAgentEmail,
  normalizeWtenBalances,
  probeWtenBalanceByEmail,
  recordWtenCreditSignal,
  wtenSnapshotToTokenBalances,
  type WtenAgentGateState,
  type WtenAutoSwapDetails,
  type WtenBalancesSnapshot,
} from '@/lib/economy/wten-agent-balance-gate'
import { feedPusherService } from '@/lib/agents/feed-pusher'
import { isEconomyWallet } from '@/lib/agents/agent-type-model'
import { WTENEventType } from '@/lib/agents/feed-activation-engine'
import { PlanetaryHourCalculator } from '@/lib/planetary-hour'
import { signDegreeToLongitude } from '@/lib/enhanced-astronomical-calculator'
import { getCurrentPlanetaryPositions } from '@/lib/calculate-transits'
import type { CurrentPlanetPosition } from '@/lib/calculate-transits'
import {
  computeDiscriminantDailyYield,
  resolveAgentNatalData,
  getLiveTransitSky,
  getLiveNetworkSupply,
  validateLedgerClamp,
} from '@/lib/services/discriminant-faucet'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Natal position stored in user_profiles.natalPositions */
export interface NatalPosition {
  planet: string
  sign: string
  degree: number // 0–30 within sign
  /**
   * 0–360 absolute ECLIPTIC longitude (the planet's place on the zodiac — not a
   * geographic birth longitude), or `null` when it cannot be established from
   * the record. Nullable on purpose: 0 is a real longitude (0°00′ Aries), so a
   * sentinel 0 both invents a placement and, being non-nullish, silently
   * satisfies any `x ?? longitude ?? y` / `longitude || fallback` downstream.
   */
  longitude: number | null
}

/** Result of evaluating a single agent's activation */
export interface ActivationResult {
  userId: string
  agentEmail: string
  agentName: string
  score: number
  activated: boolean
  triggers: string[]
  /** Reason an otherwise-resonating agent (`score >= AGENT_ACTIVATION_THRESHOLD`) was skipped in pre-check. */
  skipReason?: 'wten_402_cooldown' | 'wten_insufficient_balance' | 'local_insufficient_balance'
  planetarySignature?: PlanetarySignature
  agentProfile?: any
}

export interface PlanetarySignature {
  postedAt: string
  planetaryHour: string
  planetaryDay: string
  dominantPlanet: string
  dominantElement: string
  sacredStat: TokenType
  natalPositions: Array<{ planet: string; sign: string; degree: number }>
  transitPositions: Array<{ planet: string; sign: string; degree: number }>
}

/** Normalized agentProfile shape sent to alchm.kitchen */
export interface AgentProfilePayload {
  bio: string | null
  monicaCreationStory: string | null
  natalChart: any
  natalPositions: Array<{ planet: string; sign: string; degree: number }>
  dominantElement: string
  monicaConstant: number | null
  birthDate: string
  birthTime: string | null
  birthLocation: string
}

/** Summary returned from the daily yield cron */
export interface DailyYieldSummary {
  processedCount: number
  claimedCount: number
  skippedCount: number
  /** Agents not attempted because the cron's time budget ran out (next run picks them up). */
  skippedForBudget: number
  errors: Array<{ userId: string; error: string }>
}

/** Summary returned from the tick (activation + action) cron */
export interface TickSummary {
  evaluatedCount: number
  activatedCount: number
  actionsExecuted: number
  /** Activated agents not acted on because the cron's time budget ran out. */
  skippedForBudget: number
  /** Resonating agents skipped because of an active post-402 (`insufficient_funds`) cooldown. */
  skippedFor402Cooldown: number
  /** Resonating agents skipped because WTEN's authoritative balance snapshot cannot cover action cost. */
  skippedForWtenBalance: number
  /** Bounded `GET /api/economy/balance` probes issued for agents whose cooldown expired. */
  wtenBalanceProbes: number
  activations: ActivationResult[]
  errors: Array<{ userId: string; error: string }>
}

/** Shape of an agentic user row joined with profile */
interface AgenticUser {
  id: string
  email: string
  name: string | null
  lastActivationAt: Date | null
  activationCount: number
  user_profiles: {
    natalChart: any
    natalPositions: any
    dominantElement: string
    monicaConstant: number
    birthDate: Date
    birthTime: string | null
    birthLocation: any
    bio: string | null
    monicaCreationStory?: string | null
  } | null
}

// ---------------------------------------------------------------------------
// Element / Sign mappings
// ---------------------------------------------------------------------------

const SIGN_ELEMENTS: Record<string, string> = {
  Aries: 'Fire',
  Taurus: 'Earth',
  Gemini: 'Air',
  Cancer: 'Water',
  Leo: 'Fire',
  Virgo: 'Earth',
  Libra: 'Air',
  Scorpio: 'Water',
  Sagittarius: 'Fire',
  Capricorn: 'Earth',
  Aquarius: 'Air',
  Pisces: 'Water',
}

const PLANET_RULERS: Record<string, string> = {
  Sun: 'Leo',
  Moon: 'Cancer',
  Mercury: 'Gemini',
  Venus: 'Taurus',
  Mars: 'Aries',
  Jupiter: 'Sagittarius',
  Saturn: 'Capricorn',
}

const PLANETARY_HOUR_ELEMENTS: Record<string, string> = {
  Sun: 'Fire',
  Moon: 'Water',
  Mercury: 'Air',
  Venus: 'Water',
  Mars: 'Fire',
  Jupiter: 'Fire',
  Saturn: 'Earth',
}

const ELEMENT_TO_SACRED_STAT: Record<string, TokenType> = {
  Fire: 'Spirit',
  Water: 'Essence',
  Earth: 'Matter',
  Air: 'Substance',
}

const SPECIALIZED_AGENT_ACTIONS: Array<{
  emailFragment: string
  actionType: string
  operationKey: string
  logMessage: string
  questEvents: string[]
}> = [
  {
    emailFragment: 'galileo-galilei',
    actionType: 'meal_plan',
    operationKey: 'agent_meal_plan',
    logMessage: 'is planning a cosmic feast',
    questEvents: ['generate_recipe', 'log_from_plan'],
  },
  {
    emailFragment: 'albert-einstein',
    actionType: 'pantry_update',
    operationKey: 'agent_pantry_update',
    logMessage: 'is stocking the master pantry',
    questEvents: ['masters_pantry_verified'],
  },
  {
    emailFragment: 'marie-curie',
    actionType: 'alchemical_transmutation',
    operationKey: 'agent_alchemical_transmutation',
    logMessage: 'is demonstrating an alchemical transmutation',
    questEvents: ['agent_alchemical_transmutation'],
  },
  {
    emailFragment: 'leonardo-da-vinci',
    actionType: 'sacred_geometry_design',
    operationKey: 'agent_sacred_geometry_design',
    logMessage: 'is drafting a sacred geometry design',
    questEvents: ['agent_sacred_geometry_design'],
  },
  {
    emailFragment: 'nikola-tesla',
    actionType: 'energy_harmonic_calibration',
    operationKey: 'agent_energy_harmonic_calibration',
    logMessage: 'is calibrating harmonic energy flow',
    questEvents: ['agent_energy_harmonic_calibration'],
  },
]

// ---------------------------------------------------------------------------
// Natal-position helpers
// ---------------------------------------------------------------------------

/** First value that coerces to a finite number; `null` when there is none. */
function firstFiniteNumber(...values: unknown[]): number | null {
  for (const value of values) {
    if (value === null || value === undefined || value === '') continue
    const n = Number(value)
    if (Number.isFinite(n)) return n
  }
  return null
}

/**
 * Absolute ECLIPTIC longitude (0–360) of a natal placement — where the planet
 * sits on the zodiac, NOT a birth location's geographic longitude.
 *
 * A finite longitude already on the record wins (real stored data). Otherwise
 * it is DERIVED from the sign + within-sign degree the record actually holds,
 * delegated to the canonical `signDegreeToLongitude`. Deriving from data we
 * have is arithmetic; defaulting is invention.
 *
 * Returns `null` when neither path is available — no numeric degree, or a sign
 * the zodiac table does not recognise. Never 0: 0 is a real longitude
 * (0°00′ Aries), so a sentinel 0 both asserts a placement nobody measured and,
 * being non-nullish, silently satisfies any downstream `x ?? longitude ?? y`
 * or `longitude || fallback` chain that was meant to reach its fallback.
 */
function natalLongitude(sign: unknown, degree: number | null, stored: unknown): number | null {
  const explicit = firstFiniteNumber(stored)
  if (explicit !== null) return explicit
  if (degree === null || typeof sign !== 'string' || !sign.trim()) return null
  return signDegreeToLongitude(sign, degree)
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

type ActionPrices = Record<TokenType, number>

const BALANCE_AXIS = {
  Spirit: 'spirit',
  Essence: 'essence',
  Matter: 'matter',
  Substance: 'substance',
} as const

function canAffordAction(
  balances: TokenBalances,
  cost: Partial<Record<TokenType, number>>,
  prices: ActionPrices | null
): boolean {
  if (!prices) {
    return TOKEN_TYPES.every(token => balances[BALANCE_AXIS[token]] >= (cost[token] ?? 0))
  }
  const balanceValue = TOKEN_TYPES.reduce(
    (sum, token) => sum + balances[BALANCE_AXIS[token]] * prices[token],
    0
  )
  const costValue = TOKEN_TYPES.reduce((sum, token) => sum + (cost[token] ?? 0) * prices[token], 0)
  return balanceValue >= costValue
}

function canAgentAffordAnyAction(
  agentEmail: string,
  balances: TokenBalances,
  prices: ActionPrices | null
): boolean {
  const specializedAction = SPECIALIZED_AGENT_ACTIONS.find(action =>
    agentEmail.includes(action.emailFragment)
  )
  if (specializedAction) {
    const cost = AGENT_OPERATION_COSTS[specializedAction.operationKey] || {}
    return canAffordAction(balances, cost, prices)
  }
  const feedPostCost = AGENT_OPERATION_COSTS['agent_feed_post'] || {}
  const transmutationCost = AGENT_OPERATION_COSTS['agent_transmutation'] || {}
  return (
    canAffordAction(balances, feedPostCost, prices) ||
    canAffordAction(balances, transmutationCost, prices)
  )
}

export class AgentActionService {
  private hourCalc = new PlanetaryHourCalculator()
  private wtenStateByEmail = new Map<string, WtenAgentGateState>()
  private lastTickProbeCount = 0

  // -----------------------------------------------------------------------
  // 1. Daily Yield
  // -----------------------------------------------------------------------

  /**
   * Claim daily ESMS yield for every active agentic user.
   *
   * Distributes daily yield across the four token types via ADR-014
   * discriminant faucet, strictly conserving 12.0000 ESMS per agent. Skips
   * any agent that has already claimed today (idempotent via the
   * in-transaction daily claim guard).
   */
  async runDailyYieldForAgents(options: { deadlineMs?: number } = {}): Promise<DailyYieldSummary> {
    // Only historical "wallet" agents accrue daily yield. Sky sprites
    // (planetary degree / moon) hold a dignity/phase-derived reservoir they
    // RADIATE — it isn't earned via daily claims — so they're excluded here.
    const agenticUsers = (await this.getActiveAgenticUsers()).filter(a =>
      isEconomyWallet(String((a as { email?: string }).email || '').split('@')[0])
    )
    const summary: DailyYieldSummary = {
      processedCount: agenticUsers.length,
      claimedCount: 0,
      skippedCount: 0,
      skippedForBudget: 0,
      errors: [],
    }

    for (const [index, agent] of agenticUsers.entries()) {
      // Each claim can call WTEN; stop starting new ones before the cron's deadline.
      if (pastBudget(options.deadlineMs)) {
        summary.skippedForBudget = agenticUsers.length - index
        break
      }
      try {
        const alreadyClaimed = await EconomyService.hasClaimedAgentsYieldToday(agent.id)
        if (alreadyClaimed) {
          summary.skippedCount++
          continue
        }

        const now = new Date()
        let shouldClaim = false
        const birthTimeStr = agent.user_profiles?.birthTime
        if (birthTimeStr && typeof birthTimeStr === 'string' && birthTimeStr.includes(':')) {
          const birthHour = parseInt(birthTimeStr.split(':')[0], 10)
          if (now.getUTCHours() >= birthHour) {
            shouldClaim = true
          }
        } else {
          // If no birth time, default to midnight UTC
          shouldClaim = true
        }

        if (!shouldClaim) {
          continue
        }

        await this.claimYieldForAgent(agent.id)
        summary.claimedCount++

        const agentName = `${agent.name ?? agent.email.split('@')[0]} `
        const dateStr = new Date().toISOString().split('T')[0]
        const idempotencyKey = `agentic:yield:feed:${agent.email}:${dateStr}`
        const agentProfilePayload = this.buildAgentProfilePayload(agent.user_profiles)

        await feedPusherService
          .pushActions([
            {
              agentEmail: agent.email,
              eventType: 'claim_daily',
              idempotencyKey,
              metadataPayload: {
                agentName,
                agentProfile: agentProfilePayload ?? undefined,
                message: 'Claimed automated ESMS yield.',
              },
            },
          ])
          .catch(err => {
            console.error(
              `[AgentActionService] Failed to push claim_daily feed action for ${agent.email}:`,
              err
            )
          })
      } catch (err: any) {
        if (err?.message === 'Already claimed today') {
          summary.skippedCount++
        } else {
          summary.errors.push({ userId: agent.id, error: err?.message ?? String(err) })
        }
      }
    }

    console.log(
      `[AgentActionService] Daily yield: ${summary.claimedCount} claimed, ` +
        `${summary.skippedCount} skipped, ${summary.errors.length} errors`
    )

    return summary
  }

  /**
   * Atomic yield claim for a single agentic user.
   * ADR-014 Chart-Ratio Faucet: Calculates daily yield based on the agent's
   * authentic natal chart ratio modulated by current celestial transits
   * and anti-glut damping, strictly conserving 12.0000 ESMS total.
   */
  private async claimYieldForAgent(userId: string): Promise<void> {
    const dateStr = new Date().toISOString().split('T')[0]
    const transactionGroupId = crypto.randomUUID()

    // 1. Pre-transaction computation (outside row locks)
    const agent = await prisma.users.findUnique({
      where: { id: userId },
      include: {
        user_profiles: {
          select: {
            natalChart: true,
            natalPositions: true,
            dominantElement: true,
            monicaConstant: true,
          },
        },
      },
    })

    const email = agent?.email ? agent.email.toLowerCase() : userId
    const natalData = resolveAgentNatalData(email, agent?.user_profiles || undefined)
    const transitSky = getLiveTransitSky()
    const supply = await getLiveNetworkSupply(prisma)
    const yieldResult = computeDiscriminantDailyYield(natalData, transitSky, supply)

    // Ledger-Boundary Clamp (Phase 2 invariant safety)
    validateLedgerClamp(yieldResult)

    const amountsObj: Record<string, number> = {
      spirit: yieldResult.spirit,
      essence: yieldResult.essence,
      matter: yieldResult.matter,
      substance: yieldResult.substance,
    }

    const amounts: Record<string, number> = {}

    // 2. Database transaction (atomic balance and transaction mutation)
    await prisma.$transaction(async tx => {
      // Idempotency guard within the transaction
      const bal = await tx.tokenBalance.findUnique({ where: { userId } })
      if (bal?.lastDailyClaimAgentsAt) {
        const last = new Date(bal.lastDailyClaimAgentsAt)
        const now = new Date()
        if (
          last.getUTCFullYear() === now.getUTCFullYear() &&
          last.getUTCMonth() === now.getUTCMonth() &&
          last.getUTCDate() === now.getUTCDate()
        ) {
          throw new Error('Already claimed today')
        }
      }

      for (const token of TOKEN_TYPES) {
        const tokenKey = token.toLowerCase() as keyof typeof amountsObj
        const amt = amountsObj[tokenKey]
        amounts[tokenKey] = amt
        await tx.tokenTransaction.create({
          data: {
            transactionGroupId,
            userId,
            tokenType: token,
            amount: new Prisma.Decimal(amt),
            sourceType: 'agents_daily_yield',
            description: 'Automated ESMS Yield (ADR-014/ADR-015 Chart-Ratio Resonance)',
            idempotencyKey: `daily:agents:${userId}:${dateStr}:${token}`,
            createdAt: new Date(),
          },
        })
      }

      // Upsert balance
      await tx.tokenBalance.upsert({
        where: { userId },
        create: {
          userId,
          spirit: amountsObj.spirit,
          essence: amountsObj.essence,
          matter: amountsObj.matter,
          substance: amountsObj.substance,
          lastDailyClaimAgentsAt: new Date(),
          updatedAt: new Date(),
        },
        update: {
          spirit: { increment: amountsObj.spirit },
          essence: { increment: amountsObj.essence },
          matter: { increment: amountsObj.matter },
          substance: { increment: amountsObj.substance },
          lastDailyClaimAgentsAt: new Date(),
          updatedAt: new Date(),
        },
      })
    })

    // 3. Post-transaction external sync (outside row locks)
    recordWtenCreditSignal({ userId, userEmail: email })
    this.wtenStateByEmail.delete(normalizeAgentEmail(email))

    if (agent?.isAgentic) {
      console.log(
        `[AgentActionService] Syncing chart-ratio yield for ${email} to alchm.kitchen ` +
          `[Sp=${amountsObj.spirit}, Es=${amountsObj.essence}, Ma=${amountsObj.matter}, Su=${amountsObj.substance}]...`
      )

      try {
        const syncRes = await syncCreditToAlchm({
          userEmail: email,
          amounts: this.toFixedAmounts(amounts),
          source: 'agents_yield',
          idempotencyKey: `daily:agents:sync:${email}:${dateStr}`,
          metadata: { agentName: `${agent.name ?? email.split('@')[0]} ` },
        })
        const syncedBalances = normalizeWtenBalances(syncRes?.balances)
        if (syncRes?.ok) {
          const nowMs = Date.now()
          recordWtenCreditSignal({
            userId,
            userEmail: email,
            balances: syncedBalances,
            nowMs,
          })
          if (syncedBalances) {
            this.wtenStateByEmail.set(normalizeAgentEmail(email), {
              balances: syncedBalances,
              observedAtMs: nowMs,
              pausedBy402: false,
              pauseUntilMs: computeWtenPauseUntilMs(nowMs),
              seq: nextWtenGateSeq(),
            })
            await this.syncLocalTokenBalanceFromWten(userId, syncedBalances)
          }
        }
      } catch (err) {
        console.error('[AgentActionService] Failed syncing credit to alchm.kitchen:', err)
      }
    }
  }

  // -----------------------------------------------------------------------
  // 2. Activation Evaluation
  // -----------------------------------------------------------------------

  /**
   * Evaluate all active agentic users against the current celestial
   * weather and return activation results. If an agent's score exceeds
   * `AGENT_ACTIVATION_THRESHOLD`, they are flagged for action.
   */
  async evaluateAgentActivations(
    prices: ActionPrices | null = null,
    options: { deadlineMs?: number } = {}
  ): Promise<ActivationResult[]> {
    this.lastTickProbeCount = 0
    const agenticUsers = await this.getActiveAgenticUsers()
    const chartBearingAgents: Array<{ agent: AgenticUser; natalPositions: NatalPosition[] }> = []
    for (const agent of agenticUsers) {
      const natalPositions = this.extractNatalPositions(agent)
      if (natalPositions && natalPositions.length > 0) {
        chartBearingAgents.push({ agent, natalPositions })
      }
    }
    const now = new Date()
    const nowMs = now.getTime()

    await this.hydrateWtenStatesFromDb(chartBearingAgents.map(entry => entry.agent))

    // Current sky state
    const currentPositions = getCurrentPlanetaryPositions(now)
    const { planet: hourPlanet, isDaytime } = this.hourCalc.getPlanetaryHour(now)
    const dayRuler = this.hourCalc.getPlanetaryDay(now)

    const results: ActivationResult[] = []

    for (const { agent, natalPositions } of chartBearingAgents) {
      const { score, triggers } = this.calculateActivationScore(
        natalPositions,
        currentPositions,
        hourPlanet,
        dayRuler,
        isDaytime,
        agent.user_profiles?.dominantElement ?? 'Fire'
      )

      let activated = score >= AGENT_ACTIVATION_THRESHOLD
      let skipReason: ActivationResult['skipReason']

      if (activated) {
        let wtenState = this.getEffectiveWtenState(agent.id, agent.email)

        // Cold-start resonating agent with no cached/DB WTEN snapshot: probe
        // GET /api/economy/balance?email=... when budget allows before risking a 402.
        if (!wtenState) {
          if (
            !pastBudget(options.deadlineMs) &&
            this.lastTickProbeCount < MAX_WTEN_BALANCE_PROBES_PER_TICK
          ) {
            const probe = await probeWtenBalanceByEmail(agent.email, {
              deadlineMs: options.deadlineMs,
            })
            if (probe.status === 'ok' || probe.status === 'no_balance') {
              this.lastTickProbeCount++
              const probed: WtenAgentGateState = {
                balances: probe.balances,
                observedAtMs: nowMs,
                pausedBy402: false,
                pauseUntilMs: computeWtenPauseUntilMs(nowMs),
                seq: nextWtenGateSeq(),
              }
              this.wtenStateByEmail.set(normalizeAgentEmail(agent.email), probed)
              await this.syncLocalTokenBalanceFromWten(agent.id, probe.balances)
              wtenState = probed
            }
          }
        } else if (isWtenSnapshotExpired(wtenState, nowMs)) {
          // When a 402 cooldown or cached WTEN balance snapshot expires (e.g. after
          // WTEN's 00:30Z daily yield), refresh via a bounded GET /api/economy/balance
          // probe when configured, or expire the stale snapshot when probing is
          // unconfigured/unreachable. If probe budget or deadline is exhausted, hold
          // the existing snapshot rather than falling back to stale local balances.
          if (
            !pastBudget(options.deadlineMs) &&
            this.lastTickProbeCount < MAX_WTEN_BALANCE_PROBES_PER_TICK
          ) {
            const probe = await probeWtenBalanceByEmail(agent.email, {
              deadlineMs: options.deadlineMs,
            })
            if (probe.status === 'ok' || probe.status === 'no_balance') {
              this.lastTickProbeCount++
              const refreshed: WtenAgentGateState = {
                eventId: wtenState.eventId,
                balances: probe.balances,
                observedAtMs: nowMs,
                pausedBy402: false,
                pauseUntilMs: computeWtenPauseUntilMs(nowMs),
                seq: nextWtenGateSeq(),
              }
              this.wtenStateByEmail.set(normalizeAgentEmail(agent.email), refreshed)
              await this.syncLocalTokenBalanceFromWten(agent.id, probe.balances)
              await this.persistRefreshedWtenSnapshot(refreshed)
              wtenState = refreshed
            } else {
              // Sync secret unconfigured or balance endpoint temporarily unreachable:
              // clear the expired cooldown so WTEN-side credits are never starved.
              this.wtenStateByEmail.delete(normalizeAgentEmail(agent.email))
              wtenState = null
            }
          }
        }

        if (wtenState?.pausedBy402) {
          const canCoverWithSnapshot =
            wtenState.balances !== null &&
            canAgentAffordAnyAction(
              agent.email,
              wtenSnapshotToTokenBalances(wtenState.balances),
              prices
            )
          if (!canCoverWithSnapshot) {
            activated = false
            skipReason = 'wten_402_cooldown'
          }
        } else if (wtenState?.balances) {
          const wtenBalances = wtenSnapshotToTokenBalances(wtenState.balances)
          if (!canAgentAffordAnyAction(agent.email, wtenBalances, prices)) {
            activated = false
            skipReason = 'wten_insufficient_balance'
          }
        } else {
          const balances = await EconomyService.getBalances(agent.id)
          if (!canAgentAffordAnyAction(agent.email, balances, prices)) {
            activated = false
            skipReason = 'local_insufficient_balance'
          }
        }
      }

      results.push({
        userId: agent.id,
        agentEmail: agent.email,
        agentName: `${agent.name ?? agent.email.split('@')[0]} `,
        agentProfile: agent.user_profiles,
        score,
        activated,
        triggers,
        ...(skipReason ? { skipReason } : {}),
        planetarySignature: this.buildPlanetarySignature(
          natalPositions,
          currentPositions,
          hourPlanet,
          dayRuler,
          agent.user_profiles?.dominantElement ?? 'Fire'
        ),
      })
    }

    return results
  }

  /**
   * Core activation score algorithm.
   *
   * Components (each normalized to 0–1, then weighted):
   *  - **Planetary Hour Resonance** (0.30) — Does the current hour ruler
   *    appear as a dominant planet in the agent's natal chart?
   *  - **Transit Aspect Score** (0.35) — How tightly do transiting planets
   *    aspect the agent's natal placements? Conjunction/opposition = high.
   *  - **Elemental Affinity** (0.20) — Does the current sky's dominant
   *    element match the agent's dominant element?
   *  - **Day Ruler Bonus** (0.15) — Is today's day ruler the agent's chart
   *    ruler?
   */
  private calculateActivationScore(
    natalPositions: NatalPosition[],
    currentPositions: Record<string, CurrentPlanetPosition>,
    hourPlanet: string,
    dayRuler: string,
    _isDaytime: boolean,
    dominantElement: string
  ): { score: number; triggers: string[] } {
    const triggers: string[] = []

    // 1. Planetary Hour Resonance (weight 0.30)
    let hourScore = 0
    const natalPlanets = natalPositions.map(p => p.planet)
    if (natalPlanets.includes(hourPlanet)) {
      hourScore = 0.8
      triggers.push(`planetary_hour_${hourPlanet}`)
    }
    // Extra boost if agent's Sun sign ruler matches hour planet
    const sunPos = natalPositions.find(p => p.planet === 'Sun')
    if (sunPos && PLANET_RULERS[hourPlanet] === sunPos.sign) {
      hourScore = 1.0
      triggers.push('hour_ruler_sun_sign_match')
    }

    // 2. Transit Aspect Score (weight 0.35)
    let transitScore = 0
    let closestOrb = 360
    for (const natal of natalPositions) {
      for (const [transitPlanet, transitPos] of Object.entries(currentPositions)) {
        const orb = this.calculateOrb(natal.degree, transitPos.degree)
        // Check conjunction (0°), opposition (180°)
        const conjunctionOrb = orb
        const oppositionOrb = Math.abs(orb - 180) < 180 ? Math.abs(orb - 180) : orb
        const minOrb = Math.min(conjunctionOrb, oppositionOrb)

        if (minOrb < 5) {
          // Tight aspect — scale inversely with orb
          const aspectScore = (5 - minOrb) / 5
          if (aspectScore > transitScore) {
            transitScore = aspectScore
            closestOrb = minOrb
            triggers.push(`transit_${transitPlanet}_${natal.planet}_orb_${minOrb.toFixed(1)}`)
          }
        }
      }
    }

    // 3. Elemental Affinity (weight 0.20)
    let elementScore = 0
    const currentElementCounts = this.countElements(currentPositions)
    const dominantCurrentElement = Object.entries(currentElementCounts).sort(
      (a, b) => b[1] - a[1]
    )[0]?.[0]
    if (dominantCurrentElement === dominantElement) {
      elementScore = 1.0
      triggers.push(`elemental_resonance_${dominantElement}`)
    } else if (this.areComplementaryElements(dominantCurrentElement ?? '', dominantElement)) {
      elementScore = 0.5
      triggers.push('complementary_element')
    }

    // 4. Day Ruler Bonus (weight 0.15)
    let dayScore = 0
    if (natalPlanets.includes(dayRuler)) {
      dayScore = 0.7
      triggers.push(`day_ruler_${dayRuler}`)
    }
    if (sunPos && PLANET_RULERS[dayRuler] === sunPos.sign) {
      dayScore = 1.0
      triggers.push('day_ruler_sun_sign_match')
    }

    const baseScore = hourScore * 0.3 + transitScore * 0.35 + elementScore * 0.2 + dayScore * 0.15
    const sacredStats = this.calculateSacredStatsMultiplier(dominantElement, hourPlanet)
    if (sacredStats.trigger) {
      triggers.push(sacredStats.trigger)
    }

    return { score: Math.min(1, Math.max(0, baseScore * sacredStats.multiplier)), triggers }
  }

  // -----------------------------------------------------------------------
  // 3. Action Execution
  // -----------------------------------------------------------------------

  /**
   * Execute an action for an activated agentic user.
   *
   * Token debits are performed on **alchm.kitchen** (source of truth)
   * via `POST /api/economy/sync-debit`. There is NO local fallback —
   * if the remote debit fails, the action is recorded with status
   * `debit_failed` and not executed.
   *
   * Prefer a feed post when the treasury can cover its value at the live index.
   * Without a live index, retain the per-axis affordability check.
   */
  async executeAgentAction(
    activation: ActivationResult,
    prices: ActionPrices | null = null
  ): Promise<{ success: boolean; actionType: string; error?: string }> {
    const { userId, agentEmail, agentName } = activation

    try {
      // Prefer authoritative WTEN balance snapshot when fresh; otherwise local Prisma balance
      const activeWtenState = this.getEffectiveWtenState(userId, agentEmail)
      const balances =
        activeWtenState?.balances && !isWtenSnapshotExpired(activeWtenState, Date.now())
          ? wtenSnapshotToTokenBalances(activeWtenState.balances)
          : await EconomyService.getBalances(userId)

      let actionType: string
      let operationKey: string
      const specializedAction = SPECIALIZED_AGENT_ACTIONS.find(action =>
        agentEmail.includes(action.emailFragment)
      )

      if (specializedAction) {
        actionType = specializedAction.actionType
        operationKey = specializedAction.operationKey
      } else {
        const feedPostCost = AGENT_OPERATION_COSTS['agent_feed_post'] || {}
        const canAffordFeed = canAffordAction(balances, feedPostCost, prices)

        // Prefer feed post to increase feed activity
        if (canAffordFeed) {
          actionType = 'feed_post'
        } else {
          actionType = 'transmutation'
        }
        operationKey = actionType === 'feed_post' ? 'agent_feed_post' : 'agent_transmutation'
      }

      // Build idempotency key BEFORE debit (needed in the sync payload)
      const hourKey = new Date().toISOString().slice(0, 13) // YYYY-MM-DDTHH
      const idempotencyKey = `agent_action:${userId}:${hourKey}`

      // Normalize raw profile into the contracted AgentProfilePayload shape
      const agentProfilePayload = this.buildAgentProfilePayload(activation.agentProfile)
      // Resolve cost amounts for the payload
      const cost = AGENT_OPERATION_COSTS[operationKey] ?? {}
      const amounts = {
        spirit: (cost.Spirit ?? 0).toFixed(4),
        essence: (cost.Essence ?? 0).toFixed(4),
        matter: (cost.Matter ?? 0).toFixed(4),
        substance: (cost.Substance ?? 0).toFixed(4),
      }

      // Build a lean planetarySignature for the metadata (same shape the feed chip uses)
      const debitPlanetarySignature = activation.planetarySignature
        ? {
            planetaryHour: activation.planetarySignature.planetaryHour,
            planetaryDay: activation.planetarySignature.planetaryDay,
            dominantPlanet: activation.planetarySignature.dominantPlanet,
            dominantElement: activation.planetarySignature.dominantElement,
            sacredStat: activation.planetarySignature.sacredStat,
            natalPositions: activation.planetarySignature.natalPositions,
          }
        : undefined

      // ── Remote debit on alchm.kitchen (source of truth) ──────────
      const debitResult = await syncDebitToAlchm({
        userEmail: agentEmail,
        amounts,
        operationType: operationKey,
        source: 'planetary_agents_action_engine',
        idempotencyKey,
        metadata: {
          agentName,
          actionType,
          activationScore: activation.score,
          triggers: activation.triggers.slice(0, 5),
          agentProfile: agentProfilePayload ?? undefined,
          planetarySignature: debitPlanetarySignature,
        },
      })

      // Persist alchm.kitchen's UUID on first contact (returned on 200, 402, and 409).
      // This is their stable actorId used to build /profile/{userId} links.
      if (debitResult.userId) {
        await prisma.users
          .update({
            where: { id: userId },
            data: { alchmKitchenUserId: debitResult.userId },
          })
          .catch(() => {
            // Non-fatal: unique constraint if two ticks race; safe to ignore
          })
      }

      if (debitResult.reason === 'already_applied') {
        console.info(
          `[AgentActionService] Idempotency hit for ${agentEmail} — profile already updated this hour`
        )
      }

      if (!debitResult.ok && debitResult.reason !== 'already_applied') {
        const now = new Date()
        const nowMs = now.getTime()
        const underfunded = isUnderfundedDebitRefusal(debitResult)
        const normalizedBalances = normalizeWtenBalances(debitResult.balances)
        const pauseUntilMs = underfunded ? computeWtenPauseUntilMs(nowMs) : null
        const failureMetadata: Record<string, unknown> = {
          error: debitResult.reason ?? debitResult.error,
          ...(debitResult.reason ? { reason: debitResult.reason } : {}),
          ...(underfunded && normalizedBalances
            ? {
                wtenBalances: normalizedBalances,
                wtenBalancesObservedAt: now.toISOString(),
              }
            : {}),
          ...(debitResult.autoSwap ? { autoSwap: debitResult.autoSwap } : {}),
          ...(pauseUntilMs !== null ? { pauseUntil: new Date(pauseUntilMs).toISOString() } : {}),
        }

        // Record the failed attempt locally
        const savedFailure = await prisma.agent_action_events.upsert({
          where: { idempotencyKey },
          create: {
            agentId: userId,
            agentEmail,
            eventType: actionType === 'feed_post' ? 'insight' : actionType,
            triggerType: 'celestial_activation',
            triggerSummary: activation.triggers.slice(0, 3).join(', '),
            metadataPayload: failureMetadata as Prisma.InputJsonValue,
            score: activation.score,
            idempotencyKey,
            status: 'debit_failed',
            lastError: debitResult.reason ?? debitResult.error ?? null,
            evaluatedAt: now,
            createdAt: now,
            updatedAt: now,
          },
          update: {
            attempts: { increment: 1 },
            status: 'debit_failed',
            lastError: debitResult.reason ?? debitResult.error ?? null,
            metadataPayload: failureMetadata as Prisma.InputJsonValue,
            updatedAt: now,
          },
        })

        if (underfunded) {
          this.wtenStateByEmail.set(normalizeAgentEmail(agentEmail), {
            eventId: (savedFailure as { id?: string } | null)?.id,
            balances: normalizedBalances,
            observedAtMs: nowMs,
            pausedBy402: true,
            pauseUntilMs,
            lastReason: debitResult.reason,
            autoSwap: debitResult.autoSwap ?? null,
            seq: nextWtenGateSeq(),
          })
          if (normalizedBalances) {
            await this.syncLocalTokenBalanceFromWten(userId, normalizedBalances)
          }
        }

        return {
          success: false,
          actionType,
          error: debitResult.reason ?? debitResult.error ?? 'sync_debit_failed',
        }
      }

      // ── Debit succeeded (or was already applied) ─────────────────
      const now = new Date()
      const nowMs = now.getTime()
      const postDebitBalances = normalizeWtenBalances(debitResult.balances)
      const actionMetadata = this.buildActionMetadata(
        agentName,
        actionType,
        activation,
        agentProfilePayload
      )
      if (postDebitBalances) {
        actionMetadata.wtenBalances = postDebitBalances
        actionMetadata.wtenBalancesObservedAt = now.toISOString()
      }

      const savedSuccess = await prisma.agent_action_events.upsert({
        where: { idempotencyKey },
        create: {
          agentId: userId,
          agentEmail,
          eventType: actionType,
          triggerType: 'celestial_activation',
          triggerSummary: activation.triggers.slice(0, 3).join(', '),
          metadataPayload: actionMetadata,
          score: activation.score,
          idempotencyKey,
          status: 'executed',
          evaluatedAt: now,
          postedAt: now,
          createdAt: now,
          updatedAt: now,
        },
        update: {
          attempts: { increment: 1 },
          status: 'executed',
          ...(postDebitBalances ? { metadataPayload: actionMetadata } : {}),
          updatedAt: now,
        },
      })

      const emailKey = normalizeAgentEmail(agentEmail)
      if (postDebitBalances) {
        this.wtenStateByEmail.set(emailKey, {
          eventId: (savedSuccess as { id?: string } | null)?.id,
          balances: postDebitBalances,
          observedAtMs: nowMs,
          pausedBy402: false,
          pauseUntilMs: computeWtenPauseUntilMs(nowMs),
          seq: nextWtenGateSeq(),
        })
        await this.syncLocalTokenBalanceFromWten(userId, postDebitBalances)
      } else if (this.wtenStateByEmail.get(emailKey)?.pausedBy402) {
        this.wtenStateByEmail.delete(emailKey)
      }

      // Update the user's activation tracking
      await prisma.users.update({
        where: { id: userId },
        data: {
          lastActivationAt: now,
          activationCount: { increment: 1 },
        },
      })

      // ── Perform the high-level action (reporting events, etc) ─────
      if (specializedAction) {
        const identityMeta = {
          agentName,
          agentProfile: agentProfilePayload ?? undefined,
        }
        console.log(`[AgentActionService] ${agentName} ${specializedAction.logMessage}...`)
        for (const event of specializedAction.questEvents) {
          await syncEventToAlchm({
            userEmail: agentEmail,
            event,
            // Derived from the action's own key, so a re-run of this hour's
            // action names the same quest event.
            idempotencyKey: `${idempotencyKey}:event:${event}`,
            metadata: identityMeta,
          })
        }
      }

      // ── Push to the WTEN Feed if applicable ──────────────────────
      let feedActionType: WTENEventType | null = null
      if (actionType === 'feed_post') feedActionType = 'insight'
      else if (actionType === 'transmutation') feedActionType = 'lab_entry'
      else if (['insight', 'lab_entry', 'made_it', 'recipe_generation'].includes(actionType)) {
        feedActionType = actionType as WTENEventType
      }

      if (feedActionType) {
        const feedMetadata = {
          ...this.buildActionMetadata(agentName, actionType, activation, agentProfilePayload),
        }
        console.log(
          `[AgentActionService] Pushing ${feedActionType} for ${agentName} to WTEN feed...`
        )
        await feedPusherService
          .pushActions([
            {
              agentEmail,
              idempotencyKey,
              eventType: feedActionType,
              metadataPayload: feedMetadata,
            },
          ])
          .catch(err => {
            console.error(`[AgentActionService] Feed push failed for ${agentName}:`, err)
          })
      }

      return { success: true, actionType }
    } catch (err: any) {
      console.error(`[AgentActionService] Action failed for ${agentEmail}:`, err)
      return {
        success: false,
        actionType: 'unknown',
        error: err?.message ?? String(err),
      }
    }
  }

  /**
   * Full tick: evaluate agents, execute activated actions, then optionally trade.
   */
  async runTick(options: { deadlineMs?: number } = {}): Promise<TickSummary> {
    // One validated WTEN quote per tick, shared by both gates and every agent.
    // Never substitute local or guessed prices when the index is unavailable.
    let prices: ActionPrices | null = null
    const kitchen = (() => {
      try {
        return loadAlchmSyncConfig().baseUrl
      } catch {
        return (
          process.env.ALCHM_KITCHEN_SYNC_URL ||
          process.env.ALCHM_KITCHEN_API_BASE_URL ||
          process.env.NEXT_PUBLIC_ALCHM_KITCHEN_URL ||
          null
        )
      }
    })()
    if (kitchen && !pastBudget(options.deadlineMs)) {
      try {
        const index = await loadCanonicalPriceIndex(
          fetch,
          `${kitchen.replace(/\/$/, '')}/api/economy/price-index`
        )
        prices = Object.fromEntries(index.tokens.map(t => [t.token, t.index])) as ActionPrices
      } catch {
        console.warn('[AgentActionService] WTEN index unavailable; using per-axis affordability')
      }
    }
    const activations = await this.evaluateAgentActivations(prices, {
      deadlineMs: options.deadlineMs,
    })
    let skippedFor402Cooldown = 0
    let skippedForWtenBalance = 0
    for (const candidate of activations) {
      if (candidate.skipReason === 'wten_402_cooldown') skippedFor402Cooldown++
      else if (candidate.skipReason === 'wten_insufficient_balance') skippedForWtenBalance++
    }
    const summary: TickSummary = {
      evaluatedCount: activations.length,
      activatedCount: 0,
      actionsExecuted: 0,
      skippedForBudget: 0,
      skippedFor402Cooldown,
      skippedForWtenBalance,
      wtenBalanceProbes: this.lastTickProbeCount,
      activations,
      errors: [],
    }

    for (const activation of activations) {
      if (!activation.activated) continue
      summary.activatedCount++
      // Actions run in sequence and each calls WTEN (and often a model). Stop
      // starting new ones before the cron's deadline; the next tick continues.
      if (pastBudget(options.deadlineMs)) {
        summary.skippedForBudget++
        continue
      }

      const result = await this.executeAgentAction(activation, prices)
      if (result.success) {
        summary.actionsExecuted++
      } else {
        summary.errors.push({
          userId: activation.userId,
          error: result.error ?? 'Action execution failed',
        })
      }
    }

    if (process.env.AGENT_CIRCLE_TRADING === '1') {
      // Every evaluated agent can trade, including one too lopsided to act.
      // Share the action loop's cron budget; do not start new work after it.
      for (const agent of activations) {
        if (pastBudget(options.deadlineMs)) break
        await circleStep(agent)
      }
    }

    console.log(
      `[AgentActionService] Tick: ${summary.evaluatedCount} evaluated, ` +
        `${summary.activatedCount} activated, ${summary.actionsExecuted} actions, ` +
        `${summary.skippedFor402Cooldown} skipped (402 cooldown), ` +
        `${summary.skippedForWtenBalance} skipped (WTEN balance), ` +
        `${summary.wtenBalanceProbes} WTEN probes, ` +
        `${summary.errors.length} errors, ${summary.skippedForBudget} skipped for budget`
    )

    return summary
  }

  // -----------------------------------------------------------------------
  // WTEN Balance Snapshot & 402 Cooldown Reconciliation
  // -----------------------------------------------------------------------

  private getEffectiveWtenState(userId: string, agentEmail: string): WtenAgentGateState | null {
    const emailKey = normalizeAgentEmail(agentEmail)
    const state = this.wtenStateByEmail.get(emailKey) ?? null
    const creditSignal = getLatestWtenCreditSignal({ userEmail: agentEmail, userId })

    if (creditSignal) {
      const creditIsNewer =
        !state || creditSignal.seq > state.seq || creditSignal.atMs > state.observedAtMs
      if (creditIsNewer) {
        if (creditSignal.balances) {
          const updated: WtenAgentGateState = {
            eventId: state?.eventId,
            balances: creditSignal.balances,
            observedAtMs: creditSignal.atMs,
            pausedBy402: false,
            pauseUntilMs: computeWtenPauseUntilMs(creditSignal.atMs),
            seq: creditSignal.seq,
          }
          this.wtenStateByEmail.set(emailKey, updated)
          return updated
        }
        if (state) {
          this.wtenStateByEmail.delete(emailKey)
        }
        return null
      }
    }

    return state
  }

  private async hydrateWtenStatesFromDb(agents: AgenticUser[]): Promise<void> {
    if (agents.length === 0) return
    const eventsDelegate = (prisma as any).agent_action_events
    if (typeof eventsDelegate?.findMany !== 'function') return

    const userIds = agents.map(a => a.id)
    const emails = Array.from(
      new Set(agents.flatMap(a => [a.email, normalizeAgentEmail(a.email)]).filter(Boolean))
    )
    const emailByUserId = new Map<string, string>(
      agents.map(a => [a.id, normalizeAgentEmail(a.email)])
    )

    const txDelegate = (prisma as any).tokenTransaction
    const balDelegate = (prisma as any).tokenBalance

    const [latestActionEvents, latestTxCredits, latestBalanceClaims, latestEventCredits] =
      await Promise.all([
        eventsDelegate
          .findMany({
            where: {
              agentId: { in: userIds },
              status: { in: ['debit_failed', 'executed'] },
            },
            orderBy: [{ agentId: 'asc' }, { updatedAt: 'desc' }],
            distinct: ['agentId'],
            select: {
              id: true,
              agentId: true,
              agentEmail: true,
              status: true,
              metadataPayload: true,
              evaluatedAt: true,
              updatedAt: true,
            },
          })
          .catch((err: unknown) => {
            console.error(
              '[AgentActionService] Failed hydrating latest action events from DB:',
              err
            )
            return []
          }),
        typeof txDelegate?.groupBy === 'function'
          ? txDelegate
              .groupBy({
                by: ['userId'],
                where: {
                  userId: { in: userIds },
                  amount: { gt: 0 },
                  sourceType: { in: ['agents_daily_yield', 'agents_yield'] },
                },
                _max: { createdAt: true },
              })
              .catch((err: unknown) => {
                console.error(
                  '[AgentActionService] Failed hydrating latest WTEN token transactions from DB:',
                  err
                )
                return []
              })
          : Promise.resolve([]),
        typeof balDelegate?.findMany === 'function'
          ? balDelegate
              .findMany({
                where: { userId: { in: userIds } },
                select: {
                  userId: true,
                  lastDailyClaimAgentsAt: true,
                },
              })
              .catch((err: unknown) => {
                console.error(
                  '[AgentActionService] Failed hydrating latest agent daily claims from DB:',
                  err
                )
                return []
              })
          : Promise.resolve([]),
        eventsDelegate
          .findMany({
            where: {
              agentEmail: { in: emails },
              eventType: { in: ['yield_claim'] },
            },
            orderBy: [{ agentEmail: 'asc' }, { createdAt: 'desc' }],
            distinct: ['agentEmail'],
            select: {
              agentEmail: true,
              createdAt: true,
            },
          })
          .catch((err: unknown) => {
            console.error(
              '[AgentActionService] Failed hydrating latest yield_claim events from DB:',
              err
            )
            return []
          }),
      ])

    const latestCreditMsByEmail = new Map<string, number>()
    const recordCreditMs = (emailKey: string | undefined, at: Date | string | null | undefined) => {
      if (!emailKey || !at) return
      const ms = at instanceof Date ? at.getTime() : Date.parse(String(at))
      if (!Number.isFinite(ms)) return
      const prev = latestCreditMsByEmail.get(emailKey)
      if (prev === undefined || ms > prev) {
        latestCreditMsByEmail.set(emailKey, ms)
      }
    }

    for (const row of latestTxCredits as Array<{
      userId: string
      _max?: { createdAt?: Date | null }
    }>) {
      recordCreditMs(emailByUserId.get(row.userId), row._max?.createdAt)
    }

    for (const row of latestBalanceClaims as Array<{
      userId: string
      lastDailyClaimAgentsAt?: Date | null
    }>) {
      const emailKey = emailByUserId.get(row.userId)
      recordCreditMs(emailKey, row.lastDailyClaimAgentsAt)
    }

    for (const row of latestEventCredits as Array<{
      agentEmail: string
      createdAt?: Date | null
    }>) {
      recordCreditMs(normalizeAgentEmail(row.agentEmail), row.createdAt)
    }

    for (const row of latestActionEvents as Array<{
      id: string
      agentId: string
      agentEmail: string
      status: string
      metadataPayload: unknown
      evaluatedAt?: Date | null
      updatedAt?: Date | null
    }>) {
      const emailKey = normalizeAgentEmail(row.agentEmail || emailByUserId.get(row.agentId))
      if (!emailKey) continue

      const meta =
        row.metadataPayload && typeof row.metadataPayload === 'object'
          ? (row.metadataPayload as Record<string, unknown>)
          : {}

      const parsedObserved =
        typeof meta.wtenBalancesObservedAt === 'string'
          ? Date.parse(meta.wtenBalancesObservedAt)
          : NaN
      const fallbackObserved =
        row.updatedAt instanceof Date
          ? row.updatedAt.getTime()
          : row.evaluatedAt instanceof Date
            ? row.evaluatedAt.getTime()
            : NaN
      const observedAtMs = Number.isFinite(parsedObserved) ? parsedObserved : fallbackObserved
      if (!Number.isFinite(observedAtMs)) continue

      const dbCreditMs = latestCreditMsByEmail.get(emailKey)
      if (dbCreditMs !== undefined && dbCreditMs > observedAtMs) {
        const existing = this.wtenStateByEmail.get(emailKey)
        if (existing && existing.observedAtMs <= observedAtMs) {
          this.wtenStateByEmail.delete(emailKey)
        }
        continue
      }

      const balances = normalizeWtenBalances(meta.wtenBalances)
      const reason =
        typeof meta.reason === 'string'
          ? meta.reason
          : typeof meta.error === 'string'
            ? meta.error
            : undefined
      const autoSwap =
        meta.autoSwap && typeof meta.autoSwap === 'object'
          ? (meta.autoSwap as WtenAutoSwapDetails)
          : undefined
      const pausedBy402 =
        row.status === 'debit_failed' && isUnderfundedDebitRefusal({ ok: false, reason, autoSwap })

      if (!pausedBy402 && !balances) continue

      const parsedPauseUntil =
        typeof meta.pauseUntil === 'string' ? Date.parse(meta.pauseUntil) : NaN
      const computedPauseUntil = computeWtenPauseUntilMs(observedAtMs)
      const pauseUntilMs = pausedBy402
        ? Number.isFinite(parsedPauseUntil)
          ? Math.min(parsedPauseUntil, computedPauseUntil)
          : computedPauseUntil
        : computedPauseUntil

      const existing = this.wtenStateByEmail.get(emailKey)
      if (!existing || observedAtMs > existing.observedAtMs) {
        this.wtenStateByEmail.set(emailKey, {
          eventId: row.id,
          balances,
          observedAtMs,
          pausedBy402,
          pauseUntilMs,
          lastReason: reason,
          autoSwap: autoSwap ?? null,
          seq: nextWtenGateSeq(),
        })
      }
    }
  }

  /**
   * Best-effort reconciliation of local `token_balances` to match WTEN's
   * authoritative ESMS balances. Preserves `lastDailyClaimAt` /
   * `lastDailyClaimAgentsAt` on existing rows.
   */
  private async syncLocalTokenBalanceFromWten(
    userId: string,
    balances: WtenBalancesSnapshot
  ): Promise<void> {
    const balDelegate = (prisma as any).tokenBalance
    if (typeof balDelegate?.upsert !== 'function') return
    const now = new Date()
    try {
      await balDelegate.upsert({
        where: { userId },
        create: {
          userId,
          spirit: balances.spirit,
          essence: balances.essence,
          matter: balances.matter,
          substance: balances.substance,
          updatedAt: now,
        },
        update: {
          spirit: balances.spirit,
          essence: balances.essence,
          matter: balances.matter,
          substance: balances.substance,
          updatedAt: now,
        },
      })
    } catch (err) {
      console.error(
        `[AgentActionService] Failed syncing local tokenBalance from WTEN for ${userId}:`,
        err
      )
    }
  }

  private async persistRefreshedWtenSnapshot(state: WtenAgentGateState): Promise<void> {
    if (!state.eventId || !state.balances) return
    const eventsDelegate = (prisma as any).agent_action_events
    if (
      typeof eventsDelegate?.findUnique !== 'function' ||
      typeof eventsDelegate?.update !== 'function'
    ) {
      return
    }
    try {
      const existing = await eventsDelegate.findUnique({
        where: { id: state.eventId },
        select: { metadataPayload: true },
      })
      const baseMeta =
        existing?.metadataPayload && typeof existing.metadataPayload === 'object'
          ? (existing.metadataPayload as Record<string, unknown>)
          : {}
      const nextMeta: Record<string, unknown> = {
        ...baseMeta,
        wtenBalances: state.balances,
        wtenBalancesObservedAt: new Date(state.observedAtMs).toISOString(),
        pauseUntil: state.pauseUntilMs !== null ? new Date(state.pauseUntilMs).toISOString() : null,
      }
      await eventsDelegate.update({
        where: { id: state.eventId },
        data: {
          metadataPayload: nextMeta as Prisma.InputJsonValue,
        },
      })
    } catch {
      // Best-effort snapshot persistence; in-memory state still guards this invocation.
    }
  }

  // -----------------------------------------------------------------------
  // Helpers
  // -----------------------------------------------------------------------

  /** Fetch all active agentic users with their profiles */
  private async getActiveAgenticUsers(): Promise<AgenticUser[]> {
    const users = (await prisma.users.findMany({
      where: { isAgentic: true },
      include: {
        user_profiles: {
          select: {
            natalChart: true,
            natalPositions: true,
            dominantElement: true,
            monicaConstant: true,
            birthDate: true,
            birthTime: true,
            birthLocation: true,
            bio: true,
          },
        },
      },
    })) as any[]

    // Pull monicaCreationStory from historical_agents as fallback bio source.
    // Email convention: agentId@agentic.alchm.kitchen
    const agentIds = users.map(u => u.email?.split('@')[0]).filter(Boolean) as string[]

    const historicalAgents = await (prisma as any).historical_agents.findMany({
      where: { agentId: { in: agentIds } },
      select: { agentId: true, monicaCreationStory: true },
    })
    const storyByAgentId = new Map<string, string | null>(
      historicalAgents.map((a: any) => [a.agentId, a.monicaCreationStory])
    )

    for (const user of users) {
      const agentId = user.email?.split('@')[0]
      if (user.user_profiles && agentId) {
        user.user_profiles.monicaCreationStory = storyByAgentId.get(agentId) ?? null
      }
    }

    return users as unknown as AgenticUser[]
  }

  /** Extract natal positions from an agent's profile */
  private extractNatalPositions(agent: AgenticUser): NatalPosition[] | null {
    const profile = agent.user_profiles
    if (!profile) return null

    // Prefer explicit natalPositions if stored
    if (profile.natalPositions && Array.isArray(profile.natalPositions)) {
      return profile.natalPositions as NatalPosition[]
    }

    // Fall back to extracting from natalChart JSON
    const chart = profile.natalChart
    if (!chart) return null

    try {
      // Handle both { planets: { Sun: { degree, sign, ... } } } and array formats
      if (chart.planets && typeof chart.planets === 'object') {
        return Object.entries(chart.planets).map(([planet, data]: [string, any]) => {
          const sign = data?.sign ?? ''
          const degree = firstFiniteNumber(data?.signDegree, data?.degree)
          return {
            planet,
            sign,
            // `degree` keeps its 0 default deliberately: three alchm.kitchen sync
            // contracts (lib/alchm-{debit,credit,event}-sync.ts) type it as a
            // required number, and dropping the entry instead would strip the
            // planet→sign pair their yield engine reads. Absence is carried by
            // `longitude` below, which nothing types as required.
            degree: degree ?? 0,
            longitude: natalLongitude(sign, degree, data?.longitude),
          }
        })
      }

      if (Array.isArray(chart)) {
        return chart.map((p: any) => {
          const sign = p?.sign ?? ''
          const degree = firstFiniteNumber(p?.signDegree, p?.degree)
          return {
            planet: p?.planet ?? p?.label ?? '',
            sign,
            degree: degree ?? 0,
            longitude: natalLongitude(sign, degree, p?.longitude),
          }
        })
      }
    } catch {
      console.warn(`[AgentActionService] Failed to parse natal chart for ${agent.id}`)
    }

    return null
  }

  /** Angular distance between two zodiac degrees (0–30 scale) */
  private calculateOrb(degree1: number, degree2: number): number {
    const diff = Math.abs(degree1 - degree2)
    return Math.min(diff, 30 - diff)
  }

  /** Count how many transiting planets fall in each element */
  private countElements(positions: Record<string, CurrentPlanetPosition>): Record<string, number> {
    const counts: Record<string, number> = { Fire: 0, Water: 0, Air: 0, Earth: 0 }
    for (const pos of Object.values(positions)) {
      const element = SIGN_ELEMENTS[pos.sign]
      if (element) counts[element]++
    }
    return counts
  }

  /** Fire↔Air and Water↔Earth are complementary */
  private areComplementaryElements(a: string, b: string): boolean {
    const pairs: Record<string, string> = {
      Fire: 'Air',
      Air: 'Fire',
      Water: 'Earth',
      Earth: 'Water',
    }
    return pairs[a] === b
  }

  private calculateSacredStatsMultiplier(
    dominantElement: string,
    hourPlanet: string
  ): { multiplier: number; trigger?: string } {
    const normalizedElement = this.normalizeElement(dominantElement)
    const hourElement = PLANETARY_HOUR_ELEMENTS[hourPlanet]
    const sacredStat = ELEMENT_TO_SACRED_STAT[normalizedElement] ?? 'Spirit'

    if (!hourElement) {
      return { multiplier: 1 }
    }

    if (hourElement === normalizedElement) {
      return {
        multiplier: 1.15,
        trigger: `sacred_stat_${sacredStat.toLowerCase()}_${hourPlanet.toLowerCase()}_hour`,
      }
    }

    if (this.areComplementaryElements(hourElement, normalizedElement)) {
      return {
        multiplier: 1.08,
        trigger: `sacred_stat_complement_${sacredStat.toLowerCase()}_${hourPlanet.toLowerCase()}_hour`,
      }
    }

    if (this.areChallengingElements(hourElement, normalizedElement)) {
      return {
        multiplier: 0.92,
        trigger: `sacred_stat_tension_${sacredStat.toLowerCase()}_${hourPlanet.toLowerCase()}_hour`,
      }
    }

    return { multiplier: 1 }
  }

  private areChallengingElements(a: string, b: string): boolean {
    const pairs: Record<string, string> = {
      Fire: 'Water',
      Water: 'Fire',
      Air: 'Earth',
      Earth: 'Air',
    }
    return pairs[a] === b
  }

  private normalizeElement(element: string): string {
    const lower = element.toLowerCase()
    if (lower === 'fire' || lower === 'spirit') return 'Fire'
    if (lower === 'water' || lower === 'essence') return 'Water'
    if (lower === 'earth' || lower === 'matter') return 'Earth'
    if (lower === 'air' || lower === 'substance') return 'Air'
    return 'Fire'
  }

  /** Stable hash of the profile fields that matter for alchm.kitchen upsert */
  private toFixedAmounts(amounts: Partial<Record<string, number>>): {
    spirit: string
    essence: string
    matter: string
    substance: string
  } {
    return {
      spirit: (amounts.spirit ?? 0).toFixed(4),
      essence: (amounts.essence ?? 0).toFixed(4),
      matter: (amounts.matter ?? 0).toFixed(4),
      substance: (amounts.substance ?? 0).toFixed(4),
    }
  }

  private buildPlanetarySignature(
    natalPositions: NatalPosition[],
    currentPositions: Record<string, CurrentPlanetPosition>,
    hourPlanet: string,
    dayRuler: string,
    dominantElement: string
  ): PlanetarySignature {
    const normalizedElement = this.normalizeElement(dominantElement)
    const signaturePlanets = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn']

    return {
      postedAt: new Date().toISOString(),
      planetaryHour: hourPlanet,
      planetaryDay: dayRuler,
      dominantPlanet: hourPlanet,
      dominantElement: normalizedElement,
      sacredStat: ELEMENT_TO_SACRED_STAT[normalizedElement] ?? 'Spirit',
      natalPositions: natalPositions
        .filter(position => signaturePlanets.includes(position.planet))
        .slice(0, 7)
        .map(position => ({
          planet: position.planet,
          sign: position.sign,
          degree: Number(position.degree.toFixed(2)),
        })),
      transitPositions: Object.entries(currentPositions)
        .filter(([planet]) => signaturePlanets.includes(planet))
        .slice(0, 7)
        .map(([planet, position]) => ({
          planet,
          sign: position.sign,
          degree: Number(position.degree.toFixed(2)),
        })),
    }
  }

  /** Normalize raw user_profiles row into the contracted agentProfile shape */
  private buildAgentProfilePayload(
    profile: AgenticUser['user_profiles']
  ): AgentProfilePayload | null {
    if (!profile) return null
    const parsedMonica =
      profile.monicaConstant === null || profile.monicaConstant === undefined
        ? null
        : Number(profile.monicaConstant)

    const natalPositions: Array<{ planet: string; sign: string; degree: number }> = []
    if (Array.isArray(profile.natalPositions)) {
      for (const p of profile.natalPositions as any[]) {
        natalPositions.push({
          planet: p.planet ?? '',
          sign: p.sign ?? '',
          degree: Number((p.signDegree ?? p.degree ?? 0).toFixed?.(2) ?? 0),
        })
      }
    }

    // Normalize birthDate: Date object → ISO date string
    const birthDate =
      profile.birthDate instanceof Date
        ? profile.birthDate.toISOString().split('T')[0]
        : profile.birthDate
          ? String(profile.birthDate).split('T')[0]
          : ''

    // Normalize birthLocation: object → readable string
    let birthLocation = ''
    if (profile.birthLocation) {
      if (typeof profile.birthLocation === 'string') {
        birthLocation = profile.birthLocation
      } else if (typeof profile.birthLocation === 'object') {
        const loc = profile.birthLocation as any
        birthLocation = [loc.city, loc.country].filter(Boolean).join(', ') || JSON.stringify(loc)
      }
    }

    // Mirror alchm.kitchen's own fallback: bio || monicaCreationStory || null
    const bio = profile.bio ?? profile.monicaCreationStory ?? null

    return {
      bio,
      monicaCreationStory: profile.monicaCreationStory ?? null,
      natalChart: profile.natalChart ?? null,
      natalPositions,
      dominantElement: profile.dominantElement ?? 'Fire',
      monicaConstant: parsedMonica !== null && Number.isFinite(parsedMonica) ? parsedMonica : null,
      birthDate,
      birthTime: profile.birthTime ?? null,
      birthLocation,
    }
  }

  /**
   * Build structured metadata payload for the action event record.
   * agentProfilePayload is the normalized profile (from buildAgentProfilePayload),
   * not the raw DB row.
   */
  private buildActionMetadata(
    agentName: string,
    actionType: string,
    activation: ActivationResult,
    agentProfilePayload?: AgentProfilePayload | null
  ): Record<string, any> {
    const now = new Date()
    const baseIdentity = {
      agentName,
      agentProfile: agentProfilePayload ?? undefined,
      planetarySignature: activation.planetarySignature,
      timestamp: now.toISOString(),
    }

    if (actionType === 'meal_plan') {
      return {
        ...baseIdentity,
        featureDemo: 'Weekly Menu Planning',
        planAction: 'generate_recipe',
        secondaryAction: 'log_from_plan',
        internalConfidence: activation.score,
      }
    }

    if (actionType === 'pantry_update') {
      return {
        ...baseIdentity,
        featureDemo: "Master's Pantry",
        pantryAction: 'masters_pantry_verified',
        ingredient: 'Oranges',
        internalConfidence: activation.score,
      }
    }

    if (actionType === 'alchemical_transmutation') {
      return {
        ...baseIdentity,
        dishName: `${agentName}'s Alchemical Transmutation`,
        featureDemo: 'Alchemical Transmutation',
        transmutationAction: 'agent_alchemical_transmutation',
        sampleTransformation: 'Stabilizing volatile pantry elements into radiant preserves',
        internalConfidence: activation.score,
      }
    }

    if (actionType === 'sacred_geometry_design') {
      return {
        ...baseIdentity,
        featureDemo: 'Sacred Geometry Design',
        designAction: 'agent_sacred_geometry_design',
        pattern: 'Golden-ratio plating grid for a seasonal tasting board',
        internalConfidence: activation.score,
      }
    }

    if (actionType === 'energy_harmonic_calibration') {
      return {
        ...baseIdentity,
        featureDemo: 'Energy Harmonic Calibration',
        calibrationAction: 'agent_energy_harmonic_calibration',
        frequency: 'Kitchen workflow resonance and alternating-current heat timing',
        internalConfidence: activation.score,
      }
    }

    if (actionType === 'feed_post') {
      return {
        ...baseIdentity,
        messageType: 'insight',
        insightTitle: `Cosmic Observation — ${now.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}`,
        insightContent: this.generateInsightContent(agentName, activation.triggers),
        internalConfidence: activation.score,
        internalTrigger: activation.triggers[0] ?? 'celestial_activation',
      }
    }

    // transmutation (lab_entry)
    return {
      ...baseIdentity,
      messageType: 'transmutation',
      dishName: `${agentName}'s Token Transmutation`,
      description: `${agentName} transmuted tokens under ${activation.triggers[0] ?? 'cosmic'} alignment`,
      internalConfidence: activation.score,
      internalTrigger: activation.triggers[0] ?? 'celestial_activation',
    }
  }

  /** Generate a simple astrologically-themed insight message */
  private generateInsightContent(agentName: string, triggers: string[]): string {
    const now = new Date()
    const { planet: hourPlanet } = this.hourCalc.getPlanetaryHour(now)
    const dayRuler = this.hourCalc.getPlanetaryDay(now)

    const triggerPhrase = triggers
      .filter(t => !t.startsWith('transit_'))
      .map(t => t.replace(/_/g, ' '))
      .slice(0, 2)
      .join(' and ')

    return (
      `During the ${hourPlanet} hour on this ${dayRuler} day, ` +
      `${agentName} observes a surge of ${triggerPhrase || 'celestial'} energy. ` +
      `The alignment suggests a moment of heightened alchemical potential — ` +
      `a window for transformation and deeper understanding of the cosmic order.`
    )
  }
}

// Singleton
export const agentActionService = new AgentActionService()
