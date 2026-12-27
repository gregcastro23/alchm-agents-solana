import { z } from 'zod'
import { planetaryDignities } from '@/lib/astrological-data'
import { ChartDegreeSchema, ZodiacSignSchema } from '@/lib/astrology/chart-contract'

const planets = [...Object.keys(planetaryDignities), 'Ascendant']
const PlanetNameSchema = z
  .string()
  .trim()
  .transform((name, context) => {
    const planet = planets.find(candidate => candidate.toLowerCase() === name.toLowerCase())
    if (!planet) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: 'Unknown planet' })
      return z.NEVER
    }
    return planet
  })

const CouncilAgentSchema = z.object({
  planet: PlanetNameSchema,
  sign: ZodiacSignSchema,
  degree: ChartDegreeSchema.transform(String),
  moonPhase: z.string().optional(),
  moonPersonality: z.string().optional(),
  moonDegree: z.number().finite().min(0).max(359).optional(),
})
export type CouncilAgentConfig = z.infer<typeof CouncilAgentSchema>

export const CouncilRequestSchema = z.object({
  question: z.string().refine(question => question.trim().length > 0),
  agents: z.array(CouncilAgentSchema).min(1),
  sessionId: z.string().nullish(),
  trainerAgentId: z.string().nullish(),
  partnerAgentIds: z.array(z.string()).nullish(),
})

export const CouncilResponseSchema = z.object({
  responses: z.array(z.object({ agent: z.string().min(1), response: z.string().min(1) })).min(1),
  sessionId: z.string().nullish(),
})

export const CouncilErrorSchema = z.object({ error: z.string().min(1) })
