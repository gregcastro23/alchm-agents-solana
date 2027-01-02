import { z } from 'zod'
import { AgentRequestIdSchema } from './request-id'
import { JsonValueSchema } from '@/lib/security/json-input'

const Timestamp = z
  .string()
  .datetime({ offset: true })
  .refine(value => Number.isFinite(Date.parse(value)))
const Text = z.string().nullish()
const FiniteDecimal = z
  .union([
    z.number(),
    z
      .string()
      .regex(/^-?(?:\d+(?:\.\d+)?|\.\d+)$/)
      .transform(Number),
  ])
  .pipe(z.number().finite())
const Confidence = FiniteDecimal.pipe(z.number().min(0).max(1)).nullish()

export const FeedIdempotencyKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(512)
  .refine(value => !/[\p{Cc}\p{Cs}]/u.test(value))

// Validate fields consumed by the local database, public feed and ingestion,
// while preserving extensible JSON for the cross-site feed producer.
export const FeedMetadataSchema = z
  .object({
    timestamp: Timestamp.nullish(),
    idempotencyKey: FeedIdempotencyKeySchema.nullish(),
    triggerType: Text,
    triggerSummary: Text,
    transitTrigger: Text,
    internalTrigger: Text,
    score: Confidence,
    internalConfidence: Confidence,
    agentName: Text,
    era: Text,
    specialty: Text,
    consciousnessLevel: Text,
    recipeName: Text,
    dishName: Text,
    review: Text,
    message: Text,
    description: Text,
    summary: Text,
    messageExcerpt: Text,
    insightTitle: Text,
    insightContent: Text,
    opponentName: Text,
    zoneFluxTitle: Text,
    zoneFluxAspect: Text,
    element: Text,
    imageUrl: Text,
    image_URL: Text,
    imagePrompt: Text,
    renderImage: z.object({ prompt: Text }).catchall(JsonValueSchema).nullish(),
    elemental_tags: z.record(FiniteDecimal).nullish(),
    aNumber: FiniteDecimal.nullish(),
    rating: FiniteDecimal.nullish(),
    amount: FiniteDecimal.pipe(z.number().nonnegative()).nullish(),
    historicalAgentId: AgentRequestIdSchema.nullish(),
    planetaryAgentId: AgentRequestIdSchema.nullish(),
  })
  .catchall(JsonValueSchema)

export const FeedIngestRequestSchema = z.object({
  agentEmail: z
    .string()
    .trim()
    .email()
    .refine(
      email =>
        email.endsWith('@agentic.alchm.kitchen') &&
        AgentRequestIdSchema.safeParse(email.split('@')[0]).success
    ),
  // Event types are extensible across WTEN producers, including legacy hyphenated names.
  eventType: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-z][a-z0-9_-]*$/),
  timestamp: Timestamp.nullish(),
  idempotencyKey: FeedIdempotencyKeySchema.nullish(),
  metadataPayload: FeedMetadataSchema.nullish().transform(
    (value): z.infer<typeof FeedMetadataSchema> => value ?? {}
  ),
})
