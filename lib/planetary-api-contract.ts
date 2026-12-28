import { z } from 'zod'

const Finite = z.number().finite()
const Longitude = Finite.min(0).lt(360)
const Nonempty = z.string().trim().min(1)
const AlchemicalAxes = z.object({
  spirit: Finite,
  essence: Finite,
  matter: Finite,
  substance: Finite,
})
export const PlanetaryPositionSchema = z.object({
  longitude: Longitude,
  latitude: Finite.min(-90).max(90),
  distance: Finite.nonnegative(),
  speed: Finite,
})
export const PlanetaryPositionsSchema = z.record(PlanetaryPositionSchema)
export const BatchPositionsSchema = z.array(
  z.object({
    date: z.string().datetime({ offset: true }),
    planet: Nonempty,
    position: PlanetaryPositionSchema.nullable(),
  })
)
export const HouseSystemSchema = z.object({
  houses: z.array(Longitude).refine(cusps => cusps.length === 12 || cusps.length === 36),
  ascendant: Longitude,
  mc: Longitude,
})
export const ConsciousnessParametersSchema = AlchemicalAxes.extend({
  monicaConstant: Finite,
  planetaryInfluences: z.record(z.object({ element: Nonempty, strength: Finite })),
  physicsVersion: Nonempty.optional(),
})
export const AvailablePlanetsSchema = z.array(
  z.object({
    id: Nonempty,
    name: Nonempty,
    element: Nonempty,
    alchemy: AlchemicalAxes,
  })
)
const ErrorSchema = z.object({ error: z.string().optional(), detail: z.string().optional() })

export async function readPlanetaryResponse<T>(
  response: Response,
  schema: z.ZodType<T>,
  label: string
): Promise<T> {
  const body: unknown = await response.json().catch(() => null)
  const envelope = z.object({ success: z.literal(true), data: z.unknown() }).safeParse(body)
  if (response.ok && envelope.success) {
    const parsed = schema.safeParse(envelope.data.data)
    if (parsed.success) return parsed.data
  }
  const error = ErrorSchema.safeParse(body)
  const message = error.success ? error.data.error || error.data.detail : undefined
  if (message) throw new Error(message)
  if (!response.ok)
    throw new Error(`Failed to fetch ${label}: ${response.statusText || response.status}`)
  throw new Error(`Invalid ${label} response`)
}

export type PlanetaryPosition = z.infer<typeof PlanetaryPositionSchema>
export type PlanetaryPositions = z.infer<typeof PlanetaryPositionsSchema>
export type HouseSystem = z.infer<typeof HouseSystemSchema>
export type ConsciousnessParameters = z.infer<typeof ConsciousnessParametersSchema>
