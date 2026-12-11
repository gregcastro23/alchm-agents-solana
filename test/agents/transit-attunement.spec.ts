// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  usersFindMany: vi.fn(),
  usersFindFirst: vi.fn(),
  eventsFindUnique: vi.fn(),
  eventsCreate: vi.fn(),
  txFindUnique: vi.fn(),
  txCreate: vi.fn(),
  balFindUnique: vi.fn(),
  balUpsert: vi.fn(),
  balUpdate: vi.fn(),
  histFindUnique: vi.fn(),
  executeRawUnsafe: vi.fn(),
  transaction: vi.fn(),
  syncCredit: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  prisma: {
    users: {
      findMany: mocks.usersFindMany,
      findFirst: mocks.usersFindFirst,
    },
    agent_action_events: {
      findUnique: mocks.eventsFindUnique,
      create: mocks.eventsCreate,
    },
    tokenTransaction: {
      findUnique: mocks.txFindUnique,
      create: mocks.txCreate,
    },
    tokenBalance: {
      findUnique: mocks.balFindUnique,
      upsert: mocks.balUpsert,
      update: mocks.balUpdate,
    },
    historical_agents: {
      findUnique: mocks.histFindUnique,
    },
    $executeRawUnsafe: mocks.executeRawUnsafe,
    $transaction: mocks.transaction,
  },
}))

vi.mock('@/lib/alchm-credit-sync', () => ({
  syncCreditToAlchm: mocks.syncCredit,
}))

vi.mock('@/lib/calculate-transits', () => ({
  getCurrentPlanetaryPositions: () => ({
    Sun: { sign: 'Leo', degree: 0 },
  }),
}))

import { runTransitAttunements } from '@/lib/agents/transit-attunement'
import {
  __resetWtenCreditSignalsForTests,
  getLatestWtenCreditSignal,
} from '@/lib/economy/wten-agent-balance-gate'

describe('runTransitAttunements two-ledger invariant', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    __resetWtenCreditSignalsForTests()

    mocks.eventsFindUnique.mockResolvedValue(null)
    mocks.txFindUnique.mockResolvedValue(null)
    mocks.usersFindFirst.mockResolvedValue({ id: 'deg-sun-leo-0' })
    mocks.balFindUnique.mockResolvedValue({
      spirit: 100,
      essence: 20,
      matter: 10,
      substance: 10,
    })
    mocks.histFindUnique.mockResolvedValue({ sun: 1 })
    mocks.eventsCreate.mockImplementation(arg => ({ op: 'eventsCreate', arg }))
    mocks.txCreate.mockImplementation(arg => ({ op: 'txCreate', arg }))
    mocks.balUpsert.mockImplementation(arg => ({ op: 'balUpsert', arg }))
    mocks.balUpdate.mockImplementation(arg => ({ op: 'balUpdate', arg }))
    mocks.executeRawUnsafe.mockImplementation((...args) => ({ op: 'raw', args }))
    mocks.transaction.mockResolvedValue([])
    mocks.syncCredit.mockResolvedValue({ ok: true })
  })

  it('keeps agentic transit attunements Neon-only and NEVER emits WTEN credit signals or sync-credit calls', async () => {
    mocks.usersFindMany.mockResolvedValue([
      {
        id: 'darwin-1',
        email: 'charles-darwin@agentic.alchm.kitchen',
        isAgentic: true,
        user_profiles: {
          natalPositions: [{ planet: 'Sun', sign: 'Leo', degree: 0 }],
        },
      },
    ])

    const summary = await runTransitAttunements()

    expect(summary).toEqual({
      walletsChecked: 1,
      attunements: 1,
      skippedCappedOrEmpty: 0,
      errors: 0,
    })
    expect(mocks.transaction).toHaveBeenCalledOnce()
    expect(mocks.balUpsert).toHaveBeenCalledOnce()
    expect(mocks.balUpdate).toHaveBeenCalledOnce()
    expect(mocks.eventsCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          agentId: 'charles-darwin',
          eventType: 'attunement',
        }),
      })
    )
    expect(mocks.syncCredit).not.toHaveBeenCalled()
    expect(
      getLatestWtenCreditSignal({
        userId: 'darwin-1',
        userEmail: 'charles-darwin@agentic.alchm.kitchen',
      })
    ).toBeNull()
  })

  it('still syncs human transit attunements to WTEN via syncCreditToAlchm', async () => {
    mocks.usersFindMany.mockResolvedValue([
      {
        id: 'human-1',
        email: 'cook@example.com',
        isAgentic: false,
        user_profiles: {
          natalPositions: [{ planet: 'Sun', sign: 'Leo', degree: 0 }],
        },
      },
    ])

    const summary = await runTransitAttunements()

    expect(summary).toEqual({
      walletsChecked: 1,
      attunements: 1,
      skippedCappedOrEmpty: 0,
      errors: 0,
    })
    expect(mocks.syncCredit).toHaveBeenCalledOnce()
    expect(mocks.syncCredit).toHaveBeenCalledWith(
      expect.objectContaining({
        userEmail: 'cook@example.com',
        source: 'transit_attunement',
      })
    )
    expect(mocks.transaction).toHaveBeenCalledOnce()
    expect(mocks.txCreate).toHaveBeenCalledOnce()
  })
})
