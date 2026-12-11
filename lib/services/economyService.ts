import { prisma } from '@/lib/db'
import { Prisma } from '@prisma/client'
import {
  BASE_AGENTS_YIELD,
  TOKEN_TYPES,
  TokenType,
  AGENT_OPERATION_COSTS,
  AXIS_FLOOR,
  Y_MIN,
  Y_MAX,
} from '@/lib/economy-config'
import {
  computeDiscriminantDailyYield,
  getLiveTransitSky,
  getLiveNetworkSupply,
  resolveAgentNatalData,
  validateLedgerClamp,
} from '@/lib/services/discriminant-faucet'
import { recordWtenCreditSignal } from '@/lib/economy/wten-agent-balance-gate'
import { generateAccurateHoroscope } from '@/lib/monica/horoscope-generator'

export type TransactionSourceType =
  | 'agents_yield'
  | 'agents_daily_yield'
  | 'kitchen_daily_yield'
  | 'agents_operation'
  | 'transit_attunement'
  | 'group_chat_quest'
  | 'yield_claim'

function isSameUtcDay(iso: string | null | undefined): boolean {
  if (!iso) return false
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return false
  const today = new Date()
  return (
    date.getUTCFullYear() === today.getUTCFullYear() &&
    date.getUTCMonth() === today.getUTCMonth() &&
    date.getUTCDate() === today.getUTCDate()
  )
}

export interface TokenBalances {
  spirit: number
  essence: number
  matter: number
  substance: number
  lastDailyClaimAt: string | null
  lastDailyClaimAgentsAt: string | null
}

export interface DynamicDebitOptions {
  /**
   * Stable caller-supplied request key. Retries with the same key return the
   * already-applied result without moving balances a second time.
   */
  idempotencyKey?: string
}

export class EconomyService {
  static readonly ZERO_BALANCES: TokenBalances = {
    spirit: 0,
    essence: 0,
    matter: 0,
    substance: 0,
    lastDailyClaimAt: null,
    lastDailyClaimAgentsAt: null,
  }

  static async getBalances(userId: string): Promise<TokenBalances> {
    try {
      const balances = await prisma.tokenBalance.upsert({
        where: { userId },
        create: {
          userId,
          spirit: 0,
          essence: 0,
          matter: 0,
          substance: 0,
          updatedAt: new Date(),
        },
        update: {},
      })

      return {
        spirit: Number(balances.spirit),
        essence: Number(balances.essence),
        matter: Number(balances.matter),
        substance: Number(balances.substance),
        lastDailyClaimAt: balances.lastDailyClaimAt?.toISOString() || null,
        lastDailyClaimAgentsAt: balances.lastDailyClaimAgentsAt?.toISOString() || null,
      }
    } catch (err: any) {
      // userId is a CUID but token_balances.user_id is a UUID column — pending migration.
      if (err?.code === 'P2023' || err?.message?.includes('UUID')) {
        return this.ZERO_BALANCES
      }
      throw err
    }
  }

  static async hasClaimedAgentsYieldToday(userId: string): Promise<boolean> {
    const balances = await this.getBalances(userId)
    return isSameUtcDay(balances.lastDailyClaimAgentsAt)
  }

  static async hasClaimedKitchenYieldToday(userId: string): Promise<boolean> {
    const balances = await this.getBalances(userId)
    return isSameUtcDay(balances.lastDailyClaimAt)
  }

