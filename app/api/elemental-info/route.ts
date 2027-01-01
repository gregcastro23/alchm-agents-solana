import { NextResponse } from 'next/server'
import { z } from 'zod'
import { ZodiacSignSchema } from '@/lib/astrology/chart-contract'
import {
  ChartDateInputSchema,
  ChartTimeInputSchema,
  LatitudeInputSchema,
  LongitudeInputSchema,
} from '@/lib/astrology/request-input'
import { alchemize, createElementObject, getElementRanking } from '@/lib/alchemizer'
import {
  getSignElement,
  getPlanetaryElement,
  calculateElementalAffinity,
} from '@/lib/astrological-data'
import { getCurrentPlanetaryPositions } from '@/lib/calculate-transits'
import { performanceCache, createRequestHash } from '@/lib/performance-cache'

// Prevent caching - we always want fresh calculations
export const dynamic = 'force-dynamic'
export const revalidate = 0

const LocationSchema = z
  .object({
    lat: LatitudeInputSchema.optional(),
    lon: LongitudeInputSchema.optional(),
    latitude: LatitudeInputSchema.optional(),
    longitude: LongitudeInputSchema.optional(),
    name: z.string().optional(),
  })
  .transform((location, ctx) => {
    const lat = location.lat ?? location.latitude
    const lon = location.lon ?? location.longitude
    if (
      lat === undefined ||
      lon === undefined ||
      (location.lat !== undefined &&
        location.latitude !== undefined &&
        location.lat !== location.latitude) ||
      (location.lon !== undefined &&
        location.longitude !== undefined &&
        location.lon !== location.longitude)
    ) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid or conflicting coordinates' })
      return z.NEVER
    }
    return { lat, lon, name: location.name }
  })
const BirthRequestSchema = z.object({
  date: ChartDateInputSchema,
  time: ChartTimeInputSchema,
  location: LocationSchema,
})
const PlanetSignsSchema = z
  .object({
    sunSign: ZodiacSignSchema.optional(),
    moonSign: ZodiacSignSchema.optional(),
    mercurySign: ZodiacSignSchema.optional(),
    venusSign: ZodiacSignSchema.optional(),
    marsSign: ZodiacSignSchema.optional(),
    jupiterSign: ZodiacSignSchema.optional(),
    saturnSign: ZodiacSignSchema.optional(),
    uranusSign: ZodiacSignSchema.optional(),
    neptuneSign: ZodiacSignSchema.optional(),
    plutoSign: ZodiacSignSchema.optional(),
    ascendantSign: z
      .union([ZodiacSignSchema, z.literal('')])
      .nullish()
      .transform(value => value || undefined),
  })
  .strict()
const ElementalRequestSchema = z.object({
  birthInfo: BirthRequestSchema.nullish(),
  planets: PlanetSignsSchema.nullish(),
})
const PLANET_CONFIG = [
  { label: 'Sun', key: 'sunSign', domicile: 'Leo', house: '10' },
  { label: 'Moon', key: 'moonSign', domicile: 'Cancer', house: '9' },
  { label: 'Mercury', key: 'mercurySign', domicile: 'Virgo', house: '11' },
  { label: 'Venus', key: 'venusSign', domicile: 'Libra', house: '12' },
  { label: 'Mars', key: 'marsSign', domicile: 'Aries', house: '7' },
  { label: 'Jupiter', key: 'jupiterSign', domicile: 'Sagittarius', house: '4' },
  { label: 'Saturn', key: 'saturnSign', domicile: 'Capricorn', house: '5' },
  { label: 'Uranus', key: 'uranusSign', domicile: 'Aquarius', house: '6' },
  { label: 'Neptune', key: 'neptuneSign', domicile: 'Pisces', house: '7' },
  { label: 'Pluto', key: 'plutoSign', domicile: 'Scorpio', house: '2' },
] as const

