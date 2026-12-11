import { NextResponse } from 'next/server'
import { z } from 'zod'
import { swissEphemerisService } from '@/lib/swiss-ephemeris-service'
import { computeNatalBlueprint } from '@/lib/philosophers-stone/chart-blueprint'
import { logger } from '@/lib/structured-logger'
import { withApiErrorHandling } from '@/lib/error-handling'

// Request schema
const CalculateRequestSchema = z.object({
  birthDate: z.string().datetime(),
  latitude: z.number(),
  longitude: z.number(),
  timezone: z.string().optional(),
  agentName: z.string().optional(),
})

export async function POST(req: Request) {
  return withApiErrorHandling(
    async () => {
      const body = await req.json()
      const data = CalculateRequestSchema.parse(body)

      logger.info('Calculating Philosopher Stone consciousness', {
        system: 'philosophers-stone',
        operation: 'calculateConsciousness',
        metadata: {
          birthDate: data.birthDate,
          latitude: data.latitude,
          longitude: data.longitude,
          agentName: data.agentName,
        },
      })

      const date = new Date(data.birthDate)
      const blueprint = computeNatalBlueprint({
        year: date.getUTCFullYear(),
        month: date.getUTCMonth() + 1,
        day: date.getUTCDate(),
        hour: date.getUTCHours(),
        minute: date.getUTCMinutes(),
        latitude: data.latitude,
        longitude: data.longitude,
        ...(data.timezone ? { timezone: data.timezone } : {}),
      })

      let positions: Record<string, unknown> = blueprint.horoscope.planets ?? {}
      let ephemerisSource = blueprint.horoscope.metadata?.ephemerisSource ?? 'vsop87-approximation'
      if (process.env.NEXT_PUBLIC_EPHEMERIS_BACKEND_URL) {
        try {
          positions = await swissEphemerisService.getAllPlanetaryPositions(
            date,
            data.latitude,
            data.longitude
          )
          ephemerisSource = 'swiss-ephemeris'
        } catch {
          // Keep JPL Keplerian positions when the optional Swiss backend is unreachable.
        }
      }

      const elTotal =
        blueprint.elementalDistribution.Fire +
          blueprint.elementalDistribution.Water +
          blueprint.elementalDistribution.Air +
          blueprint.elementalDistribution.Earth || 100

      return {
        success: true,
        data: {
          positions,
          elements: {
            Fire: blueprint.elementalDistribution.Fire / elTotal,
            Water: blueprint.elementalDistribution.Water / elTotal,
            Air: blueprint.elementalDistribution.Air / elTotal,
            Earth: blueprint.elementalDistribution.Earth / elTotal,
          },
          dominantElement: blueprint.dominantElement,
          dominantModality: blueprint.dominantModality,
          monicaConstant: blueprint.thermodynamics.phiAxisIndex,
          kalchmConstant: blueprint.thermodynamics.kalchm,
          esms: blueprint.esmsTotals,
          lunarPhase: blueprint.lunarPhase,
          sacredStats: blueprint.sacredStats,
          ephemerisSource,
          agentName: data.agentName,
        },
      }
    },
    {
      system: 'philosophers-stone',
      operation: 'calculateConsciousness',
      severity: 'medium',
    }
  )
}