  /**
   * Helper to resolve the most authentic available natal chart data for a user,
   * checking user_profiles, user_natal_charts, and profiles.birthInfo in priority order.
   */
  static async resolveUserNatalData(userId: string, userEmail?: string | null) {
    const [profile, natalChart, legacyProfile] = await Promise.all([
      prisma.user_profiles
        ? prisma.user_profiles
            .findUnique({
              where: { userId },
              select: {
                birthDate: true,
                birthTime: true,
                dominantElement: true,
                natalPositions: true,
                natalChart: true,
                monicaConstant: true,
              },
            })
            .catch(() => null)
        : Promise.resolve(null),
      prisma.user_natal_charts
        ? prisma.user_natal_charts
            .findFirst({
              where: { userId, isPrimary: true },
              select: {
                birthDate: true,
                birthTime: true,
                dominantElement: true,
                spiritScore: true,
                essenceScore: true,
                matterScore: true,
                substanceScore: true,
                monicaConstant: true,
                planets: true,
                preferences: true,
              },
            })
            .then(
              res =>
                res ||
                (prisma.user_natal_charts
                  ? prisma.user_natal_charts.findFirst({
                      where: { userId },
                      select: {
                        birthDate: true,
                        birthTime: true,
                        dominantElement: true,
                        spiritScore: true,
                        essenceScore: true,
                        matterScore: true,
                        substanceScore: true,
                        monicaConstant: true,
                        planets: true,
                        preferences: true,
                      },
                    })
                  : null)
            )
            .catch(() => null)
        : Promise.resolve(null),
      prisma.profiles
        ? prisma.profiles
            .findUnique({
              where: { userId },
              select: {
                birthInfo: true,
              },
            })
            .catch(() => null)
        : Promise.resolve(null),
    ])

    let mergedProfile: any = profile ? { ...profile } : null

    if (natalChart) {
      mergedProfile = {
        ...mergedProfile,
        birthDate: mergedProfile?.birthDate ?? natalChart.birthDate,
        birthTime: mergedProfile?.birthTime ?? natalChart.birthTime,
        dominantElement: mergedProfile?.dominantElement || natalChart.dominantElement,
        spiritScore: natalChart.spiritScore,
        essenceScore: natalChart.essenceScore,
        matterScore: natalChart.matterScore,
        substanceScore: natalChart.substanceScore,
        monicaConstant: mergedProfile?.monicaConstant ?? natalChart.monicaConstant,
        planets:
          mergedProfile?.natalChart || mergedProfile?.natalPositions
            ? undefined
            : natalChart.planets,
      }
    }

    // If no chart or scores yet, but profiles.birthInfo is present, generate horoscope
    if (
      !mergedProfile?.spiritScore &&
      !mergedProfile?.natalPositions &&
      !mergedProfile?.natalChart &&
      legacyProfile?.birthInfo
    ) {
      try {
        const b = legacyProfile.birthInfo as any
        if (
          typeof b?.year === 'number' &&
          typeof b?.month === 'number' &&
          typeof b?.day === 'number'
        ) {
          const horoscope = generateAccurateHoroscope({
            year: b.year,
            month: b.month + 1,
            day: b.day,
            hour: b.hour ?? 12,
            minute: b.minute ?? 0,
            latitude: b.latitude ?? 0,
            longitude: b.longitude ?? 0,
          })
          mergedProfile = {
            ...mergedProfile,
            birthDate:
              mergedProfile?.birthDate ??
              new Date(Date.UTC(b.year, b.month, b.day, b.hour ?? 12, b.minute ?? 0)),
            birthTime:
              mergedProfile?.birthTime ??
              `${String(b.hour ?? 12).padStart(2, '0')}:${String(b.minute ?? 0).padStart(2, '0')}`,
            natalChart: horoscope,
          }
        }
      } catch (e) {
        console.warn('[EconomyService] Could not generate horoscope from birthInfo:', e)
      }
    }

    const identifier = userEmail?.toLowerCase() || userId
    return resolveAgentNatalData(identifier, mergedProfile || undefined)
  }

