import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  updateConfig: vi.fn(),
  resetMetrics: vi.fn(),
  resetOptimizer: vi.fn(),
  preload: vi.fn(),
  getCurrentUser: vi.fn(),
  userId: vi.fn(),
  logInteraction: vi.fn(),
  loadEvolution: vi.fn(),
  resetEvolution: vi.fn(),
  quantities: vi.fn(),
  routeTask: vi.fn(),
  memory: vi.fn(),
  metrics: vi.fn(),
  timing: vi.fn(),
}))
vi.mock('@/lib/agent-cache-system', () => ({ agentCache: {} }))
vi.mock('@/lib/api-resilience-system', () => ({
  ApiResilienceSystem: { resetMetrics: mocks.resetMetrics },
}))
vi.mock('@/lib/agent-performance-optimizer', () => ({
  agentOptimizer: {
    updateConfig: mocks.updateConfig,
    resetMetrics: mocks.resetOptimizer,
    preloadPopularAgents: mocks.preload,
  },
}))
vi.mock('@/lib/auth-helpers', () => ({
  getCurrentUser: mocks.getCurrentUser,
  getUserIdFromRequest: mocks.userId,
}))
vi.mock('@/lib/consciousness-persistence', () => ({
  consciousnessPersistence: {
    logInteraction: mocks.logInteraction,
    loadEvolutionState: mocks.loadEvolution,
    resetAgentEvolution: mocks.resetEvolution,
  },
}))
vi.mock('@/lib/backend', () => ({ backend: { alchemy: { defaultQuantities: mocks.quantities } } }))
vi.mock('@/lib/agents/router', () => ({ routeTask: mocks.routeTask }))
vi.mock('@/lib/agents/kinetic-profiles', () => ({
  agentKineticProfiles: { tesla: { evolutionRate: 0.8 } },
}))
vi.mock('@/lib/agents/consciousness-memory', () => ({
  ConsciousnessMemorySystem: {
    getAgentMemory: mocks.memory,
    getEvolutionMetrics: mocks.metrics,
    getOptimalInteractionTiming: mocks.timing,
  },
}))

import { POST as dashboard } from '@/app/api/agent-dashboard/route'
import { POST, PUT, PATCH } from '@/app/api/agent-evolution/route'

function request(method: string, body: unknown, malformed = false) {
  return new NextRequest('http://localhost/api/agent-evolution', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: malformed ? '{' : JSON.stringify(body),
  })
}

const record = { agentId: 'tesla', userMessage: 'Hello', agentResponse: 'A response' }

