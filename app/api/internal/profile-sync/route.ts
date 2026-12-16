import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { hasKitchenSyncSecret } from '@/lib/security/internal-auth'
import { provisionPaUser } from '@/lib/user-provisioning'
import { formatUtcOffsetForBirthMoment } from '@/lib/astrology/birth-timezone'
import { generateAccurateHoroscope } from '@/lib/monica/horoscope-generator'
import { utcDateFromParts } from '@/lib/enhanced-astronomical-calculator'
import { getAlchemicalQuantitiesLegacy } from '@/lib/backend'
import { analyzePhiAxisIndex } from '@/lib/monica/monica-constant'
import {
  getUserNatalCharts,
  syncPrimaryNatalChartFromProfile,
} from '@/lib/services/natal-chart-storage'

export const dynamic = 'force-dynamic'

const BirthInfoPayloadSchema = z.object({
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

const BirthDataPayloadSchema = z.object({
  dateTime: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  location: z.string().min(1).max(200).optional(),
  timezone: z.string().min(1).max(120).optional(),
})

const ProfileSyncPostSchema = z
  .object({
    email: z.string().email(),
    alchmKitchenUserId: z.string().min(1).optional(),
    name: z.string().min(1).max(120).optional(),
    birthInfo: BirthInfoPayloadSchema.optional(),
    birthData: BirthDataPayloadSchema.optional(),
  })
  .refine(data => Boolean(data.birthInfo || data.birthData), {
    message: 'Either birthInfo or birthData is required',
  })

function parseTimeParts(value: unknown): { hour: number; minute: number } | null {
  if (typeof value !== 'string') return null
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim())
  if (!m) return null
  const hour = parseInt(m[1], 10)
  const minute = parseInt(m[2], 10)
  if (
    !Number.isFinite(hour) ||
    !Number.isFinite(minute) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null
  }
  return { hour, minute }
}

function extractCalendarPartsInZone(
  date: Date,
  timezone?: string
): { year: number; monthZeroBased: number; day: number } {
  if (timezone) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(date)
      const num = (t: string) => Number(parts.find(p => p.type === t)?.value ?? NaN)
      const year = num('year')
      const month = num('month')
      const day = num('day')
      if ([year, month, day].every(Number.isFinite)) {
        return { year, monthZeroBased: month - 1, day }
      }
    } catch {
      // Fallback to UTC
    }
  }
  return {
    year: date.getUTCFullYear(),
    monthZeroBased: date.getUTCMonth(),
    day: date.getUTCDate(),
  }
}

function resolveNormalizedBirthInfo(profileBirth: unknown, detailedProfile: any, charts: any[]) {
  if (profileBirth && typeof profileBirth === 'object') {
    const b = profileBirth as Record<string, any>
    if (
      typeof b.year === 'number' &&
      typeof b.month === 'number' &&
      typeof b.day === 'number' &&
      typeof b.hour === 'number' &&
      typeof b.minute === 'number'
    ) {
      const fallbackLoc =
        detailedProfile?.birthLocation && typeof detailedProfile.birthLocation === 'object'
          ? detailedProfile.birthLocation
          : charts[0]?.birthLocation
      return {
        year: b.year,
        month: b.month,
        day: b.day,
        hour: b.hour,
        minute: b.minute,
        latitude: typeof b.latitude === 'number' ? b.latitude : 0,
        longitude: typeof b.longitude === 'number' ? b.longitude : 0,
        locationName:
          (typeof b.locationName === 'string' && b.locationName.trim()) ||
          (typeof fallbackLoc?.name === 'string' && fallbackLoc.name.trim()) ||
          'Unknown',
        timezone:
          (typeof b.timezone === 'string' && b.timezone.trim()) ||
          (typeof fallbackLoc?.timezone === 'string' && fallbackLoc.timezone.trim()) ||
          undefined,
      }
    }
  }

  if (detailedProfile?.birthDate) {
    const d = new Date(detailedProfile.birthDate)
    if (!Number.isNaN(d.getTime())) {
      const loc = (detailedProfile.birthLocation || {}) as Record<string, any>
      const timezone =
        typeof loc.timezone === 'string' && loc.timezone.trim() ? loc.timezone.trim() : undefined
      const cal = extractCalendarPartsInZone(d, timezone)
      const parsedTime = parseTimeParts(detailedProfile.birthTime) ?? {
        hour: d.getUTCHours(),
        minute: d.getUTCMinutes(),
      }
      return {
        year: cal.year,
        month: cal.monthZeroBased,
        day: cal.day,
        hour: parsedTime.hour,
        minute: parsedTime.minute,
        latitude:
          typeof loc.latitude === 'number'
            ? loc.latitude
            : typeof loc.lat === 'number'
              ? loc.lat
              : 0,
        longitude:
          typeof loc.longitude === 'number'
            ? loc.longitude
            : typeof loc.lon === 'number'
              ? loc.lon
              : 0,
        locationName: typeof loc.name === 'string' && loc.name.trim() ? loc.name.trim() : 'Unknown',
        timezone,
      }
    }
  }

  const primary = charts.find(c => c.isPrimary) ?? charts[0]
  if (primary?.birthDate) {
    const d = new Date(primary.birthDate)
    if (!Number.isNaN(d.getTime())) {
      const loc = (primary.birthLocation || {}) as Record<string, any>
      const parsedTime = parseTimeParts(primary.birthTime) ?? { hour: 12, minute: 0 }
      return {
        year: d.getUTCFullYear(),
        month: d.getUTCMonth(),
        day: d.getUTCDate(),
        hour: parsedTime.hour,
        minute: parsedTime.minute,
        latitude:
          typeof loc.lat === 'number'
            ? loc.lat
            : typeof loc.latitude === 'number'
              ? loc.latitude
              : 0,
        longitude:
          typeof loc.lon === 'number'
            ? loc.lon
            : typeof loc.longitude === 'number'
              ? loc.longitude
              : 0,
        locationName: typeof loc.name === 'string' && loc.name.trim() ? loc.name.trim() : 'Unknown',
        timezone:
          typeof loc.timezone === 'string' && loc.timezone.trim() ? loc.timezone.trim() : undefined,
      }
    }
  }

  return null
}