  /**
   * Claim the daily Kitchen-side yield. Mirrors `claimAgentsYield` but bumps
   * `lastDailyClaimAt` and tags transactions as `kitchen_daily_yield`.
   * Modulated by authentic natal chart ratios and celestial transits (ADR-014/ADR-015).
   */
  static async claimKitchenYield(userId: string) {
    // 1. Pre-transaction computation (outside row locks)
    const [user, supply] = await Promise.all([
      prisma.users.findUnique({
        where: { id: userId },
        select: { email: true },
      }),
      getLiveNetworkSupply(prisma),
    ])

    const natalData = await EconomyService.resolveUserNatalData(userId, user?.email)
    const transitSky = getLiveTransitSky()
    const yieldResult = computeDiscriminantDailyYield(natalData, transitSky, supply)

    // Ledger-Boundary Clamp (Phase 2 invariant safety)
    validateLedgerClamp(yieldResult)

    const amountsObj: Record<TokenType, number> = {
      Spirit: yieldResult.spirit,
      Essence: yieldResult.essence,
      Matter: yieldResult.matter,
      Substance: yieldResult.substance,
    }

    try {
      const claimed = await prisma.$transaction(async tx => {
        const balances = await tx.tokenBalance.findUnique({ where: { userId } })
        if (isSameUtcDay(balances?.lastDailyClaimAt?.toISOString())) {
          throw new Error('Already claimed today')
        }

        const dateStr = new Date().toISOString().split('T')[0]
        const distribution: Record<string, number> = {}
        const transactionGroupId = crypto.randomUUID()

        for (const token of TOKEN_TYPES) {
          const amt = amountsObj[token]
          distribution[token] = amt
          distribution[token.toLowerCase()] = amt
          await tx.tokenTransaction.create({
            data: {
              transactionGroupId,
              userId,
              tokenType: token,
              amount: new Prisma.Decimal(amt),
              sourceType: 'kitchen_daily_yield',
              description: 'ESMS Yield from Kitchen (Chart-Ratio Resonance)',
              idempotencyKey: `daily:kitchen:${userId}:${dateStr}:${token}`,
              createdAt: new Date(),
            },
          })
        }

        const updated = await tx.tokenBalance.update({
          where: { userId },
          data: {
            spirit: { increment: amountsObj.Spirit },
            essence: { increment: amountsObj.Essence },
            matter: { increment: amountsObj.Matter },
            substance: { increment: amountsObj.Substance },
            lastDailyClaimAt: new Date(),
            updatedAt: new Date(),
          },
        })

        return {
          distribution,
          balances: {
            spirit: Number(updated.spirit),
            essence: Number(updated.essence),
            matter: Number(updated.matter),
            substance: Number(updated.substance),
            lastDailyClaimAt: updated.lastDailyClaimAt?.toISOString() || null,
            lastDailyClaimAgentsAt: updated.lastDailyClaimAgentsAt?.toISOString() || null,
          },
        }
      })
      recordWtenCreditSignal({ userId, userEmail: user?.email })
      return claimed
    } catch (error: any) {
      if (error.code === 'P2002' || error.message === 'Already claimed today') {
        throw new Error('Already claimed today')
      }
      throw error
    }
  }

  static async claimAgentsYield(userId: string) {
    // 1. Pre-transaction computation (outside row locks)
    const [user, supply] = await Promise.all([
      prisma.users.findUnique({
        where: { id: userId },
        select: { email: true },
      }),
      getLiveNetworkSupply(prisma),
    ])

    const natalData = await EconomyService.resolveUserNatalData(userId, user?.email)
    const transitSky = getLiveTransitSky()
    const yieldResult = computeDiscriminantDailyYield(natalData, transitSky, supply)

    // Ledger-Boundary Clamp (Phase 2 invariant safety)
    validateLedgerClamp(yieldResult)

    const amountsObj: Record<TokenType, number> = {
      Spirit: yieldResult.spirit,
      Essence: yieldResult.essence,
      Matter: yieldResult.matter,
      Substance: yieldResult.substance,
    }

    try {
      const claimed = await prisma.$transaction(async tx => {
        // Re-check hasClaimedAgentsYieldToday within transaction
        const balances = await tx.tokenBalance.findUnique({ where: { userId } })
        if (isSameUtcDay(balances?.lastDailyClaimAgentsAt?.toISOString())) {
          throw new Error('Already claimed today')
        }

        const dateStr = new Date().toISOString().split('T')[0]
        const distribution: Record<string, number> = {}
        const transactionGroupId = crypto.randomUUID()

        for (const token of TOKEN_TYPES) {
          const amt = amountsObj[token]
          distribution[token] = amt
          distribution[token.toLowerCase()] = amt
          await tx.tokenTransaction.create({
            data: {
              transactionGroupId,
              userId,
              tokenType: token,
              amount: new Prisma.Decimal(amt),
              sourceType: 'agents_daily_yield',
              description: 'ESMS Yield from Agents (Chart-Ratio Resonance)',
              idempotencyKey: `daily:agents:${userId}:${dateStr}:${token}`,
              createdAt: new Date(),
            },
          })
        }

        const updated = await tx.tokenBalance.update({
          where: { userId },
          data: {
            spirit: { increment: amountsObj.Spirit },
            essence: { increment: amountsObj.Essence },
            matter: { increment: amountsObj.Matter },
            substance: { increment: amountsObj.Substance },
            lastDailyClaimAgentsAt: new Date(),
            updatedAt: new Date(),
          },
        })

        return {
          distribution,
          balances: {
            spirit: Number(updated.spirit),
            essence: Number(updated.essence),
            matter: Number(updated.matter),
            substance: Number(updated.substance),
            lastDailyClaimAt: updated.lastDailyClaimAt?.toISOString() || null,
            lastDailyClaimAgentsAt: updated.lastDailyClaimAgentsAt?.toISOString() || null,
          },
        }
      })
      recordWtenCreditSignal({ userId, userEmail: user?.email })
      return claimed
    } catch (error: any) {
      if (error.code === 'P2002' || error.message === 'Already claimed today') {
        throw new Error('Already claimed today')
      }
      throw error
    }
  }

