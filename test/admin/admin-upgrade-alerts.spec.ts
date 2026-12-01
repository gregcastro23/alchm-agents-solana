import { beforeEach, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { adminHref } from '@/lib/admin/nav'

const hoisted = vi.hoisted(() => ({
  loadLevelingMock: vi.fn(),
  loadRecipeActivityMock: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/admin-auth', () => ({
  requireAdmin: async () => ({ ok: true, user: { id: 'ops' } }),
  adminErrorResponse: vi.fn(),
}))
vi.mock('@/lib/db', () => ({
  prisma: {
    $queryRaw: async () => [{ value: 1 }],
    mcp_invocations: { count: async () => 0 },
    agentConversation: { aggregate: async () => ({ _max: { createdAt: null } }) },
  },
}))
vi.mock('@/lib/admin/economy', () => ({ loadEconomyReport: async () => ({ alerts: [] }) }))
vi.mock('@/lib/admin/planetary', () => ({ loadPlanetaryReport: async () => ({ alerts: [] }) }))
vi.mock('@/lib/admin/codebase-health', () => ({
  loadCodebaseHealthReport: async () => ({ alerts: [] }),
}))
vi.mock('@/lib/admin/onboarding', () => ({ loadOnboardingReport: async () => ({ alerts: [] }) }))
vi.mock('@/lib/admin/jobs', () => ({ loadJobsReport: async () => ({ alerts: [] }) }))
vi.mock('@/lib/admin/wten-link', () => ({ loadWtenLinkReport: async () => ({ alerts: [] }) }))
vi.mock('@/lib/admin/recipe-latency', () => ({ loadRecipeLatency: async () => ({ alerts: [] }) }))
vi.mock('@/lib/admin/recipe-activity', () => ({
  loadRecipeActivity: hoisted.loadRecipeActivityMock,
}))
vi.mock('@/lib/admin/solana-chain', () => ({ loadSolanaChainReport: async () => ({ alerts: [] }) }))
vi.mock('@/lib/admin/agents', () => ({ loadAgentsReport: async () => ({ alerts: [] }) }))
vi.mock('@/lib/admin/leveling', () => ({ loadLevelingReport: hoisted.loadLevelingMock }))
vi.mock('@/lib/admin/chats', () => ({ loadChatsReport: async () => ({ alerts: [] }) }))
vi.mock('@/lib/admin/build-health', () => ({ loadBuildHealthReport: async () => ({ alerts: [] }) }))
vi.mock('@/lib/admin/dashboard', () => ({ loadDashboard: async () => ({ alerts: [] }) }))

import { __clearAdminCache } from '@/lib/admin/memory-cache'

beforeEach(() => {
  vi.clearAllMocks()
  __clearAdminCache()
  hoisted.loadLevelingMock.mockResolvedValue({
    alerts: [
      {
        id: 'fixture:/api/admin/leveling-summary',
        severity: 'warning',
        source: 'agents',
        title: '/api/admin/leveling-summary',
        detail: 'Source unavailable',
        href: '/admin/leveling',
      },
    ],
  })
  hoisted.loadRecipeActivityMock.mockResolvedValue({
    alerts: [
      {
        id: 'fixture:/api/admin/recipe-activity',
        severity: 'warning',
        source: 'agents',
        title: '/api/admin/recipe-activity',
        detail: 'Source unavailable',
        href: '/admin/recipes',
      },
    ],
  })
})

it('collects progression and recipe publishing alerts in the overview digest', async () => {
  const { GET } = await import('@/app/api/admin/alerts/route')
  const response = await GET(new NextRequest('http://localhost/api/admin/alerts?fresh=1'))
  const report = await response.json()

  for (const path of ['/api/admin/leveling-summary', '/api/admin/recipe-activity']) {
    expect(report.alerts).toContainEqual(expect.objectContaining({ id: `fixture:${path}` }))
  }
  expect(report.subsystems).toContainEqual(
    expect.objectContaining({ id: 'leveling', ok: true, alertCount: 1 })
  )
  expect(report.subsystems).toContainEqual(
    expect.objectContaining({ id: 'recipe-activity', ok: true, alertCount: 1 })
  )
  expect(adminHref('tab:recipe-activity')).toBe('/admin/recipes')
})
