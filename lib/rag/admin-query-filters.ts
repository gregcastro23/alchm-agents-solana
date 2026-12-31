import { z } from 'zod'

const WireDate = z
  .union([z.string().date(), z.string().datetime({ offset: true })])
  .transform(value => new Date(value))
const IntegerParameter = z.string().regex(/^\d+$/).transform(Number)

export const RagAdminQuerySchema = z.object({
  agentId: z.string().min(1).optional(),
  startDate: WireDate.optional(),
  endDate: WireDate.optional(),
  limit: IntegerParameter.pipe(z.number().int().min(1).max(1000)).default('100'),
  offset: IntegerParameter.pipe(z.number().int().min(0).max(2147483647)).default('0'),
})

export const RagFeedbackQuerySchema = RagAdminQuerySchema.extend({
  queryId: z.string().min(1).optional(),
  minRating: IntegerParameter.pipe(z.number().int().min(1).max(5)).optional(),
  thumbsUp: z
    .enum(['true', 'false'])
    .transform(value => value === 'true')
    .optional(),
})

export function isOrderedRagDateRange({
  startDate,
  endDate,
}: {
  startDate?: Date
  endDate?: Date
}) {
  return !startDate || !endDate || startDate <= endDate
}