  /**
   * DEBIT vs CREDIT ASYMMETRY — DELIBERATE. DO NOT "FIX" THIS INTO AN UPSERT.
   *
   * `creditTokens` (below) upserts: a credit for a user with no `token_balances`
   * row CREATES the row, because a credit is the arrival of tokens and the row
   * is just where they are recorded. Its absence means "no ledger yet", not
   * "no entitlement".
   *
   * Both debits (`debitOperation`, `debitDynamic`) deliberately do NOT upsert.
   * They are a bare `UPDATE ... WHERE user_id = $5 AND <each axis> >= <cost>`:
   * if no row matches — whether because the user has no balance row at all, or
   * because one axis is short — zero rows come back and the debit REFUSES with
   * `{ ok: false, reason: 'insufficient_funds' }`.
   *
   * WHY: a missing row means the user has no funds. Creating one in order to
   * debit it invents a NEGATIVE balance out of nothing and lets someone spend
   * tokens they never held. The sister repo (WhatToEatNext) measured exactly
   * this on a rolled-back transaction: an upsert-shaped debit of 25 against a
   * user with no balance row produced spirit = -25.0000. They were instructed
   * to convert all four of their debit CTEs to upserts and correctly refused on
   * that measurement. Symmetry here is a bug, not tidiness.
   *
   * Do not conflate that with their other finding. The 521.7141 Spirit lost
   * across 67 users came from an ensure-then-mutate CTE on the CREDIT side —
   * a different defect, in the opposite direction, whose fix (an upsert) is
   * precisely what must NOT be applied here. Credits create; debits refuse.
   *
   * The guard is enforced by SQL, not by application code, so it also holds
   * under concurrency: the check and the decrement are one statement.
   *
   * Regression-guarded by test/economy-debit-atomicity.spec.ts, which fails if
   * a debit ever creates a row, drives an axis negative, or moves its ledger
   * writes back outside the transaction.
   */
  static async debitOperation(
    userId: string,
    operationKey: string,
    transaction?: Prisma.TransactionClient
  ) {
    const cost = AGENT_OPERATION_COSTS[operationKey]
    if (!cost) {
      throw new Error(`Invalid operation key: ${operationKey}`)
    }

    const spirit = cost.Spirit || 0
    const essence = cost.Essence || 0
    const matter = cost.Matter || 0
    const substance = cost.Substance || 0

    const transactionGroupId = crypto.randomUUID()
    const entries = Object.entries(cost).filter(([_, amount]) => amount && amount > 0)

    // The balance debit AND its ledger rows commit together or not at all.
    // Before this was a transaction the CTE below committed on its own and the
    // token_transactions inserts ran afterwards as separate autocommit
    // statements: a crash or a failing insert left the balance debited with no
    // ledger entry recording it, silently and with no error surfaced. Money
    // moved with no record is the same outcome as double-spending it.
    const debit = async (tx: Prisma.TransactionClient) => {
      // Single atomic CTE query. See DEBIT vs CREDIT ASYMMETRY above.
      const updatedBalanceRows = await tx.$queryRawUnsafe<any[]>(
        `
      WITH updated AS (
        UPDATE token_balances
        SET spirit = spirit - $1,
            essence = essence - $2,
            matter = matter - $3,
            substance = substance - $4,
            updated_at = NOW()
        WHERE user_id = $5
          AND spirit >= $1
          AND essence >= $2
          AND matter >= $3
          AND substance >= $4
        RETURNING *
      )
      SELECT * FROM updated;
    `,
        spirit,
        essence,
        matter,
        substance,
        userId
      )

      if (!updatedBalanceRows || updatedBalanceRows.length === 0) {
        // Nothing was written, so committing this empty transaction is a no-op.
        return { ok: false, reason: 'insufficient_funds' }
      }

      const updated = updatedBalanceRows[0]

      // Insert transaction rows for non-zero costs
      for (const [token, amount] of entries) {
        await tx.$queryRawUnsafe(
          `
        INSERT INTO token_transactions (
          transaction_group_id, user_id, token_type, amount, source_type, created_at
        ) VALUES (
          $1, $2, $3, $4, $5, NOW()
        )
      `,
          transactionGroupId,
          userId,
          token,
          -amount,
          'agents_operation'
        )
      }

      return {
        ok: true,
        transactionGroupId,
        balances: {
          spirit: Number(updated.spirit),
          essence: Number(updated.essence),
          matter: Number(updated.matter),
          substance: Number(updated.substance),
          lastDailyClaimAt: updated.last_daily_claim_at?.toISOString() || null,
          lastDailyClaimAgentsAt: updated.last_daily_claim_agents_at?.toISOString() || null,
        },
      }
    }
    return transaction ? debit(transaction) : prisma.$transaction(debit)
  }

