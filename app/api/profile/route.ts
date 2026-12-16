import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { auth } from '@/lib/auth'
import { formatUtcOffsetForBirthMoment } from '@/lib/astrology/birth-timezone'
import { generateAccurateHoroscope } from '@/lib/monica/horoscope-generator'
import { utcDateFromParts } from '@/lib/enhanced-astronomical-calculator'
import { getAlchemicalQuantitiesLegacy } from '@/lib/backend'
import { analyzePhiAxisIndex } from '@/lib/monica/monica-constant'
import {
  createNatalChart,
  getUserNatalCharts,
  syncPrimaryNatalChartFromProfile,
} from '@/lib/services/natal-chart-storage'
import { pushProfileChartToKitchen } from '@/lib/wten-profile-sync'

export const revalidate = 0

const BirthDataSchema = z.object({
  year: z.number().int().min(1900).max(2100),
  month: z.number().int().min(0).max(11),
  day: z.number().int().min(1).max(31),
  hour: z.number().int().min(0).max(23),
  minute: z.number().int().min(0).max(59),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  locationName: z.string().min(1).max(200).optional(),
  timezone: z.string().min(1).max(120).optional(),
})

export async function PATCH(req: Request) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const userId = session.user.id
    const body = await req.json().catch(() => ({}))
    const rawName = typeof body?.name === 'string' ? body.name.trim() : undefined
    const name = rawName && rawName.length > 0 ? rawName : undefined
    const avatarUrl = typeof body?.avatarUrl === 'string' ? body.avatarUrl : undefined
    const rawBirthInfo = body?.birthInfo
    const sharing = body?.sharingPreferences
    const dietaryPreferences = body?.dietaryPreferences || body?.dietary_preferences
    const saveSnapshotToCharts = body?.saveSnapshotToCharts === true
    const snapshotChartName =
      typeof body?.snapshotChartName === 'string' && body.snapshotChartName.trim()
        ? body.snapshotChartName.trim()
        : undefined

    if (!rawBirthInfo) {
      return NextResponse.json({ error: 'Missing birthInfo' }, { status: 400 })
    }

    const parsedBirth = BirthDataSchema.safeParse(rawBirthInfo)
    if (!parsedBirth.success) {
      return NextResponse.json(
        { error: 'Invalid birthInfo', details: parsedBirth.error.format() },
        { status: 400 }
      )
    }

    const birthInfo = parsedBirth.data

    // `birthInfo.month` is 0-based here (schema above: min(0).max(11));
    // formatUtcOffsetForBirthMoment and generateAccurateHoroscope take a 1-based month.
    const { timezone: resolvedTimezone, utcDate } = formatUtcOffsetForBirthMoment({
      year: birthInfo.year,
      monthOneBased: birthInfo.month + 1,
      day: birthInfo.day,
      hour: birthInfo.hour,
      minute: birthInfo.minute,
      latitude: birthInfo.latitude,
      longitude: birthInfo.longitude,
      timezone: birthInfo.timezone,
      locationName: birthInfo.locationName,
    })

    const birthTimeStr = `${String(birthInfo.hour).padStart(2, '0')}:${String(birthInfo.minute).padStart(2, '0')}`
    const locationDisplayName = birthInfo.locationName || 'Unknown'

    // Generate natal chart and alchemical metrics using DST-aware IANA timezone
    const horoscope = generateAccurateHoroscope({
      year: birthInfo.year,
      month: birthInfo.month + 1,
      day: birthInfo.day,
      hour: birthInfo.hour,
      minute: birthInfo.minute,
      latitude: birthInfo.latitude,
      longitude: birthInfo.longitude,
      timezone: resolvedTimezone,
    })

    const alchm = await getAlchemicalQuantitiesLegacy(
      utcDate,
      birthInfo.latitude,
      birthInfo.longitude
    )

    const spirit = alchm?.['Alchemy Effects']?.['Total Spirit'] || 0
    const essence = alchm?.['Alchemy Effects']?.['Total Essence'] || 0
    const matter = alchm?.['Alchemy Effects']?.['Total Matter'] || 0
    const substance = alchm?.['Alchemy Effects']?.['Total Substance'] || 0

    const phiAxis = analyzePhiAxisIndex({
      spirit,
      essence,
      matter,
      substance,
      Heat: alchm?.Heat || 0,
      Entropy: alchm?.Entropy || 0,
      Reactivity: alchm?.Reactivity || 0,
      Energy: alchm?.Energy || 0,
    })

    const profile = await prisma.user_profiles.upsert({
      where: { userId },
      update: {
        birthDate: utcDate,
        birthTime: birthTimeStr,
        birthLocation: {
          name: locationDisplayName,
          latitude: birthInfo.latitude,
          longitude: birthInfo.longitude,
          timezone: resolvedTimezone,
        },
        natalChart: horoscope as any,
        // COLUMN NAME MISMATCH: the `monicaConstant` column on user_profiles receives the
        // Phi Axis Index (phi-weighted ratio of the alchemical axes), NOT the thermodynamic
        // Monica from lib/thermodynamics/kalchm.ts. The column rename needs a migration and
        // is deliberately out of scope here — see the NOT NULL monicaConstant/kalchmConstant
        // migration plan in docs/ and the warning in CLAUDE.md.
        monicaConstant: phiAxis.value,
        dominantElement: (alchm as any)?.['Dominant Element'] || 'Fire',
        ...(typeof sharing?.allowPublicAgents === 'boolean'
          ? { allowPublicAgents: sharing.allowPublicAgents }
          : {}),
        ...(typeof sharing?.shareChartWithAgents === 'boolean'
          ? { shareChartWithAgents: sharing.shareChartWithAgents }
          : {}),
        ...(dietaryPreferences ? { dietaryPreferences } : {}),
      },
      create: {
        userId,
        birthDate: utcDate,
        birthTime: birthTimeStr,
        birthLocation: {
          name: locationDisplayName,
          latitude: birthInfo.latitude,
          longitude: birthInfo.longitude,
          timezone: resolvedTimezone,
        },
        natalChart: horoscope as any,
        // COLUMN NAME MISMATCH: see the note on the `update` branch above — this column
        // stores the Phi Axis Index, not the thermodynamic Monica.
        monicaConstant: phiAxis.value,
        dominantElement: (alchm as any)?.['Dominant Element'] || 'Fire',
        dietaryPreferences: dietaryPreferences || null,
      },
    })

    const storedBirthInfo = {
      year: birthInfo.year,
      month: birthInfo.month,
      day: birthInfo.day,
      hour: birthInfo.hour,
      minute: birthInfo.minute,
      latitude: birthInfo.latitude,
      longitude: birthInfo.longitude,
      locationName: locationDisplayName,
      timezone: resolvedTimezone,
    }

    await prisma.profiles.upsert({
      where: { userId },
      update: {
        ...(name ? { name } : {}),
        ...(avatarUrl ? { avatarUrl } : {}),
        birthInfo: storedBirthInfo,
      },
      create: {
        userId,
        name: name || session.user.name || 'Explorer',
        avatarUrl: avatarUrl || null,
        birthInfo: storedBirthInfo,
      },
    })

    const chartCalendarDate = utcDateFromParts(
      birthInfo.year,
      birthInfo.month + 1,
      birthInfo.day,
      0,
      0
    )
    const chartLocation = {
      name: locationDisplayName,
      lat: birthInfo.latitude,
      lon: birthInfo.longitude,
      timezone: resolvedTimezone,
    }

    let syncedChart = null
    try {
      syncedChart = await syncPrimaryNatalChartFromProfile({
        userId,
        chartName: name ? `${name}'s Birth Chart` : 'My Birth Chart',
        birthDate: chartCalendarDate,
        birthTime: birthTimeStr,
        birthLocation: chartLocation,
      })
      if (saveSnapshotToCharts) {
        await createNatalChart({
          userId,
          chartName:
            snapshotChartName ||
            `${locationDisplayName.split(',')[0]} (${birthInfo.year}-${String(birthInfo.month + 1).padStart(2, '0')}-${String(birthInfo.day).padStart(2, '0')})`,
          birthDate: chartCalendarDate,
          birthTime: birthTimeStr,
          birthLocation: chartLocation,
        })
      }
    } catch (syncErr) {
      console.warn('[api/profile] non-fatal chart sync warning:', syncErr)
    }

    let userEmail = session.user.email ?? null
    if (!userEmail && typeof prisma.users?.findUnique === 'function') {
      const dbUser = await prisma.users
        .findUnique({ where: { id: userId }, select: { email: true } })
        .catch(() => null)
      userEmail = dbUser?.email ?? null
    }
    const kitchenSync = await pushProfileChartToKitchen({
      userId,
      email: userEmail,
      name: name ?? session.user.name ?? null,
      birthInfo: storedBirthInfo,
      utcDate,
    }).catch(() => ({ synced: false }))

    return NextResponse.json({
      profile,
      chart: syncedChart,
      birthInfo: storedBirthInfo,
      kitchenSync,
      calculations: {
        // Response key kept for API compatibility; the payload is the Phi Axis Index
        // analysis, not the thermodynamic Monica (lib/thermodynamics/kalchm.ts).
        monicaConstant: phiAxis,
        alchemy: {
          spirit,
          essence,
          matter,
          substance,
          dominantElement: (alchm as any)?.['Dominant Element'] || 'Fire',
        },
      },
    })
  } catch (e: any) {
    console.error('Profile update error:', e)
    return NextResponse.json(
      { error: 'Failed to update profile', details: e?.message || String(e) },
      { status: 500 }
    )
  }
}

export async function GET() {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const [basicProfile, detailedProfile, charts] = await Promise.all([
      prisma.profiles.findUnique({ where: { userId: session.user.id } }),
      prisma.user_profiles.findUnique({ where: { userId: session.user.id } }),
      getUserNatalCharts(session.user.id, true).catch(() => []),
    ])

    return NextResponse.json({
      profile: detailedProfile,
      presentation: basicProfile,
      charts,
    })
  } catch (e: any) {
    return NextResponse.json(
      { error: 'Failed to load profile', details: e?.message || String(e) },
      { status: 500 }
    )
  }
}
