import { z } from 'zod'
import { CANONICAL_SIGNS, normalizeSign } from '@/lib/astrological-data'

export const ZodiacSignSchema = z
  .string()
  .trim()
  .refine(
    sign => CANONICAL_SIGNS.some(canonical => canonical.toLowerCase() === sign.toLowerCase()),
    'Unknown zodiac sign'
  )
  .transform(normalizeSign)

// Numeric inputs were historically stored as strings by the chart form.
export const FiniteChartNumberSchema = z
  .union([z.number(), z.string().trim().min(1)])
  .transform(Number)
  .pipe(z.number().finite())

// Current-moment charts may round the final degree of a sign to 30.
export const ChartDegreeSchema = FiniteChartNumberSchema.pipe(z.number().min(0).max(30))

const PlanetPlacementSchema = z.object({
  sign: ZodiacSignSchema,
  degree: ChartDegreeSchema,
  house: FiniteChartNumberSchema.pipe(z.number().int().min(1).max(12)),
})

export const ChartDataSchema = z.object({
  name: z.string(),
  birthDate: z.string(),
  birthTime: z.string(),
  birthPlace: z.string(),
  latitude: FiniteChartNumberSchema.pipe(z.number().min(-90).max(90)).optional(),
  longitude: FiniteChartNumberSchema.pipe(z.number().min(-180).max(180)).optional(),
  chartType: z.enum(['birth', 'current', 'synastry']),
  planets: z.record(PlanetPlacementSchema),
})

export type ChartData = z.infer<typeof ChartDataSchema>

export const SavedChartSchema = ChartDataSchema.extend({
  id: z.string().min(1),
  createdAt: z
    .string()
    .refine(value => Number.isFinite(Date.parse(value)), 'Invalid creation date'),
})
export const SavedChartsSchema = z.array(SavedChartSchema)
export type SavedChart = z.infer<typeof SavedChartSchema>

export const ChartInterpretationRequestSchema = z.object({
  chartData: ChartDataSchema.partial({
    name: true,
    birthDate: true,
    birthTime: true,
    birthPlace: true,
    chartType: true,
  }).refine(
    chart => Object.keys(chart.planets).length > 0,
    'At least one planetary placement is required'
  ),
})

export const ChartInterpretationResponseSchema = z.object({
  interpretation: z.string().refine(text => text.trim().length > 0),
})