  /**
   * Second debit site. The same DEBIT vs CREDIT ASYMMETRY documented on
   * `debitOperation` applies verbatim: NO upsert, NO `ON CONFLICT`, no
   * ensure-then-mutate. A missing `token_balances` row means no funds, so this
   * refuses with `{ ok: false, reason: 'insufficient_funds' }` rather than
   * creating a row and driving it negative. Only the cost source differs —
   * `debitOperation` looks a fixed price up in `AGENT_OPERATION_COSTS`, this
   * takes a caller-computed one.
   */
  static async debitDynamic(
    userId: string,
    cost: Partial<Record<TokenType, number>>,
    options: DynamicDebitOptions = {}
  ) {
    const spirit = cost.Spirit || 0
    const essence = cost.Essence || 0
    const matter = cost.Matter || 0
    const substance = cost.Substance || 0

    for (const amount of [spirit, essence, matter, substance]) {
      if (!Number.isFinite(amount) || amount < 0) {
        throw new Error('Dynamic debit costs must be finite, non-negative numbers')
      }
    }

    const transactionGroupId = crypto.randomUUID()
    const entries = Object.entries(cost).filter(([_, amount]) => amount && amount > 0)
    const idempotencyKey = options.idempotencyKey?.trim() || undefined
    if (idempotencyKey && idempotencyKey.length > 220) {
      throw new Error('Dynamic debit idempotency key is too long')
    }

    const firstLedgerKey =
      idempotencyKey && entries[0] ? `${idempotencyKey}:${entries[0][0]}` : undefined
    const alreadyApplied = async () => {
      if (!firstLedgerKey) return null
      const existing = await prisma.tokenTransaction.findUnique({
        where: { idempotencyKey: firstLedgerKey },
      })
      if (!existing) return null
      return {
        ok: true as const,
        reason: 'already_applied' as const,
        transactionGroupId: existing.transactionGroupId,
        balances: await this.getBalances(userId),
      }
    }

    const existing = await alreadyApplied()
    if (existing) return existing

    // Same atomicity contract as debitOperation: balance movement and ledger
    // rows share one transaction so they can never diverge.
    try {
      return await prisma.$transaction(async tx => {
        // Single atomic CTE query. See DEBIT vs CREDIT ASYMMETRY above.
        const updatedBalanceRows = await tx.$queryRawUnsafe<any[]>(
          `
      WITH updated AS (
        UPDATE token_balances
        SET spirit = spirit - $1,
            essence = essence - $2,
            matter = matter - $3,
            substance = substance - $4,
            updated_at = NOW()
        WHERE user_id = $5
          AND spirit >= $1
          AND essence >= $2
          AND matter >= $3
          AND substance >= $4
        RETURNING *
      )
      SELECT * FROM updated;
    `,
          spirit,
          essence,
          matter,
          substance,
          userId
        )

        if (!updatedBalanceRows || updatedBalanceRows.length === 0) {
          // Nothing was written, so committing this empty transaction is a no-op.
          return { ok: false as const, reason: 'insufficient_funds' as const }
        }

        const updated = updatedBalanceRows[0]

        // Insert transaction rows for non-zero costs. The per-axis suffix keeps
        // each ledger key unique while binding all four rows to one request.
        for (const [token, amount] of entries) {
          await tx.$queryRawUnsafe(
            `
        INSERT INTO token_transactions (
          transaction_group_id, user_id, token_type, amount, source_type, idempotency_key, created_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, NOW()
        )
      `,
            transactionGroupId,
            userId,
            token,
            -amount,
            'agents_operation',
            idempotencyKey ? `${idempotencyKey}:${token}` : null
          )
        }

        return {
          ok: true as const,
          transactionGroupId,
          balances: {
            spirit: Number(updated.spirit),
            essence: Number(updated.essence),
            matter: Number(updated.matter),
            substance: Number(updated.substance),
            lastDailyClaimAt: updated.last_daily_claim_at?.toISOString() || null,
            lastDailyClaimAgentsAt: updated.last_daily_claim_agents_at?.toISOString() || null,
          },
        }
      })
    } catch (error: any) {
      // Concurrent requests can both miss the read above. PostgreSQL's unique
      // idempotency index lets only one commit; the loser rolls back its debit.
      const uniqueConflict =
        error?.code === 'P2002' ||
        (error?.code === 'P2010' && String(error?.meta?.code) === '23505')
      if (idempotencyKey && uniqueConflict) {
        const raced = await alreadyApplied()
        if (raced) return raced
      }
      throw error
    }
  }

