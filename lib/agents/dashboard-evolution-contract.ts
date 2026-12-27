import { z } from 'zod'
import type { PerformanceConfig } from '@/lib/agent-performance-optimizer'

const PerformanceConfigSchema = z
  .object({
    maxConcurrentAgents: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    streamingEnabled: z.boolean(),
    prioritizeByKalchm: z.boolean(),
    batchOptimizationEnabled: z.boolean(),
    preloadPopularAgents: z.boolean(),
  } satisfies Record<keyof PerformanceConfig, z.ZodTypeAny>)
  .partial()
  .strict()

export const DashboardActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('clear_all_caches') }),
  z.object({ action: z.literal('reset_metrics') }),
  z.object({ action: z.literal('preload_agents') }),
  z.object({ action: z.literal('update_performance_config'), parameters: PerformanceConfigSchema }),
])

const AgentId = z.string().trim().min(1)
const AgentIds = z.array(AgentId).min(1)
const NonblankMessage = z.string().refine(message => message.trim().length > 0)
const Location = z.object({
  lat: z.number().finite().min(-90).max(90),
  lon: z.number().finite().min(-180).max(180),
})
const OptionalLocation = Location.nullish().transform(location => location ?? undefined)

export const EvolutionPostSchema = z.union([
  z.object({
    action: z.literal('record').default('record'),
    agentId: AgentId,
    sessionId: z.string().nullish(),
    userMessage: NonblankMessage,
    agentResponse: NonblankMessage,
    location: OptionalLocation,
  }),
  z.object({ action: z.literal('evolution_rate'), agentId: AgentId, location: OptionalLocation }),
  z.object({
    action: z.literal('consciousness_velocity'),
    agentId: AgentId.optional(),
    agentIds: AgentIds,
    location: OptionalLocation,
  }),
])

export const EvolutionPutSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('reset_evolution'), agentId: AgentId }),
  z.object({ action: z.literal('update_profile'), agentId: AgentId }),
  z.object({
    action: z.literal('batch_update'),
    agentId: AgentId.optional(),
    data: z.object({ agentIds: AgentIds, updateData: z.record(z.unknown()).optional() }),
  }),
])

export const EvolutionPatchSchema = z.object({
  agentIds: AgentIds,
  location: OptionalLocation,
  // The existing endpoint treats any named non-full analysis as metrics and timing only.
  analysisType: z.string().trim().min(1).default('full'),
})
