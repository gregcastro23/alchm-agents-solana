import { z } from 'zod'
import type { Prisma } from '@prisma/client'

// JSON columns accept nested nulls but require a non-null top-level input.
export const JsonValueSchema: z.ZodType<Prisma.JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number().finite(),
    z.boolean(),
    z.null(),
    z.array(JsonValueSchema),
    z.record(JsonValueSchema),
  ])
)

export const JsonObjectSchema = z.record(JsonValueSchema)
export const InputJsonSchema = z.union([
  z.string(),
  z.number().finite(),
  z.boolean(),
  z.array(JsonValueSchema),
  JsonObjectSchema,
])