  /**
   * The CREDIT half of the DEBIT vs CREDIT ASYMMETRY documented on
   * `debitOperation`. This one DOES upsert, on purpose: tokens are arriving, so
   * a user with no `token_balances` row gets one created holding exactly the
   * credited amount. That is safe in a way the mirror-image debit is not — an
   * upsert can only ever raise a balance from 0, never below it.
   *
   * Note the shape, and copy it rather than the older raw-SQL style: the
   * balance write and every `token_transactions` row are `tx.*` calls inside
   * one `prisma.$transaction`, so the ledger cannot diverge from the balance.
   */
  static async creditTokens(
    userId: string,
    amounts: { spirit: number; essence: number; matter: number; substance: number },
    source: string,
    description: string,
    idempotencyKey?: string
  ) {
    try {
      let creditedEmail: string | null = null
      const result = await prisma.$transaction(async tx => {
        // Upsert balance
        const balances = await tx.tokenBalance.upsert({
          where: { userId },
          create: {
            userId,
            spirit: amounts.spirit,
            essence: amounts.essence,
            matter: amounts.matter,
            substance: amounts.substance,
            updatedAt: new Date(),
          },
          update: {
            spirit: { increment: amounts.spirit },
            essence: { increment: amounts.essence },
            matter: { increment: amounts.matter },
            substance: { increment: amounts.substance },
            updatedAt: new Date(),
          },
        })

        const transactionGroupId = crypto.randomUUID()
        const dateStr = new Date().toISOString().split('T')[0]

        // Create transaction logs
        const tokens = [
          { type: 'Spirit', amount: amounts.spirit },
          { type: 'Essence', amount: amounts.essence },
          { type: 'Matter', amount: amounts.matter },
          { type: 'Substance', amount: amounts.substance },
        ]

        for (const token of tokens) {
          if (token.amount <= 0) continue
          await tx.tokenTransaction.create({
            data: {
              transactionGroupId,
              userId,
              tokenType: token.type,
              amount: new Prisma.Decimal(token.amount),
              sourceType: source,
              description,
              idempotencyKey: idempotencyKey
                ? `${idempotencyKey}:${token.type}`
                : `credit:${source}:${userId}:${dateStr}:${crypto.randomUUID()}:${token.type}`,
              createdAt: new Date(),
            },
          })
        }

        // Fetch user email to sync credit to alchm.kitchen
        const user = await tx.users.findUnique({
          where: { id: userId },
          select: { email: true },
        })
        creditedEmail = user?.email ?? null

        if (user?.email) {
          // Fire-and-forget sync to alchm.kitchen
          const amountStrings = {
            spirit: String(amounts.spirit),
            essence: String(amounts.essence),
            matter: String(amounts.matter),
            substance: String(amounts.substance),
          }

          import('@/lib/alchm-credit-sync').then(({ syncCreditToAlchm }) => {
            syncCreditToAlchm({
              userEmail: user.email,
              amounts: amountStrings,
              source,
              idempotencyKey: idempotencyKey || transactionGroupId,
            }).catch(syncErr => {
              console.error(
                '[EconomyService] failed to sync token credit to alchm.kitchen:',
                syncErr
              )
            })
          })
        }

        return {
          balances: {
            spirit: Number(balances.spirit),
            essence: Number(balances.essence),
            matter: Number(balances.matter),
            substance: Number(balances.substance),
            lastDailyClaimAt: balances.lastDailyClaimAt?.toISOString() || null,
            lastDailyClaimAgentsAt: balances.lastDailyClaimAgentsAt?.toISOString() || null,
          },
        }
      })
      recordWtenCreditSignal({ userId, userEmail: creditedEmail })
      return result
    } catch (error: any) {
      console.error('[EconomyService] failed to credit tokens:', error)
      throw error
    }
  }

