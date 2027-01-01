import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import {
  ChartDateInputSchema,
  ChartTimeInputSchema,
  LatitudeInputSchema,
  LongitudeInputSchema,
} from '@/lib/astrology/request-input'
import { auth } from '@/lib/auth'
import { getPrimaryNatalChart, getUserNatalCharts } from '@/lib/services/natal-chart-storage'
import { DEMO_CARD_DATA } from '@/lib/context-card/demo-data'
import { buildContextCardDataFromChart } from '@/lib/context-card/from-natal-chart'
import { computeAnnualProfection } from '@/lib/context-card/chart-analysis'
import { getLiveSky } from '@/lib/context-card/live-sky'
import { computeTransits, DEMO_SKY, type SkySource } from '@/lib/context-card/transit-engine'
import type { ContextCardData } from '@/lib/context-card/types'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const CustomChartRequestSchema = z.object({
  chartName: z.string().trim().min(1).optional().default('Custom Chart'),
  birthDate: ChartDateInputSchema,
  birthTime: ChartTimeInputSchema,
  birthLocation: z.object({
    name: z.string().trim().min(1).optional().default('Custom Location'),
    lat: LatitudeInputSchema,
    lon: LongitudeInputSchema,
  }),
})

export async function GET(req: NextRequest) {
  try {
    let data: ContextCardData = DEMO_CARD_DATA
    let isPrimaryChart = false
    let userCharts: any[] = []
    let loc: { lat?: number; lon?: number; name?: string } | null = null

    try {
      const session = await auth()
      const userId = session?.user?.id
      if (userId) {
        const primaryChart = await getPrimaryNatalChart(userId)
        if (primaryChart) {
          data = await buildContextCardDataFromChart(
            primaryChart as Parameters<typeof buildContextCardDataFromChart>[0]
          )
          isPrimaryChart = true
          const bl = (
            primaryChart as { birthLocation?: { lat?: number; lon?: number; name?: string } }
          ).birthLocation
          if (bl && typeof bl.lat === 'number') loc = bl
        }

        const allCharts = await getUserNatalCharts(userId, true)
        userCharts = (allCharts || []).map(c => ({
          id: c.id,
          chartName: c.chartName,
          birthDate: c.birthDate,
          birthTime: c.birthTime,
          birthLocation: c.birthLocation,
          isPrimary: c.isPrimary,
        }))
      }
    } catch (chartErr) {
      console.warn('[api/context-card/generate] could not load user natal chart:', chartErr)
    }

    let sky: SkySource = DEMO_SKY
    try {
      sky = await getLiveSky(new Date(), loc?.lat, loc?.lon, loc?.name)
    } catch {
      sky = DEMO_SKY
    }

    const transits = computeTransits(data.points, sky, 16, data.houses)
    const profection = computeAnnualProfection(
      data.birth,
      sky.meta.isoTimestamp || new Date(),
      data.houses,
      data.points.filter(p => p.kind === 'planet')
    )
    data = { ...data, transits: { ...transits, profection } }

    return NextResponse.json({
      success: true,
      data,
      isPrimaryChart,
      userCharts,
      skyTimestamp: sky.meta?.isoTimestamp || sky.meta?.when || new Date().toISOString(),
    })
  } catch (error) {
    console.error('[api/context-card/generate] Error generating chart data:', error)
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to generate chart data',
        data: DEMO_CARD_DATA,
        isPrimaryChart: false,
        userCharts: [],
      },
      { status: 500 }
    )
  }
}

export async function POST(req: NextRequest) {
  try {
    const body: unknown = await req.json().catch(() => null)
    const parsed = CustomChartRequestSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: 'Valid birth date, time and coordinates are required' },
        { status: 400 }
      )
    }
    const customChart = parsed.data

    let data: ContextCardData = await buildContextCardDataFromChart(customChart)
    let sky: SkySource = DEMO_SKY
    try {
      sky = await getLiveSky(
        new Date(),
        customChart.birthLocation.lat,
        customChart.birthLocation.lon,
        customChart.birthLocation.name
      )
    } catch {
      sky = DEMO_SKY
    }

    const transits = computeTransits(data.points, sky, 16, data.houses)
    const profection = computeAnnualProfection(
      data.birth,
      sky.meta.isoTimestamp || new Date(),
      data.houses,
      data.points.filter(p => p.kind === 'planet')
    )
    data = { ...data, transits: { ...transits, profection } }

    return NextResponse.json({
      success: true,
      data,
      chart: customChart,
      skyTimestamp: sky.meta?.isoTimestamp || sky.meta?.when || new Date().toISOString(),
    })
  } catch (error) {
    console.error('[api/context-card/generate] POST error:', error)
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to calculate custom chart',
      },
      { status: 500 }
    )
  }
}
