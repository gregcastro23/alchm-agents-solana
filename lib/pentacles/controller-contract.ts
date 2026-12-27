import { z } from 'zod'

export const PentaclesActionSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('control'),
      paused: z.boolean().optional(),
      dryRun: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('evaluate'),
      dryRun: z.boolean().optional(),
      maxAgents: z.number().int().min(1).max(500).optional(),
      maxActions: z.number().int().min(1).max(500).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('preview'),
      maxAgents: z.number().int().min(1).max(500).optional(),
      maxActions: z.number().int().min(1).max(500).optional(),
    })
    .strict(),
])

export type PentaclesOperatorAction = z.infer<typeof PentaclesActionSchema>

const CountSchema = z.number().int().nonnegative()
const ControllerIntentSchema = z.object({
  intentId: z.string().min(1),
  action: z.string().min(1),
  agentKey: z.string().min(1),
  rationale: z.string(),
})

const ControllerRunSchema = z.object({
  runId: z.string().min(1),
  startedAt: z.string().datetime({ offset: true }),
  finishedAt: z.string().datetime({ offset: true }),
  dryRun: z.boolean(),
  rosterSeen: CountSchema,
  executed: CountSchema,
  skipped: CountSchema,
  failed: CountSchema,
  intents: z.array(ControllerIntentSchema),
  errors: z.array(z.string()),
  skippedIdle: z.boolean().optional(),
})

const ControllerStatusSchema = z.object({
  enabled: z.boolean(),
  active: z.boolean(),
  paused: z.boolean(),
  dryRun: z.boolean(),
  writable: z.boolean(),
  distributedLock: z.boolean(),
  intervalMs: z.number().int().positive(),
  lastRun: ControllerRunSchema.nullable(),
})
export type ControllerStatus = z.infer<typeof ControllerStatusSchema>

export const ControllerStatusResponseSchema = z.object({
  success: z.literal(true),
  scheduler: ControllerStatusSchema,
})
export const ControllerEvaluateResponseSchema = z
  .object({
    success: z.literal(true),
    acquired: z.boolean(),
    result: ControllerRunSchema.nullable(),
  })
  .refine(response => response.acquired === (response.result !== null))
export const ControllerPreviewResponseSchema = z.object({
  success: z.literal(true),
  result: ControllerRunSchema,
})
export const ControllerErrorResponseSchema = z.object({ error: z.string().min(1) })
