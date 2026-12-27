import { z } from 'zod'
import { FiniteChartNumberSchema } from '@/lib/astrology/chart-contract'

const LocationSchema = z.object({
  lat: FiniteChartNumberSchema.pipe(z.number().min(-90).max(90)),
  lon: FiniteChartNumberSchema.pipe(z.number().min(-180).max(180)),
  name: z.string(),
  timezone: z.string().optional(),
})
const DateSchema = z
  .union([z.string().date(), z.string().datetime({ offset: true })])
  .transform(value => new Date(value))
const TimeSchema = z
  .union([
    z.literal(''),
    z.literal('unknown'),
    z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/),
  ])
  .optional()
const NonnegativeNumberSchema = FiniteChartNumberSchema.pipe(z.number().nonnegative())
const RuneCostSchema = z.object({
  spirit: NonnegativeNumberSchema,
  essence: NonnegativeNumberSchema,
  matter: NonnegativeNumberSchema,
  substance: NonnegativeNumberSchema,
})
const base = {
  agentId: z.string().trim().min(1),
  name: z.string().optional(),
  description: z.string().optional(),
}

export const CreateAgentAttachmentSchema = z.discriminatedUnion('type', [
  z.object({
    ...base,
    type: z.literal('birth_chart'),
    birthDate: DateSchema,
    birthTime: TimeSchema,
    birthLocation: LocationSchema,
  }),
  z.object({
    ...base,
    type: z.literal('moment_chart'),
    momentDate: DateSchema,
    momentTime: TimeSchema,
    momentLocation: LocationSchema,
    momentName: z.string().trim().min(1),
  }),
  z.object({
    ...base,
    type: z.literal('rune'),
    runeType: z.string().trim().min(1),
    runePower: FiniteChartNumberSchema.pipe(z.number().min(0).max(100)),
    runeEffects: z
      .union([z.array(z.string()), z.string().min(1)])
      .transform(effects => (Array.isArray(effects) ? effects : [effects])),
    runeCost: RuneCostSchema.nullish().transform(
      cost => cost ?? { spirit: 0, essence: 0, matter: 0, substance: 0 }
    ),
  }),
])

// Match the fields the attachment service intentionally allows updating.
export const UpdateAgentAttachmentSchema = z
  .object({
    attachmentId: z.string().trim().min(1),
    name: z.string().optional(),
    description: z.string().nullable().optional(),
    priority: z.number().int().min(-2147483648).max(2147483647).optional(),
    isActive: z.boolean().optional(),
    tags: z.array(z.string()).optional(),
  })
  .strict()
