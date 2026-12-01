import 'server-only'

import { prisma } from '@/lib/db'
import { alertIf, sortAlerts, unreadableAlert, type AdminAlert } from '@/lib/admin/alerts'
import { percent, toIso } from '@/lib/admin/serialize'

const WINDOWS = [
  { id: '24h', label: 'Last 24 hours', hours: 24 },
  { id: '7d', label: 'Last 7 days', hours: 24 * 7 },
  { id: '30d', label: 'Last 30 days', hours: 24 * 30 },
  { id: 'all', label: 'All time', hours: null },
] as const

type WindowId = (typeof WINDOWS)[number]['id']

type OnboardingSqlRow = Record<string, number | bigint | null | undefined>

export async function loadOnboardingReport() {
  const alerts: AdminAlert[] = []
  const now = new Date()
  const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000)
  const since7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
  const since30d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)

  let funnels: Array<{
    window: string
    label: string
    steps: Array<{ id: string; label: string; count: number; pctOfSignups: number }>
  }> = []
  let funnelError: string | null = null

  let recent: Array<{
    id: string
    email: string
    name: string | null
    provider: string | null
    verified: boolean
    createdAt: string | null
    lastLogin: string | null
    hasProfile: boolean
    hasChart: boolean
    hasBalance: boolean
    hasWallet: boolean
    hasChatted: boolean
    completedSteps: number
  }> = []
  let recentError: string | null = null

  let monica: {
    withSettings: number
    withProgress: number
    avgLevel: number | null
    avgInteractions: number | null
    activeStreaks: number
  } | null = null

  await Promise.all([
    // 1. Funnel cohorts via single SQL aggregation (avoids unbounded cohort IN lists)
    (async () => {
      try {
        const rows = await prisma.$queryRaw<OnboardingSqlRow[]>`
          SELECT
            COUNT(*) FILTER (WHERE u."createdAt" >= ${since24h})::int AS signups_24h,
            COUNT(*) FILTER (WHERE u."createdAt" >= ${since24h} AND p."userId" IS NOT NULL)::int AS profile_24h,
            COUNT(*) FILTER (WHERE u."createdAt" >= ${since24h} AND c."userId" IS NOT NULL)::int AS chart_24h,
            COUNT(*) FILTER (WHERE u."createdAt" >= ${since24h} AND tb.user_id IS NOT NULL)::int AS tokens_24h,
            COUNT(*) FILTER (WHERE u."createdAt" >= ${since24h} AND ci."userId" IS NOT NULL)::int AS chat_24h,
            COUNT(*) FILTER (WHERE u."createdAt" >= ${since24h} AND u.wallet_address IS NOT NULL)::int AS wallet_24h,

            COUNT(*) FILTER (WHERE u."createdAt" >= ${since7d})::int AS signups_7d,
            COUNT(*) FILTER (WHERE u."createdAt" >= ${since7d} AND p."userId" IS NOT NULL)::int AS profile_7d,
            COUNT(*) FILTER (WHERE u."createdAt" >= ${since7d} AND c."userId" IS NOT NULL)::int AS chart_7d,
            COUNT(*) FILTER (WHERE u."createdAt" >= ${since7d} AND tb.user_id IS NOT NULL)::int AS tokens_7d,
            COUNT(*) FILTER (WHERE u."createdAt" >= ${since7d} AND ci."userId" IS NOT NULL)::int AS chat_7d,
            COUNT(*) FILTER (WHERE u."createdAt" >= ${since7d} AND u.wallet_address IS NOT NULL)::int AS wallet_7d,

            COUNT(*) FILTER (WHERE u."createdAt" >= ${since30d})::int AS signups_30d,
            COUNT(*) FILTER (WHERE u."createdAt" >= ${since30d} AND p."userId" IS NOT NULL)::int AS profile_30d,
            COUNT(*) FILTER (WHERE u."createdAt" >= ${since30d} AND c."userId" IS NOT NULL)::int AS chart_30d,
            COUNT(*) FILTER (WHERE u."createdAt" >= ${since30d} AND tb.user_id IS NOT NULL)::int AS tokens_30d,
            COUNT(*) FILTER (WHERE u."createdAt" >= ${since30d} AND ci."userId" IS NOT NULL)::int AS chat_30d,
            COUNT(*) FILTER (WHERE u."createdAt" >= ${since30d} AND u.wallet_address IS NOT NULL)::int AS wallet_30d,

            COUNT(*)::int AS signups_all,
            COUNT(*) FILTER (WHERE p."userId" IS NOT NULL)::int AS profile_all,
            COUNT(*) FILTER (WHERE c."userId" IS NOT NULL)::int AS chart_all,
            COUNT(*) FILTER (WHERE tb.user_id IS NOT NULL)::int AS tokens_all,
            COUNT(*) FILTER (WHERE ci."userId" IS NOT NULL)::int AS chat_all,
            COUNT(*) FILTER (WHERE u.wallet_address IS NOT NULL)::int AS wallet_all
          FROM users u
          LEFT JOIN user_profiles p ON p."userId" = u.id
          LEFT JOIN (SELECT DISTINCT "userId" FROM user_natal_charts) c ON c."userId" = u.id
          LEFT JOIN token_balances tb ON tb.user_id = u.id
          LEFT JOIN (
            SELECT DISTINCT "userId"
            FROM consciousness_interactions
            WHERE "userId" IS NOT NULL
          ) ci ON ci."userId" = u.id
        `
        const row = rows[0] ?? {}
        const num = (key: string) => Number(row[key] ?? 0)

        funnels = WINDOWS.map(window => {
          const suffix: WindowId = window.id
          const signups = num(`signups_${suffix}`)
          const steps = [
            { id: 'signup', label: 'Signed up', count: signups },
            { id: 'profile', label: 'Birth profile saved', count: num(`profile_${suffix}`) },
            { id: 'chart', label: 'Natal chart stored', count: num(`chart_${suffix}`) },
            { id: 'tokens', label: 'ESMS balance funded', count: num(`tokens_${suffix}`) },
            { id: 'chat', label: 'First consultation', count: num(`chat_${suffix}`) },
            { id: 'wallet', label: 'Wallet linked', count: num(`wallet_${suffix}`) },
          ]
          return {
            window: window.id,
            label: window.label,
            steps: steps.map(step => ({
              ...step,
              pctOfSignups: signups === 0 ? 0 : percent(step.count, signups),
            })),
          }
        })
      } catch (error) {
        alerts.push(unreadableAlert('onboarding', 'Funnel', error))
        funnelError = error instanceof Error ? error.message : String(error)
      }
    })(),

    // 2. Recent signups, with their actual completion state
    (async () => {
      try {
        const users = await prisma.users.findMany({
          take: 40,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            email: true,
            name: true,
            provider: true,
            verified: true,
            createdAt: true,
            lastLogin: true,
            walletAddress: true,
          },
        })
        const ids = users.map(u => u.id)
        if (ids.length === 0) {
          recent = []
          return
        }

        const [profileRows, chartRows, balanceRows, interactionRows] = await Promise.all([
          prisma.user_profiles.findMany({
            where: { userId: { in: ids } },
            select: { userId: true },
          }),
          prisma.user_natal_charts.findMany({
            where: { userId: { in: ids } },
            select: { userId: true },
            distinct: ['userId'],
          }),
          prisma.tokenBalance.findMany({
            where: { userId: { in: ids } },
            select: { userId: true },
          }),
          prisma.consciousness_interactions.findMany({
            where: { userId: { in: ids } },
            select: { userId: true },
            distinct: ['userId'],
          }),
        ])

        const withProfile = new Set(profileRows.map(r => r.userId))
        const withChart = new Set(chartRows.map(r => r.userId))
        const withBalance = new Set(balanceRows.map(r => r.userId))
        const withChat = new Set(interactionRows.map(r => r.userId))

        recent = users.map(user => {
          const hasProfile = withProfile.has(user.id)
          const hasChart = withChart.has(user.id)
          const hasBalance = withBalance.has(user.id)
          const hasWallet = Boolean(user.walletAddress)
          const hasChatted = withChat.has(user.id)
          return {
            id: user.id,
            email: user.email,
            name: user.name,
            provider: user.provider,
            verified: user.verified,
            createdAt: toIso(user.createdAt),
            lastLogin: toIso(user.lastLogin),
            hasProfile,
            hasChart,
            hasBalance,
            hasWallet,
            hasChatted,
            completedSteps: [hasProfile, hasChart, hasBalance, hasChatted, hasWallet].filter(
              Boolean
            ).length,
          }
        })
      } catch (error) {
        alerts.push(unreadableAlert('onboarding', 'Recent signups', error))
        recentError = error instanceof Error ? error.message : String(error)
      }
    })(),

    // 3. Monica guide progress
    (async () => {
      try {
        const [withSettings, withProgress, aggregates, activeStreaks] = await Promise.all([
          prisma.monica_user_settings.count(),
          prisma.monica_user_progress.count(),
          prisma.monica_user_progress.aggregate({
            _avg: { level: true, totalInteractions: true },
          }),
          prisma.monica_user_progress.count({ where: { currentStreak: { gte: 2 } } }),
        ])

        monica = {
          withSettings,
          withProgress,
          avgLevel: aggregates._avg.level ? Math.round(aggregates._avg.level * 10) / 10 : null,
          avgInteractions: aggregates._avg.totalInteractions
            ? Math.round(aggregates._avg.totalInteractions * 10) / 10
            : null,
          activeStreaks,
        }
      } catch (error) {
        alerts.push(unreadableAlert('onboarding', 'Monica progress', error))
      }
    })(),
  ])

  const weekly = funnels.find(f => f.window === '7d')
  if (weekly) {
    const signups = weekly.steps[0].count
    const profiled = weekly.steps[1].count
    const funded = weekly.steps[3].count
    const chatted = weekly.steps[4].count

    alertIf(alerts, signups > 0 && percent(profiled, signups) < 50, {
      id: 'onboarding:profile-dropoff',
      severity: 'warning',
      source: 'onboarding',
      title: 'Most new users never save a birth profile',
      detail: `${profiled} of ${signups} signups in the last 7 days completed the birth profile step (${percent(profiled, signups)}%). Without it there is no natal chart, so personalisation, transits and Sacred 7 derivation all stay inert for them.`,
      href: 'tab:onboarding',
      remediation: 'Check the onboarding wizard and the geocoding step for errors.',
    })

    alertIf(alerts, signups > 0 && funded === 0, {
      id: 'onboarding:no-funding',
      severity: 'critical',
      source: 'onboarding',
      title: 'No new user received an ESMS balance',
      detail: `${signups} signups in the last 7 days and zero token_balances rows among them. A user with no balance cannot hold a single consultation.`,
      href: 'tab:onboarding',
      remediation:
        'Verify the signup path provisions a token balance and the daily claim reaches new accounts.',
    })

    alertIf(alerts, signups > 0 && chatted === 0, {
      id: 'onboarding:no-activation',
      severity: 'warning',
      source: 'onboarding',
      title: 'No new user reached a first consultation',
      detail: `${signups} signups in the last 7 days, none of whom have an interaction recorded.`,
      href: 'tab:onboarding',
    })
  }

  const stalled = recent.filter(user => user.completedSteps === 0)
  alertIf(alerts, recent.length > 0 && stalled.length / recent.length > 0.5, {
    id: 'onboarding:stalled-signups',
    severity: 'warning',
    source: 'onboarding',
    title: `${stalled.length} of the ${recent.length} most recent signups completed no step at all`,
    detail:
      'These accounts exist but have no profile, no chart, no balance, no wallet and no interaction — they registered and stopped.',
    href: 'tab:onboarding',
  })

  return {
    success: true as const,
    generatedAt: now.toISOString(),
    funnels,
    funnelError,
    recent,
    recentError,
    monica,
    alerts: sortAlerts(alerts),
  }
}
