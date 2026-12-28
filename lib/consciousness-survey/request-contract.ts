import { z } from 'zod'
import {
  ChartDegreeSchema,
  FiniteChartNumberSchema,
  ZodiacSignSchema,
} from '@/lib/astrology/chart-contract'
import { CONSCIOUSNESS_SURVEY_QUESTIONS } from './survey-questions'
import type { SurveyQuestion, SurveyResponse } from '@/lib/types/consciousness-survey'

const Nonblank = z.string().trim().min(1)
const Time = z
  .string()
  .trim()
  .refine(
    value =>
      value === '' ||
      value.toLowerCase() === 'unknown' ||
      /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value) ||
      /^(?:0?[1-9]|1[0-2]):[0-5]\d\s*(?:am|pm)$/i.test(value)
  )
const BirthInfoSchema = z.object({
  date: z.string().date(),
  time: Time,
  location: Nonblank,
  name: Nonblank,
})
const questions = new Map(CONSCIOUSNESS_SURVEY_QUESTIONS.map(question => [question.id, question]))

function isValidAnswer(question: SurveyQuestion, value: SurveyResponse['value']): boolean {
  switch (question.type) {
    case 'scale':
    case 'slider':
      return (
        typeof value === 'number' &&
        Number.isInteger(value) &&
        value >= (question.min ?? (question.type === 'scale' ? 1 : 0)) &&
        value <= (question.max ?? (question.type === 'scale' ? 7 : 100))
      )
    case 'choice':
      return typeof value === 'string' && Boolean(question.options?.includes(value))
    case 'multi':
    case 'rank':
      return (
        Array.isArray(value) &&
        new Set(value).size === value.length &&
        value.every(option => question.options?.includes(option))
      )
    case 'text':
      return (
        typeof value === 'string' &&
        (!question.required || value.trim().length > 0) &&
        (question.maxLength === undefined || value.length <= question.maxLength)
      )
  }
}

const SurveyResponseSchema = z
  .object({
    questionId: Nonblank,
    value: z.union([z.string(), z.number().finite(), z.array(z.string())]),
    confidence: z.number().int().min(1).max(5).optional(),
  })
  .superRefine((response, context) => {
    const question = questions.get(response.questionId)
    if (!question) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['questionId'],
        message: 'Unknown survey question',
      })
      return
    }
    if (
      !isValidAnswer(question, response.value) ||
      (question.id === 'birth_date_precise' &&
        !z.string().date().safeParse(response.value).success) ||
      (question.id === 'birth_time_exact' && !Time.safeParse(response.value).success)
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['value'],
        message: 'Invalid answer for this survey question',
      })
    }
  })

// The legacy chart adapter consumes a direct planet map and/or the circular-natal
// horoscope shape (sometimes nested under tropical). Retain extra chart metadata.
// Planet names become object keys in the legacy chart adapter.
const ChartKey = Nonblank.refine(
  label => !Object.prototype.hasOwnProperty.call(Object.prototype, label) && label !== 'prototype'
)
const Placement = z
  .object({
    sign: ZodiacSignSchema,
    degree: ChartDegreeSchema,
    house: z.number().int().min(1).max(12).optional(),
  })
  .passthrough()
const Sign = z.object({ label: ZodiacSignSchema }).passthrough()
const HoroscopeDegree = FiniteChartNumberSchema.pipe(z.number().min(0).max(360))
const AstrologicalBody = z
  .object({
    label: ChartKey,
    Sign: Sign,
    degree: HoroscopeDegree.optional(),
    degrees: HoroscopeDegree.optional(),
    exactLongitude: z.number().finite().min(0).max(360).optional(),
    longitude: z.number().finite().min(0).max(360).optional(),
    longitudeSpeed: z.number().finite().optional(),
    speed: z.number().finite().optional(),
    distance: z.number().finite().nonnegative().optional(),
    distanceAu: z.number().finite().nonnegative().optional(),
  })
  .passthrough()
const ChartFields = z
  .object({
    planets: z.record(ChartKey, Placement).optional(),
    houses: z.union([z.record(z.unknown()), z.array(z.unknown())]).optional(),
    CelestialBodies: z
      .object({ all: z.array(AstrologicalBody).optional() })
      .passthrough()
      .optional(),
    Ascendant: z
      .object({
        Sign: Sign.optional(),
        degree: HoroscopeDegree.optional(),
        degrees: HoroscopeDegree.optional(),
      })
      .passthrough()
      .nullish(),
  })
  .passthrough()
const HoroscopeDataSchema = ChartFields.extend({ tropical: ChartFields.optional() }).refine(
  chart =>
    Boolean(
      Object.keys(chart.planets ?? {}).length ||
      chart.CelestialBodies?.all?.length ||
      Object.keys(chart.tropical?.planets ?? {}).length ||
      chart.tropical?.CelestialBodies?.all?.length
    ),
  'Birth chart must include planetary placements'
)

export const ConsciousnessSurveyRequestSchema = z.object({
  userId: z.string().nullish(),
  birthInfo: BirthInfoSchema,
  surveyResponses: z
    .array(SurveyResponseSchema)
    .min(1)
    .refine(
      responses =>
        new Set(responses.map(response => response.questionId)).size === responses.length,
      'Duplicate survey question'
    ),
  timeSpent: z
    .number()
    .int()
    .min(0)
    .max(2147483647)
    .nullish()
    .transform(value => value ?? 0),
  horoscopeData: HoroscopeDataSchema,
})