describe('dashboard and evolution request boundaries', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.getCurrentUser.mockResolvedValue({ id: 'owner' })
    mocks.userId.mockReturnValue('anonymous')
    mocks.quantities.mockResolvedValue({ kinetic_val: 2 })
    mocks.routeTask.mockResolvedValue({ output: { result: true } })
    mocks.loadEvolution.mockResolvedValue(null)
    mocks.resetEvolution.mockResolvedValue({
      lastInteraction: new Date('2026-12-27'),
      currentLevel: 0,
    })
    mocks.memory.mockReturnValue({ totalInteractions: 2 })
    mocks.metrics.mockResolvedValue({ totalInteractions: 2 })
    mocks.timing.mockResolvedValue({ optimal: true })
  })

  it.each([
    null,
    [],
    { action: 'unknown' },
    { action: 'update_performance_config' },
    { action: 'update_performance_config', parameters: [] },
    { action: 'update_performance_config', parameters: { maxConcurrentAgents: 0 } },
    { action: 'update_performance_config', parameters: { maxConcurrentAgents: 2.5 } },
    { action: 'update_performance_config', parameters: { maxConcurrentAgents: '4' } },
    { action: 'update_performance_config', parameters: { streamingEnabled: 'false' } },
    { action: 'update_performance_config', parameters: { unknownField: true } },
  ])('rejects malformed dashboard bodies before the optimizer: %j', async body => {
    expect((await dashboard(request('POST', body))).status).toBe(400)
    expect(mocks.updateConfig).not.toHaveBeenCalled()
    expect(mocks.resetMetrics).not.toHaveBeenCalled()
    expect(mocks.preload).not.toHaveBeenCalled()
  })

  it('accepts partial performance config and valid existing actions', async () => {
    const parameters = { maxConcurrentAgents: 2, streamingEnabled: false, prioritizeByKalchm: true }
    const response = await dashboard(
      request('POST', { action: 'update_performance_config', parameters })
    )
    expect(response.status).toBe(200)
    expect(mocks.updateConfig).toHaveBeenCalledWith(parameters)
    expect((await response.json()).newConfig).toEqual(parameters)
    expect((await dashboard(request('POST', { action: 'reset_metrics' }))).status).toBe(200)
    expect(mocks.resetMetrics).toHaveBeenCalledOnce()
    expect(mocks.resetOptimizer).toHaveBeenCalledOnce()
    expect((await dashboard(request('POST', { action: 'preload_agents' }))).status).toBe(200)
    expect(mocks.preload).toHaveBeenCalledOnce()
  })

  it.each([
    [dashboard, 'POST'],
    [POST, 'POST'],
    [PUT, 'PUT'],
    [PATCH, 'PATCH'],
  ] as const)('rejects invalid JSON with 400', async (handler, method) => {
    expect((await handler(request(method, null, true))).status).toBe(400)
  })

  it.each([
    null,
    [],
    { ...record, agentId: 3 },
    { ...record, agentId: ' ' },
    { ...record, userMessage: 7 },
    { ...record, agentResponse: ['text'] },
    { ...record, userMessage: ' ' },
    { ...record, sessionId: [] },
    { ...record, location: { lat: 91, lon: 0 } },
    { ...record, location: { lat: 0 } },
    { ...record, location: { lat: 0, lon: 'west' } },
    { action: 'evolution_rate', agentId: [] },
    { action: 'consciousness_velocity', agentId: 'tesla', agentIds: [false] },
    { action: 'consciousness_velocity', agentId: 'tesla', agentIds: [] },
  ])('rejects malformed evolution POST bodies before work: %j', async body => {
    expect((await POST(request('POST', body))).status).toBe(400)
    expect(mocks.logInteraction).not.toHaveBeenCalled()
    expect(mocks.quantities).not.toHaveBeenCalled()
    expect(mocks.routeTask).not.toHaveBeenCalled()
  })

  it('records the default action and preserves zero coordinates and session metadata', async () => {
    const location = { lat: 0, lon: 0 }
    const response = await POST(request('POST', { ...record, sessionId: 'session-1', location }))
    expect(response.status).toBe(200)
    expect(mocks.quantities).toHaveBeenCalledWith(expect.any(Date), 0, 0)
    expect(mocks.logInteraction).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'owner',
        agentId: 'tesla',
        metadata: {
          userMessage: 'Hello',
          agentResponse: 'A response',
          sessionId: 'session-1',
          location,
        },
      })
    )
  })

  it('supports rate and multi-agent velocity using the appropriate typed payloads', async () => {
    expect(
      (await POST(request('POST', { action: 'evolution_rate', agentId: 'tesla', location: null })))
        .status
    ).toBe(200)
    expect(mocks.routeTask).toHaveBeenLastCalledWith({
      kind: 'evolution_rate',
      payload: { agentId: 'tesla', interactions: 2, location: undefined },
    })
    expect(
      (
        await POST(
          request('POST', { action: 'consciousness_velocity', agentIds: ['tesla', 'curie'] })
        )
      ).status
    ).toBe(200)
    expect(mocks.routeTask).toHaveBeenLastCalledWith({
      kind: 'consciousness_velocity',
      payload: { agentIds: ['tesla', 'curie'], location: undefined },
    })
  })

  it.each([
    null,
    { action: 'reset_evolution', agentId: [] },
    { action: 'update_profile', agentId: '' },
    { action: 'batch_update', agentId: 'tesla' },
    { action: 'batch_update', agentId: 'tesla', data: { agentIds: [''] } },
    { action: 'batch_update', agentId: 'tesla', data: { agentIds: ['tesla'], updateData: 4 } },
  ])('rejects malformed evolution PUT bodies before work: %j', async body => {
    expect((await PUT(request('PUT', body))).status).toBe(400)
    expect(mocks.resetEvolution).not.toHaveBeenCalled()
    expect(mocks.memory).not.toHaveBeenCalled()
  })

  it('preserves reset, profile and batch flows', async () => {
    expect(
      (await PUT(request('PUT', { action: 'reset_evolution', agentId: 'tesla' }))).status
    ).toBe(200)
    expect(mocks.resetEvolution).toHaveBeenCalledWith('owner', 'tesla')
    expect((await PUT(request('PUT', { action: 'update_profile', agentId: 'tesla' }))).status).toBe(
      200
    )
    const bulk = await PUT(
      request('PUT', { action: 'batch_update', data: { agentIds: ['tesla'], updateData: {} } })
    )
    expect(bulk.status).toBe(200)
    expect((await bulk.json()).results).toEqual([
      { agentId: 'tesla', hasMemory: true, totalInteractions: 2 },
    ])
  })

  it.each([
    null,
    { agentIds: [] },
    { agentIds: [3] },
    { agentIds: ['tesla'], analysisType: 3 },
    { agentIds: ['tesla'], location: { lat: 0, lon: 181 } },
    { agentIds: ['tesla'], location: { lat: '0', lon: 0 } },
  ])('rejects malformed bulk analysis before work: %j', async body => {
    expect((await PATCH(request('PATCH', body))).status).toBe(400)
    expect(mocks.metrics).not.toHaveBeenCalled()
    expect(mocks.routeTask).not.toHaveBeenCalled()
  })

  it('supports full and summary bulk analysis with default or zero coordinates', async () => {
    const full = await PATCH(
      request('PATCH', { agentIds: ['tesla'], location: { lat: 0, lon: 0 } })
    )
    expect(full.status).toBe(200)
    expect(mocks.routeTask).toHaveBeenCalledWith({
      kind: 'kinetics',
      payload: { agentId: 'tesla', location: { lat: 0, lon: 0 } },
    })
    mocks.routeTask.mockClear()
    const summary = await PATCH(
      request('PATCH', { agentIds: ['tesla'], analysisType: 'summary', location: null })
    )
    expect(summary.status).toBe(200)
    expect(mocks.timing).toHaveBeenLastCalledWith('tesla', { lat: 37.7749, lon: -122.4194 })
    expect(mocks.routeTask).not.toHaveBeenCalled()
  })
})
