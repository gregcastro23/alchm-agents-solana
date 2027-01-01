import { z } from 'zod'
import { FiniteChartNumberSchema } from '@/lib/astrology/chart-contract'

export const UnifiedEnvelopeSchema = z.record(z.unknown())
const ParametersSchema = z.record(z.unknown()).default({})
const Nonblank = z.string().refine(value => value.trim().length > 0)
const AgentId = z
  .string()
  .trim()
  .min(1)
  .refine(id => !/[\\/?#%]/.test(id) && id !== '.' && id !== '..')
const OptionalText = z.string().nullish()
const OptionalNumber = FiniteChartNumberSchema.nullish()
const OptionalInteger = FiniteChartNumberSchema.pipe(
  z.number().int().min(-2147483648).max(2147483647)
).nullish()
const JsonObject = z.record(z.unknown())
const OptionalObject = JsonObject.nullish()
const OptionalString = z
  .string()
  .nullish()
  .transform(value => value ?? undefined)
const PositiveInteger = z
  .union([z.number(), z.string().regex(/^\d+$/)])
  .transform(Number)
  .pipe(z.number().int().positive().max(2147483647))
const NonnegativeInteger = z
  .union([z.number(), z.string().regex(/^\d+$/)])
  .transform(Number)
  .pipe(z.number().int().nonnegative().max(2147483647))
const ModelTier = z
  .enum(['free', 'cheap_fast', 'primary', 'reflective'])
  .nullish()
  .transform(value => value ?? undefined)
const Location = z.object({
  lat: FiniteChartNumberSchema.pipe(z.number().min(-90).max(90)),
  lon: FiniteChartNumberSchema.pipe(z.number().min(-180).max(180)),
  name: z.string(),
})
const BirthDate = z.union([z.string().date(), z.string().datetime({ offset: true, local: true })])

// Mirror the deployed FastAPI AgentCreate and AgentUpdate request fields, including
// the identity metadata used by the existing NameStone registration callback.
export const AgentCreationSchema = z.object({
  agentId: AgentId,
  name: Nonblank,
  title: OptionalText,
  birthDate: BirthDate.nullish(),
  birthTime: OptionalText,
  birthLocation: Location.nullish(),
  birthYear: OptionalInteger,
  deathYear: OptionalInteger,
  consciousnessLevel: OptionalText,
  monicaConstant: OptionalNumber,
  dominantElement: OptionalText,
  dominantModality: OptionalText,
  specialty: OptionalText,
  wisdomDomains: z.array(z.string()).nullish(),
  avatar: OptionalText,
  color: OptionalText,
  symbol: OptionalText,
  personalityCore: OptionalObject,
  personalityShadows: z.array(JsonObject).nullish(),
  personalityGifts: z.array(JsonObject).nullish(),
  personalityChallenges: z.array(JsonObject).nullish(),
  traits: z.union([z.array(z.string()), JsonObject]).nullish(),
  level: OptionalInteger,
  xp: OptionalInteger,
  evolutionStage: OptionalInteger,
  evolutionValues: OptionalObject,
  evTotal: OptionalInteger,
  walletAddress: z.string().optional(),
  slug: z.string().optional(),
  id: z.string().optional(),
  paymentAddress: z.string().optional(),
  paymentChain: z.string().optional(),
})
const UpdateSchema = z.object({
  agentId: AgentId,
  name: Nonblank.nullish(),
  title: OptionalText,
  consciousnessLevel: OptionalText,
  monicaConstant: OptionalNumber,
  currentMood: OptionalText,
  evolutionStage: OptionalInteger,
  avatar: OptionalText,
})
const ChatFields = {
  sessionId: OptionalString,
  context: OptionalObject.transform(value => value ?? undefined),
  modelTier: ModelTier,
}
const ChatSchema = z.object({
  ...ChatFields,
  agentId: AgentId,
  message: Nonblank,
  requestId: OptionalString,
  trainerAgentId: AgentId.nullish().transform(value => value ?? undefined),
})
const MultiChatSchema = z.object({
  ...ChatFields,
  agentIds: z.array(AgentId).min(1).default(['sirius', 'arcturus', 'vega', 'polaris']),
  message: Nonblank.default('How should I allocate my USDC collateral today?'),
})
const ActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('list'),
    parameters: z.object({
      skip: NonnegativeInteger.optional(),
      limit: PositiveInteger.optional(),
    }),
  }),
  z.object({ action: z.literal('get'), parameters: z.object({ agentId: AgentId }) }),
  z.object({ action: z.literal('create'), parameters: AgentCreationSchema }),
  z.object({ action: z.literal('chat'), parameters: ChatSchema }),
  z.object({ action: z.literal('interact'), parameters: ChatSchema }),
  z.object({ action: z.literal('multi_agent_chat'), parameters: MultiChatSchema }),
  z.object({ action: z.literal('update'), parameters: UpdateSchema }),
  z.object({ action: z.literal('delete'), parameters: z.object({ agentId: AgentId }) }),
  z.object({ action: z.literal('stats'), parameters: z.object({}) }),
  z.object({
    action: z.literal('search'),
    parameters: z.object({ query: Nonblank, limit: PositiveInteger.default(25) }),
  }),
  z.object({ action: z.literal('dashboard'), parameters: z.object({}) }),
  z.object({ action: z.literal('evolve'), parameters: z.object({}) }),
])

function requestParameter(
  parameters: Record<string, unknown>,
  root: Record<string, unknown>,
  ...keys: string[]
): unknown {
  for (const key of keys) {
    if (parameters[key] !== undefined) return parameters[key]
    if (root[key] !== undefined) return root[key]
  }
  return undefined
}

export function parseUnifiedAction(body: Record<string, unknown>) {
  const parsed = ParametersSchema.safeParse(body.parameters)
  if (!parsed.success) return { success: false as const, error: 'Invalid parameters object' }
  const parameters = parsed.data
  // Existing chat callers may use root fields, and nested canonical fields take precedence.
  // Ignore asserted user IDs: the route obtains identity from the verified session.
  if (body.action === 'chat' || body.action === 'interact') {
    parameters.agentId = requestParameter(parameters, body, 'agentId')
    parameters.message = requestParameter(parameters, body, 'message', 'userMessage')
    parameters.requestId = requestParameter(parameters, body, 'requestId', 'idempotencyKey')
  } else if (body.action === 'multi_agent_chat') {
    parameters.agentIds = requestParameter(parameters, body, 'agentIds')
    parameters.message = requestParameter(parameters, body, 'message', 'userMessage')
  } else if (body.action === 'search') {
    parameters.query = parameters.query || parameters.q
  }
  const result = ActionSchema.safeParse({ action: body.action, parameters })
  if (result.success) return result
  const message =
    result.error.issues[0]?.path[0] === 'action' ? 'Unknown action' : 'Invalid action parameters'
  return { success: false as const, error: message }
}
