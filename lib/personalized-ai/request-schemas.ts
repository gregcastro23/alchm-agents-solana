import { z } from 'zod'
import { ChartDegreeSchema, ZodiacSignSchema } from '@/lib/astrology/chart-contract'

const ScoreSchema = z.number().finite().min(0).max(100)
const TrainingScoresSchema = z
  .object({
    communication_style: ScoreSchema,
    knowledge_depth: ScoreSchema,
    emotional_intelligence: ScoreSchema,
    creativity: ScoreSchema,
    memory_integration: ScoreSchema,
    personality_alignment: ScoreSchema,
  })
  .strict()
const TrainingCategorySchema = TrainingScoresSchema.keyof()
const MeasureSchema = z.number().finite()
const CurrentMomentChartSchema = z.object({
  timestamp: z.string().datetime({ offset: true }),
  planets: z.record(z.object({ sign: ZodiacSignSchema, degree: ChartDegreeSchema })),
  alchemicalData: z.object({
    Spirit: MeasureSchema,
    Essence: MeasureSchema,
    Matter: MeasureSchema,
    Substance: MeasureSchema,
    ANumber: MeasureSchema,
    DayEssence: MeasureSchema,
    NightEssence: MeasureSchema,
  }),
  aspects: z
    .array(
      z.object({
        planet1: z.string(),
        planet2: z.string(),
        aspect: z.string(),
        orb: MeasureSchema.nonnegative(),
        applying: z.boolean(),
        exactAt: z.string().datetime({ offset: true }).optional(),
      })
    )
    .optional(),
  dataSource: z.enum(['live', 'fallback']).optional(),
})

export const PersonalizedAIUpdateSchema = z
  .object({
    trainingScores: TrainingScoresSchema.optional(),
    totalXp: z.number().int().min(0).max(2147483647).optional(),
    currentMomentChart: CurrentMomentChartSchema.optional(),
  })
  .strict()

const FeedbackSchema = z.object({
  rating: z.number().int().min(1).max(5),
  feedbackType: z.enum(['positive', 'negative', 'neutral']),
  explicit: z.boolean(),
  message: z.string().optional(),
})
const ContextSchema = z.object({
  mood: z.string().optional(),
  timeOfDay: z.string().optional(),
  previousInteractions: z.number().int().nonnegative().optional(),
  currentTransits: z.array(z.string()).optional(),
})

export const PersonalizedAIChatRequestSchema = z.object({
  message: z.string().refine(message => message.trim().length > 0),
  personalityId: z.string().trim().min(1),
  userId: z.string().nullish(),
  trainingFocus: TrainingCategorySchema.nullish(),
  feedbackData: FeedbackSchema.nullish().transform(feedback => feedback ?? undefined),
  context: ContextSchema.nullish().transform(context => context ?? undefined),
  cosmicTokenBalance: z.number().finite().nonnegative().optional(),
  unlockTranscendentTier: z.boolean().optional(),
})