export async function GET(req: Request) {
  if (!hasKitchenSyncSecret(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const email = new URL(req.url).searchParams.get('email')?.trim().toLowerCase()
  if (!email) {
    return NextResponse.json({ error: 'email query parameter is required' }, { status: 400 })
  }

  const user = await prisma.users.findUnique({ where: { email } })
  if (!user) {
    return NextResponse.json({ ok: true, found: false })
  }

  const [basicProfile, detailedProfile, charts] = await Promise.all([
    prisma.profiles.findUnique({ where: { userId: user.id } }),
    prisma.user_profiles.findUnique({ where: { userId: user.id } }).catch(() => null),
    getUserNatalCharts(user.id, true).catch(() => []),
  ])

  const normalized = resolveNormalizedBirthInfo(basicProfile?.birthInfo, detailedProfile, charts)
  if (!normalized) {
    return NextResponse.json({ ok: true, found: false })
  }

  const { timezone, utcDate } = formatUtcOffsetForBirthMoment({
    year: normalized.year,
    monthOneBased: normalized.month + 1,
    day: normalized.day,
    hour: normalized.hour,
    minute: normalized.minute,
    latitude: normalized.latitude,
    longitude: normalized.longitude,
    timezone: normalized.timezone,
    locationName: normalized.locationName,
  })

  const birthInfo = {
    year: normalized.year,
    month: normalized.month,
    day: normalized.day,
    hour: normalized.hour,
    minute: normalized.minute,
    latitude: normalized.latitude,
    longitude: normalized.longitude,
    locationName: normalized.locationName,
    timezone,
  }

  const dateTime = `${birthInfo.year}-${String(birthInfo.month + 1).padStart(2, '0')}-${String(birthInfo.day).padStart(2, '0')}T${String(birthInfo.hour).padStart(2, '0')}:${String(birthInfo.minute).padStart(2, '0')}`

  return NextResponse.json({
    ok: true,
    found: true,
    email,
    paUserId: user.id,
    name: basicProfile?.name ?? user.name ?? null,
    birthInfo,
    birthData: {
      dateTime,
      utcInstant: utcDate.toISOString(),
      latitude: birthInfo.latitude,
      longitude: birthInfo.longitude,
      location: birthInfo.locationName,
      timezone,
    },
  })
}

export async function POST(req: Request) {
  if (!hasKitchenSyncSecret(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const rawBody = await req.json().catch(() => null)
  const parsed = ProfileSyncPostSchema.safeParse(rawBody)
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid profile sync payload', details: parsed.error.format() },
      { status: 400 }
    )
  }

  const email = parsed.data.email.trim().toLowerCase()
  const name = parsed.data.name?.trim()

  if (email.endsWith('@agentic.alchm.kitchen')) {
    return NextResponse.json(
      { ok: false, error: 'Agentic user not provisioned via human profile sync' },
      { status: 404 }
    )
  }

  let normalizedBirth: {
    year: number
    month: number
    day: number
    hour: number
    minute: number
    latitude: number
    longitude: number
    locationName?: string
    timezone?: string
  }

  if (parsed.data.birthInfo) {
    normalizedBirth = parsed.data.birthInfo
  } else {
    const bd = parsed.data.birthData!
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(bd.dateTime)
    if (!m) {
      return NextResponse.json({ error: 'Invalid birthData.dateTime format' }, { status: 400 })
    }
    const year = parseInt(m[1], 10)
    const monthOneBased = parseInt(m[2], 10)
    const day = parseInt(m[3], 10)
    const hour = parseInt(m[4], 10)
    const minute = parseInt(m[5], 10)
    if (
      year < 1900 ||
      year > 2100 ||
      monthOneBased < 1 ||
      monthOneBased > 12 ||
      day < 1 ||
      day > 31 ||
      hour < 0 ||
      hour > 23 ||
      minute < 0 ||
      minute > 59
    ) {
      return NextResponse.json({ error: 'Out-of-range birthData.dateTime' }, { status: 400 })
    }
    normalizedBirth = {
      year,
      month: monthOneBased - 1,
      day,
      hour,
      minute,
      latitude: bd.latitude,
      longitude: bd.longitude,
      locationName: bd.location,
      timezone: bd.timezone,
    }
  }

  const { id: userId } = await prisma.$transaction(tx =>
    provisionPaUser(tx, {
      email,
      name: name ?? null,
      provider: 'alchm-kitchen-bridge',
      alchmKitchenUserId: parsed.data.alchmKitchenUserId ?? null,
    })
  )

  const { timezone: resolvedTimezone, utcDate } = formatUtcOffsetForBirthMoment({
    year: normalizedBirth.year,
    monthOneBased: normalizedBirth.month + 1,
    day: normalizedBirth.day,
    hour: normalizedBirth.hour,
    minute: normalizedBirth.minute,
    latitude: normalizedBirth.latitude,
    longitude: normalizedBirth.longitude,
    timezone: normalizedBirth.timezone,
    locationName: normalizedBirth.locationName,
  })

  const birthTimeStr = `${String(normalizedBirth.hour).padStart(2, '0')}:${String(normalizedBirth.minute).padStart(2, '0')}`
  const locationDisplayName = normalizedBirth.locationName || 'Unknown'

  const horoscope = generateAccurateHoroscope({
    year: normalizedBirth.year,
    month: normalizedBirth.month + 1,
    day: normalizedBirth.day,
    hour: normalizedBirth.hour,
    minute: normalizedBirth.minute,
    latitude: normalizedBirth.latitude,
    longitude: normalizedBirth.longitude,
    timezone: resolvedTimezone,
  })

  const alchm = await getAlchemicalQuantitiesLegacy(
    utcDate,
    normalizedBirth.latitude,
    normalizedBirth.longitude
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

  await prisma.user_profiles.upsert({
    where: { userId },
    update: {
      birthDate: utcDate,
      birthTime: birthTimeStr,
      birthLocation: {
        name: locationDisplayName,
        latitude: normalizedBirth.latitude,
        longitude: normalizedBirth.longitude,
        timezone: resolvedTimezone,
      },
      natalChart: horoscope as any,
      monicaConstant: phiAxis.value,
      dominantElement: (alchm as any)?.['Dominant Element'] || 'Fire',
    },
    create: {
      userId,
      birthDate: utcDate,
      birthTime: birthTimeStr,
      birthLocation: {
        name: locationDisplayName,
        latitude: normalizedBirth.latitude,
        longitude: normalizedBirth.longitude,
        timezone: resolvedTimezone,
      },
      natalChart: horoscope as any,
      monicaConstant: phiAxis.value,
      dominantElement: (alchm as any)?.['Dominant Element'] || 'Fire',
    },
  })

  const storedBirthInfo = {
    year: normalizedBirth.year,
    month: normalizedBirth.month,
    day: normalizedBirth.day,
    hour: normalizedBirth.hour,
    minute: normalizedBirth.minute,
    latitude: normalizedBirth.latitude,
    longitude: normalizedBirth.longitude,
    locationName: locationDisplayName,
    timezone: resolvedTimezone,
  }

  await prisma.profiles.upsert({
    where: { userId },
    update: {
      ...(name ? { name } : {}),
      birthInfo: storedBirthInfo,
    },
    create: {
      userId,
      name: name || email.split('@')[0] || 'Explorer',
      avatarUrl: null,
      birthInfo: storedBirthInfo,
    },
  })

  try {
    await syncPrimaryNatalChartFromProfile({
      userId,
      chartName: name ? `${name}'s Birth Chart` : 'My Birth Chart',
      birthDate: utcDateFromParts(
        normalizedBirth.year,
        normalizedBirth.month + 1,
        normalizedBirth.day,
        0,
        0
      ),
      birthTime: birthTimeStr,
      birthLocation: {
        name: locationDisplayName,
        lat: normalizedBirth.latitude,
        lon: normalizedBirth.longitude,
        timezone: resolvedTimezone,
      },
    })
  } catch (syncErr) {
    console.warn('[internal/profile-sync] non-fatal chart sync warning:', syncErr)
  }

  return NextResponse.json({
    ok: true,
    paUserId: userId,
    birthInfo: storedBirthInfo,
  })
}