  static async claimPlanetaryYield(historicalAgentId: string, planetaryAgentId: string) {
    // 1. Verify historical agent
    const agent = await prisma.historical_agents.findUnique({
      where: { agentId: historicalAgentId },
    })
    if (!agent) {
      throw new Error(`Historical agent with ID ${historicalAgentId} not found`)
    }

    const chart = agent.natalChart as any
    const hasBirthchart =
      chart &&
      typeof chart === 'object' &&
      chart.planets &&
      typeof chart.planets === 'object' &&
      Object.keys(chart.planets).length > 0

    if (!hasBirthchart) {
      throw new Error('Historical agent must have a birthchart to claim yield')
    }

    // 2. Classify planetary agent
    const { classifyAgent } = await import('@/lib/agents/agent-type-model')
    const c = classifyAgent(planetaryAgentId)
    if (!c.isSprite) {
      throw new Error(`Agent with ID ${planetaryAgentId} is not a planetary yield source`)
    }

    // 3. Upsert both users and balances
    const historicalEmail = `${historicalAgentId}@agentic.alchm.kitchen`
    const planetaryEmail = `${planetaryAgentId}@agentic.alchm.kitchen`

    const histUser = await prisma.users.upsert({
      where: { email: historicalEmail },
      create: {
        email: historicalEmail,
        name: agent.name,
        provider: 'agentic',
        role: 'agent',
        isAgentic: true,
      },
      update: {},
    })

    const planUser = await prisma.users.upsert({
      where: { email: planetaryEmail },
      create: {
        email: planetaryEmail,
        name: planetaryAgentId,
        provider: 'agentic',
        role: 'agent',
        isAgentic: true,
      },
      update: {},
    })

    // Upsert token balances if missing
    await prisma.tokenBalance.upsert({
      where: { userId: histUser.id },
      create: {
        userId: histUser.id,
        spirit: 0,
        essence: 0,
        matter: 0,
        substance: 0,
        updatedAt: new Date(),
      },
      update: {},
    })

    const { spriteReservoirFor } = await import('@/lib/agents/sprite-reservoirs')
    const reservoir = spriteReservoirFor(planetaryAgentId, 0.5) || {
      spirit: 100,
      essence: 100,
      matter: 100,
      substance: 100,
    }

    const currentPlanetaryBalance = await prisma.tokenBalance.upsert({
      where: { userId: planUser.id },
      create: {
        userId: planUser.id,
        spirit: reservoir.spirit,
        essence: reservoir.essence,
        matter: reservoir.matter,
        substance: reservoir.substance,
        updatedAt: new Date(),
      },
      update: {},
    })

    // 4. Calculate claim amount (10% of current planetary balance, minimum 5.0 total)
    const BESTOW_FRACTION = 0.1
    const bestow = {
      spirit: Number(currentPlanetaryBalance.spirit) * BESTOW_FRACTION,
      essence: Number(currentPlanetaryBalance.essence) * BESTOW_FRACTION,
      matter: Number(currentPlanetaryBalance.matter) * BESTOW_FRACTION,
      substance: Number(currentPlanetaryBalance.substance) * BESTOW_FRACTION,
    }
    let totalClaim = bestow.spirit + bestow.essence + bestow.matter + bestow.substance
    if (totalClaim < 5.0) {
      // If balance is too low, use default minimum tokens
      bestow.spirit = 2.5
      bestow.essence = 2.5
      bestow.matter = 2.5
      bestow.substance = 2.5
      totalClaim = 10.0
    }

    const transactionGroupId = crypto.randomUUID()
    // Keyed on the agent pair + UTC day (not Date.now()), so re-firing the
    // claim within a day is a no-op instead of a fresh balance transfer.
    const utcDay = new Date().toISOString().split('T')[0]
    const idempotencyKey = `claim:yield:${historicalAgentId}:${planetaryAgentId}:${utcDay}`

    // 5. Database transaction
    let updated
    try {
      updated = await runYieldTransfer()
    } catch (error: any) {
      if (error?.code === 'P2002') {
        // Same pair already claimed today — the whole transfer rolled back.
        return { success: false as const, alreadyClaimed: true as const, amount: 0 }
      }
      throw error
    }

    async function runYieldTransfer() {
      return prisma.$transaction(async tx => {
        // Decrement planetary agent's balance
        await tx.tokenBalance.update({
          where: { userId: planUser.id },
          data: {
            spirit: { decrement: bestow.spirit },
            essence: { decrement: bestow.essence },
            matter: { decrement: bestow.matter },
            substance: { decrement: bestow.substance },
            updatedAt: new Date(),
          },
        })

        // Increment historical agent's balance
        const updatedBalance = await tx.tokenBalance.update({
          where: { userId: histUser.id },
          data: {
            spirit: { increment: bestow.spirit },
            essence: { increment: bestow.essence },
            matter: { increment: bestow.matter },
            substance: { increment: bestow.substance },
            updatedAt: new Date(),
          },
        })

        // Log transactions
        const tokens = [
          { type: 'Spirit', amount: bestow.spirit },
          { type: 'Essence', amount: bestow.essence },
          { type: 'Matter', amount: bestow.matter },
          { type: 'Substance', amount: bestow.substance },
        ]

        for (const token of tokens) {
          if (token.amount <= 0) continue
          // Outflow from planetary agent
          await tx.tokenTransaction.create({
            data: {
              transactionGroupId,
              userId: planUser.id,
              tokenType: token.type,
              amount: new Prisma.Decimal(-token.amount),
              sourceType: 'yield_claim',
              description: `Yield claimed by ${historicalAgentId}`,
              idempotencyKey: `${idempotencyKey}:out:${token.type}`,
              createdAt: new Date(),
            },
          })
          // Inflow to historical agent
          await tx.tokenTransaction.create({
            data: {
              transactionGroupId,
              userId: histUser.id,
              tokenType: token.type,
              amount: new Prisma.Decimal(token.amount),
              sourceType: 'yield_claim',
              description: `Yield claimed from ${planetaryAgentId}`,
              idempotencyKey: `${idempotencyKey}:in:${token.type}`,
              createdAt: new Date(),
            },
          })
        }

        // Create agent feed event
        await tx.agent_action_events.create({
          data: {
            agentId: historicalAgentId,
            agentEmail: historicalEmail,
            eventType: 'yield_claim',
            triggerType: 'yield_claim',
            triggerSummary: `${historicalAgentId} claimed yield from ${planetaryAgentId}`,
            score: 0.9,
            idempotencyKey,
            status: 'posted',
            evaluatedAt: new Date(),
            postedAt: new Date(),
            metadataPayload: {
              historicalAgentId,
              planetaryAgentId,
              amount: totalClaim,
              bestowed: bestow,
            },
          },
        })

        return updatedBalance
      })
    }

    // 6. Sync credit to alchm.kitchen if active
    recordWtenCreditSignal({ userId: histUser.id, userEmail: historicalEmail })
    try {
      const { syncCreditToAlchm } = await import('@/lib/alchm-credit-sync')
      const syncRes = await syncCreditToAlchm({
        userEmail: historicalEmail,
        amounts: {
          spirit: bestow.spirit.toFixed(4),
          essence: bestow.essence.toFixed(4),
          matter: bestow.matter.toFixed(4),
          substance: bestow.substance.toFixed(4),
        },
        source: 'yield_claim',
        idempotencyKey,
        metadata: {
          historicalAgentId,
          planetaryAgentId,
          amount: totalClaim,
        },
      })
      if (syncRes?.ok && syncRes.balances) {
        recordWtenCreditSignal({
          userId: histUser.id,
          userEmail: historicalEmail,
          balances: syncRes.balances,
        })
      }
    } catch (syncErr) {
      console.error('[EconomyService] failed to sync yield claim credit to alchm.kitchen:', syncErr)
    }

    return {
      success: true,
      amount: totalClaim,
      balances: {
        spirit: Number(updated.spirit),
        essence: Number(updated.essence),
        matter: Number(updated.matter),
        substance: Number(updated.substance),
      },
    }
  }
}