export async function POST(req: Request) {
  try {
    let body: unknown
    try {
      const raw = await req.text()
      body = raw.trim() ? JSON.parse(raw) : {}
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON request' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    const parsed = ElementalRequestSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid elemental chart request' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    const birthInfo = parsed.data.birthInfo ?? {
      date: new Date().toISOString().slice(0, 10),
      time: '12:00',
      location: { lat: 0, lon: 0, name: 'Equator' },
    }
    const planets = parsed.data.planets ?? undefined

    // Create a hash of the request for caching
    const requestHash = createRequestHash({ birthInfo, planets })

    // Check cache first
    const cachedResult = performanceCache.getElementalData(requestHash)
    if (cachedResult) {
      return NextResponse.json(cachedResult, {
        headers: {
          'Cache-Control': 'public, max-age=60, s-maxage=60',
        },
      })
    }

    const [hour, minute] = birthInfo.time.split(':').map(Number)
    const isDiurnal = hour >= 6 && hour < 18
    // A supplied sign chart is always intentional, even when its first three
    // entries match the old sample. Only omitted signs select the live sky.
    const livePositions = planets
      ? null
      : getCurrentPlanetaryPositions(new Date(), { requireComplete: true })
    const defaultedPlanetSigns: string[] = []
    const celestialBodies = PLANET_CONFIG.map(({ label, key, domicile, house }) => {
      const supplied = planets?.[key]
      if (planets && supplied === undefined) defaultedPlanetSigns.push(label)
      const sign = planets ? (supplied ?? domicile) : livePositions?.[label]?.sign
      const validated = ZodiacSignSchema.safeParse(sign)
      if (!validated.success) throw new Error(`Planetary sign unavailable: ${label}`)
      return { label, Sign: { label: validated.data }, House: { label: house } }
    })

    const ascendantSign = planets?.ascendantSign
    const ascendant = ascendantSign
      ? { label: 'Ascendant', Sign: { label: ascendantSign }, House: { label: '1' } }
      : undefined
    const allBodies = ascendant ? [...celestialBodies, ascendant] : celestialBodies

    // Create a horoscope object with the appropriate celestial bodies
    const horoscope = {
      tropical: {
        ...(ascendant ? { Ascendant: { Sign: ascendant.Sign } } : {}),
        CelestialBodies: {
          all: allBodies,
          sun: { ChartPosition: { Ecliptic: { ArcDegreesFormatted30: '15°' } } },
          moon: { ChartPosition: { Ecliptic: { ArcDegreesFormatted30: '10°' } } },
          mercury: { ChartPosition: { Ecliptic: { ArcDegreesFormatted30: '5°' } } },
          venus: { ChartPosition: { Ecliptic: { ArcDegreesFormatted30: '20°' } } },
          mars: { ChartPosition: { Ecliptic: { ArcDegreesFormatted30: '25°' } } },
          jupiter: { ChartPosition: { Ecliptic: { ArcDegreesFormatted30: '12°' } } },
          saturn: { ChartPosition: { Ecliptic: { ArcDegreesFormatted30: '8°' } } },
          uranus: { ChartPosition: { Ecliptic: { ArcDegreesFormatted30: '17°' } } },
          neptune: { ChartPosition: { Ecliptic: { ArcDegreesFormatted30: '23°' } } },
          pluto: { ChartPosition: { Ecliptic: { ArcDegreesFormatted30: '3°' } } },
        },
        Aspects: {
          points: {
            sun: [
              { aspectKey: 'conjunction', point1Label: 'Sun', point2Label: 'Mercury' },
              { aspectKey: 'trine', point1Label: 'Sun', point2Label: 'Mars' },
            ],
            moon: [{ aspectKey: 'square', point1Label: 'Moon', point2Label: 'Venus' }],
            // More aspects would be defined here
          },
        },
      },
    }

    // Process birthInfo for alchemizer
    const date = new Date(birthInfo.date)
    const birthInfoForAlchemizer = {
      ...birthInfo,
      year: date.getUTCFullYear(),
      month: date.getUTCMonth() + 1,
      day: date.getUTCDate(),
      hour,
      minute,
      // The alchemizer caches by birth info, so bind it to the signs too.
      planetSigns: allBodies.map(body => [body.label, body.Sign.label]),
    }

    // Call the alchemizer
    const alchemicalInfo = alchemize(birthInfoForAlchemizer, horoscope)

    // Calculate elemental totals
    const elementalTotals = createElementObject()

    // Process planetary positions to get element totals
    horoscope.tropical.CelestialBodies.all.forEach(celestialBody => {
      const planet = celestialBody.label
      const sign = celestialBody.Sign.label
      const element = getSignElement(sign)
      elementalTotals[element] += 1

      // Calculate elemental affinity for each planet
      const planetElement = getPlanetaryElement(planet, isDiurnal)
      const affinity = calculateElementalAffinity(planet, sign, isDiurnal)

      // Apply affinity to boost the element's strength
      elementalTotals[element] += affinity - 0.5 // Add bonus for high affinity
    })

    // Determine dominant element
    const dominantElement = getElementRanking(elementalTotals)[1]

    // Get the values from alchemizer result (if available) or use calculated values
    const sunSign =
      alchemicalInfo['Sun Sign'] || horoscope.tropical.CelestialBodies.all[0].Sign.label
    const chartRuler = alchemicalInfo['Chart Ruler'] || 'Unknown'
    const heat = alchemicalInfo['Heat'] || 0
    const entropy = alchemicalInfo['Entropy'] || 0
    const reactivity = alchemicalInfo['Reactivity'] || 0
    const energy = alchemicalInfo['Energy'] || 0

    // Calculate A-Number from Alchemy Effects
    const spirit = alchemicalInfo['Alchemy Effects']?.['Total Spirit'] || 0
    const essence = alchemicalInfo['Alchemy Effects']?.['Total Essence'] || 0
    const matter = alchemicalInfo['Alchemy Effects']?.['Total Matter'] || 0
    const substance = alchemicalInfo['Alchemy Effects']?.['Total Substance'] || 0
    const aNumber = spirit + essence + matter + substance

    // Prepare the result
    const result = {
      elementalTotals,
      positionSource: planets ? 'supplied-signs' : 'local-current-approximation',
      defaultedPlanetSigns,
      dominantElement,
      alchemicalInfo: {
        sunSign,
        chartRuler,
        heat,
        entropy,
        reactivity,
        energy,
        aNumber,
        alchemicalProperties: {
          spirit,
          essence,
          matter,
          substance,
        },
      },
      isDiurnal,
      planetaryElements: horoscope.tropical.CelestialBodies.all.map(body => ({
        planet: body.label,
        sign: body.Sign.label,
        signElement: getSignElement(body.Sign.label),
        planetElement: getPlanetaryElement(body.label, isDiurnal),
        affinity: Math.round(
          calculateElementalAffinity(body.label, body.Sign.label, isDiurnal) * 100
        ),
      })),
    }

    // Cache the result
    performanceCache.setElementalData(requestHash, result)

    // Return the elemental information
    return NextResponse.json(result, {
      headers: {
        'Cache-Control': 'public, max-age=60, s-maxage=60',
      },
    })
  } catch (error) {
    console.error('Error in elemental info calculation:', error)
    return NextResponse.json(
      {
        error: 'Failed to calculate elemental information',
        message: error instanceof Error ? error.message : String(error),
        stack:
          process.env.NODE_ENV === 'development'
            ? error instanceof Error
              ? error.stack
              : undefined
            : undefined,
      },
      {
        status: 500,
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    )
  }
}
