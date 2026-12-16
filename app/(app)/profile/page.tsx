import Link from 'next/link'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/db'
import ProfileOnboardingForm from '@/components/profile/onboarding-form'
import { calculatePhiAxisIndex } from '@/lib/monica/monica-constant-validator'
import { backend } from '@/lib/backend'
import { getSunSign, getZodiacTheme, type ZodiacSign } from '@/lib/zodiac-utils'
import { fetchRenderSupplementalData } from '@/lib/agents/render-supplemental'
import { getProfileYieldState, type ProfileYieldState } from '@/lib/profile-yield'
import { ProfileYieldPanel } from '@/components/profile/ProfileYieldPanel'
import { QuickChartAttachmentGenerator } from '@/components/landing/quick-chart-attachment-generator'
import { AlchmVesselWidget } from '@/components/AlchmVesselWidget'
import { MeClient, type SavedProfileChartSummary } from '../me/MeClient'
import { DesktopLinkBridge } from '@/components/auth/DesktopLinkBridge'
import {
  computeMeanLunarNodes,
  formatUtcOffsetForBirthMoment,
  inferIanaTimezone,
} from '@/lib/astrology/birth-timezone'
import {
  computeNatalBlueprint,
  type NatalBlueprint,
} from '@/lib/philosophers-stone/chart-blueprint'
import { getUserNatalCharts } from '@/lib/services/natal-chart-storage'
import '../me/me.css'

export const dynamic = 'force-dynamic'

const RENDER_SUPPLEMENTAL_TIMEOUT_MS = 3500

interface NormalizedProfileBirthInfo {
  year: number
  month: number // 0-based (0 = Jan, 11 = Dec)
  day: number
  hour: number
  minute: number
  latitude: number
  longitude: number
  locationName?: string
  timezone?: string
}

function parseTimeParts(value: unknown): { hour: number; minute: number } | null {
  if (typeof value !== 'string') return null
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim())
  if (!match) return null
  const hour = parseInt(match[1], 10)
  const minute = parseInt(match[2], 10)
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
      // Fall back to UTC parts below
    }
  }
  return {
    year: date.getUTCFullYear(),
    monthZeroBased: date.getUTCMonth(),
    day: date.getUTCDate(),
  }
}

function resolveBirthInfoFromSources(
  profileBirth: unknown,
  detailedProfile: any,
  savedCharts: any[]
): NormalizedProfileBirthInfo | null {
  if (profileBirth && typeof profileBirth === 'object') {
    const b = profileBirth as Record<string, any>
    if (
      typeof b.year === 'number' &&
      typeof b.month === 'number' &&
      typeof b.day === 'number' &&
      typeof b.hour === 'number' &&
      typeof b.minute === 'number'
    ) {
      const lat = typeof b.latitude === 'number' ? b.latitude : 0
      const lon = typeof b.longitude === 'number' ? b.longitude : 0
      const fallbackLoc =
        detailedProfile?.birthLocation && typeof detailedProfile.birthLocation === 'object'
          ? detailedProfile.birthLocation
          : savedCharts[0]?.birthLocation
      const locationName =
        (typeof b.locationName === 'string' && b.locationName.trim()) ||
        (typeof fallbackLoc?.name === 'string' && fallbackLoc.name.trim()) ||
        undefined
      const timezone =
        (typeof b.timezone === 'string' && b.timezone.trim()) ||
        (typeof fallbackLoc?.timezone === 'string' && fallbackLoc.timezone.trim()) ||
        undefined

      return {
        year: b.year,
        month: b.month,
        day: b.day,
        hour: b.hour,
        minute: b.minute,
        latitude: lat,
        longitude: lon,
        ...(locationName ? { locationName } : {}),
        ...(timezone ? { timezone } : {}),
      }
    }
  }

  if (detailedProfile?.birthDate) {
    const d = new Date(detailedProfile.birthDate)
    if (!Number.isNaN(d.getTime())) {
      const loc = (detailedProfile.birthLocation || {}) as Record<string, any>
      const lat =
        typeof loc.latitude === 'number' ? loc.latitude : typeof loc.lat === 'number' ? loc.lat : 0
      const lon =
        typeof loc.longitude === 'number'
          ? loc.longitude
          : typeof loc.lon === 'number'
            ? loc.lon
            : 0
      const timezone =
        typeof loc.timezone === 'string' && loc.timezone.trim() ? loc.timezone.trim() : undefined
      const cal = extractCalendarPartsInZone(d, timezone)
      const parsedTime = parseTimeParts(detailedProfile.birthTime) ?? {
        hour: d.getUTCHours(),
        minute: d.getUTCMinutes(),
      }
      const locationName =
        typeof loc.name === 'string' && loc.name.trim() ? loc.name.trim() : undefined
      return {
        year: cal.year,
        month: cal.monthZeroBased,
        day: cal.day,
        hour: parsedTime.hour,
        minute: parsedTime.minute,
        latitude: lat,
        longitude: lon,
        ...(locationName ? { locationName } : {}),
        ...(timezone ? { timezone } : {}),
      }
    }
  }

  const primaryChart = savedCharts.find(c => c.isPrimary) ?? savedCharts[0]
  if (primaryChart?.birthDate) {
    const d = new Date(primaryChart.birthDate)
    if (!Number.isNaN(d.getTime())) {
      const loc = (primaryChart.birthLocation || {}) as Record<string, any>
      const lat =
        typeof loc.lat === 'number' ? loc.lat : typeof loc.latitude === 'number' ? loc.latitude : 0
      const lon =
        typeof loc.lon === 'number'
          ? loc.lon
          : typeof loc.longitude === 'number'
            ? loc.longitude
            : 0
      const parsedTime = parseTimeParts(primaryChart.birthTime) ?? { hour: 12, minute: 0 }
      const locationName =
        typeof loc.name === 'string' && loc.name.trim() ? loc.name.trim() : undefined
      const timezone =
        typeof loc.timezone === 'string' && loc.timezone.trim() ? loc.timezone.trim() : undefined
      return {
        year: d.getUTCFullYear(),
        month: d.getUTCMonth(),
        day: d.getUTCDate(),
        hour: parsedTime.hour,
        minute: parsedTime.minute,
        latitude: lat,
        longitude: lon,
        ...(locationName ? { locationName } : {}),
        ...(timezone ? { timezone } : {}),
      }
    }
  }

  return null
}

async function fetchSupplementalWithTimeout(birthInfoInput: {
  name: string
  year: number
  month: number
  day: number
  hour: number
  minute: number
  latitude: number
  longitude: number
}) {
  try {
    return await Promise.race([
      fetchRenderSupplementalData(birthInfoInput as any),
      new Promise<null>(resolve => setTimeout(() => resolve(null), RENDER_SUPPLEMENTAL_TIMEOUT_MS)),
    ])
  } catch (e) {
    console.error('Error fetching Render supplemental data:', e)
    return null
  }
}

export default async function ProfilePage({
  searchParams,
}: {
  searchParams?: Promise<{ desktopLink?: string }>
}) {
  const session = await auth()
  const shouldLinkDesktop = (await searchParams)?.desktopLink === 'true'

  // Guest view.
  if (!session?.user?.id) {
    return (
      <div className="me-page">
        <div className="me-starfield" />
        <div className="me-guest-cta">
          <div className="me-guest-card">
            <div style={{ fontSize: '3rem', marginBottom: '0.5rem' }}>✨</div>
            <h1>Begin Your Cosmic Journey</h1>
            <p>
              Create an account to unlock your personalized astrological profile, save conversations
              with AI agents, and track your consciousness evolution.
            </p>
            <ul className="feature-list">
              <li>
                <span className="icon">♈</span> Personalized natal chart analysis
              </li>
              <li>
                <span className="icon">🤖</span> Saved history with 50+ AI agents
              </li>
              <li>
                <span className="icon">🔮</span> Tarot, runes, and alchemical synthesis
              </li>
              <li>
                <span className="icon">📈</span> Consciousness evolution tracking
              </li>
            </ul>
            <div className="me-guest-buttons">
              <Link href="/auth/signup" className="btn-primary">
                Create Account
              </Link>
              <Link
                href={
                  shouldLinkDesktop
                    ? '/auth/signin?callbackUrl=%2Fprofile%3FdesktopLink%3Dtrue'
                    : '/auth/signin?callbackUrl=/profile'
                }
                className="btn-secondary"
              >
                Sign In
              </Link>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const userId = session.user.id
  const [profile, detailedProfile, rawSavedCharts, wallet] = await Promise.all([
    prisma.profiles.findUnique({ where: { userId } }),
    prisma.user_profiles.findUnique({ where: { userId } }).catch(() => null),
    getUserNatalCharts(userId, true).catch(() => []),
    getProfileYieldState(userId).catch((error): ProfileYieldState | null => {
      console.error('Profile wallet load error:', error)
      return null
    }),
  ])

  const resolvedBirth = resolveBirthInfoFromSources(
    profile?.birthInfo,
    detailedProfile,
    rawSavedCharts
  )

  if (!resolvedBirth) {
    return (
      <>
        {shouldLinkDesktop ? <DesktopLinkBridge /> : null}
        <div className="me-page">
          <div className="me-starfield" />
          <div style={{ maxWidth: '36rem', margin: '3rem auto', padding: '0 1rem' }}>
            <div className="me-glass-card" style={{ textAlign: 'center', marginBottom: '2rem' }}>
              <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>🌟</div>
              <h1
                style={{
                  fontSize: '1.75rem',
                  fontWeight: 800,
                  color: '#fff',
                  marginBottom: '0.5rem',
                }}
              >
                Welcome, {session.user.name || 'Explorer'}
              </h1>
              <p style={{ color: 'rgba(255,255,255,0.55)', fontSize: '0.95rem' }}>
                Let&apos;s personalize your Alchm experience with your birth details.
              </p>
            </div>
            <ProfileYieldPanel initialWallet={wallet} />
            <AlchmVesselWidget />
            <ProfileOnboardingForm />
            <div className="mt-8">
              <QuickChartAttachmentGenerator />
            </div>
          </div>
        </div>
      </>
    )
  }

  const resolvedTimezone = inferIanaTimezone({
    latitude: resolvedBirth.latitude,
    longitude: resolvedBirth.longitude,
    displayName: resolvedBirth.locationName,
    timezone: resolvedBirth.timezone,
  })

  const { utcDate, offsetLabel } = formatUtcOffsetForBirthMoment({
    year: resolvedBirth.year,
    monthOneBased: resolvedBirth.month + 1,
    day: resolvedBirth.day,
    hour: resolvedBirth.hour,
    minute: resolvedBirth.minute,
    latitude: resolvedBirth.latitude,
    longitude: resolvedBirth.longitude,
    timezone: resolvedTimezone,
    locationName: resolvedBirth.locationName,
  })

  let natalBlueprint: NatalBlueprint | null = null
  let computationError: string | null = null

  try {
    natalBlueprint = computeNatalBlueprint({
      year: resolvedBirth.year,
      month: resolvedBirth.month + 1,
      day: resolvedBirth.day,
      hour: resolvedBirth.hour,
      minute: resolvedBirth.minute,
      latitude: resolvedBirth.latitude,
      longitude: resolvedBirth.longitude,
      timezone: resolvedTimezone,
    })
  } catch (err: any) {
    console.error('Natal blueprint computation error:', err)
    computationError = err?.message || 'Failed to compute natal blueprint'
  }

  const lunarNodes = computeMeanLunarNodes(utcDate)

  let alchm: any = {}
  const [rawAlchemizeResult, renderSupplemental] = await Promise.all([
    backend.alchemy
      .alchemize(utcDate, resolvedBirth.latitude, resolvedBirth.longitude)
      .catch((error: any) => {
        console.warn(
          'Backend alchemize unavailable; using in-process blueprint:',
          error?.message || error
        )
        return null
      }),
    fetchSupplementalWithTimeout({
      name: profile?.name || session.user.name || 'Subject',
      year: resolvedBirth.year,
      month: resolvedBirth.month,
      day: resolvedBirth.day,
      hour: utcDate.getUTCHours(),
      minute: utcDate.getUTCMinutes(),
      latitude: resolvedBirth.latitude,
      longitude: resolvedBirth.longitude,
    }),
  ])

  if (rawAlchemizeResult) {
    alchm = {
      'Alchemy Effects': {
        'Total Spirit': rawAlchemizeResult.esms?.Spirit ?? natalBlueprint?.esmsTotals.spirit ?? 0,
        'Total Essence':
          rawAlchemizeResult.esms?.Essence ?? natalBlueprint?.esmsTotals.essence ?? 0,
        'Total Matter': rawAlchemizeResult.esms?.Matter ?? natalBlueprint?.esmsTotals.matter ?? 0,
        'Total Substance':
          rawAlchemizeResult.esms?.Substance ?? natalBlueprint?.esmsTotals.substance ?? 0,
      },
      'Total Effect Value': {
        Fire:
          rawAlchemizeResult.elementalProperties?.Fire ??
          natalBlueprint?.elementalDistribution.Fire ??
          0,
        Water:
          rawAlchemizeResult.elementalProperties?.Water ??
          natalBlueprint?.elementalDistribution.Water ??
          0,
        Air:
          rawAlchemizeResult.elementalProperties?.Air ??
          natalBlueprint?.elementalDistribution.Air ??
          0,
        Earth:
          rawAlchemizeResult.elementalProperties?.Earth ??
          natalBlueprint?.elementalDistribution.Earth ??
          0,
      },
      'Dominant Element':
        rawAlchemizeResult.dominantElement ?? natalBlueprint?.dominantElement ?? 'Fire',
      'Dominant Modality':
        rawAlchemizeResult.dominantModality ?? natalBlueprint?.dominantModality ?? 'Cardinal',
      Heat:
        rawAlchemizeResult.thermodynamicProperties?.Heat ??
        natalBlueprint?.thermodynamics.heat ??
        0,
      Entropy:
        rawAlchemizeResult.thermodynamicProperties?.Entropy ??
        natalBlueprint?.thermodynamics.entropy ??
        0,
      Reactivity:
        rawAlchemizeResult.thermodynamicProperties?.Reactivity ??
        natalBlueprint?.thermodynamics.reactivity ??
        0,
      Energy:
        rawAlchemizeResult.thermodynamicProperties?.Energy ??
        natalBlueprint?.thermodynamics.gregsEnergy ??
        0,
    }
  } else if (natalBlueprint) {
    alchm = {
      'Alchemy Effects': natalBlueprint.alchemicalEffects,
      'Total Effect Value': natalBlueprint.elementalDistribution,
      'Dominant Element': natalBlueprint.dominantElement,
      'Dominant Modality': natalBlueprint.dominantModality,
      Heat: natalBlueprint.thermodynamics.heat,
      Entropy: natalBlueprint.thermodynamics.entropy,
      Reactivity: natalBlueprint.thermodynamics.reactivity,
      Energy: natalBlueprint.thermodynamics.gregsEnergy,
    }
  } else {
    alchm = {
      'Alchemy Effects': {
        'Total Spirit': 0,
        'Total Essence': 0,
        'Total Matter': 0,
        'Total Substance': 0,
      },
      'Total Effect Value': {
        Fire: 0,
        Water: 0,
        Air: 0,
        Earth: 0,
      },
      'Dominant Element': 'Fire',
      'Dominant Modality': 'Cardinal',
      Heat: 0,
      Entropy: 0,
      Reactivity: 0,
      Energy: 0,
    }
  }

  const spirit = Number(alchm?.['Alchemy Effects']?.['Total Spirit'] || 0)
  const essence = Number(alchm?.['Alchemy Effects']?.['Total Essence'] || 0)
  const matter = Number(alchm?.['Alchemy Effects']?.['Total Matter'] || 0)
  const substance = Number(alchm?.['Alchemy Effects']?.['Total Substance'] || 0)

  const fire = Number(alchm?.['Total Effect Value']?.['Fire'] || 0)
  const water = Number(alchm?.['Total Effect Value']?.['Water'] || 0)
  const air = Number(alchm?.['Total Effect Value']?.['Air'] || 0)
  const earth = Number(alchm?.['Total Effect Value']?.['Earth'] || 0)

  const Heat = Number(alchm?.['Heat'] || 0)
  const Entropy = Number(alchm?.['Entropy'] || 0)
  const Reactivity = Number(alchm?.['Reactivity'] || 0)
  const EnergyValue = Number(alchm?.['Energy'] || 0)

  // Prop name kept for the MeClient contract; the value is the Phi Axis Index, not the
  // thermodynamic Monica (lib/thermodynamics/kalchm.ts).
  const monicaConstant = calculatePhiAxisIndex(
    spirit,
    essence,
    matter,
    substance,
    fire,
    water,
    air,
    earth
  )
  const dominantElement = String(alchm?.['Dominant Element'] || 'Fire')
  const modality = String(alchm?.['Dominant Modality'] || '')

  const sunSign = ((natalBlueprint?.sunSign as ZodiacSign | undefined) ||
    getSunSign(resolvedBirth.month, resolvedBirth.day)) as ZodiacSign
  const zodiacTheme = getZodiacTheme(sunSign)

  const savedChartSummaries: SavedProfileChartSummary[] = rawSavedCharts.map(chart => {
    const loc = (chart.birthLocation || {}) as Record<string, any>
    return {
      id: String(chart.id),
      chartName: String(chart.chartName || 'Birth Chart'),
      birthDate: new Date(chart.birthDate).toISOString(),
      birthTime: String(chart.birthTime || '12:00'),
      birthLocation: {
        name: String(loc.name || 'Unknown Location'),
        lat:
          typeof loc.lat === 'number'
            ? loc.lat
            : typeof loc.latitude === 'number'
              ? loc.latitude
              : 0,
        lon:
          typeof loc.lon === 'number'
            ? loc.lon
            : typeof loc.longitude === 'number'
              ? loc.longitude
              : 0,
        ...(typeof loc.timezone === 'string' && loc.timezone ? { timezone: loc.timezone } : {}),
      },
      dominantElement: String(chart.dominantElement || 'Fire'),
      isPrimary: Boolean(chart.isPrimary),
    }
  })

  return (
    <>
      {shouldLinkDesktop ? <DesktopLinkBridge /> : null}
      <MeClient
        user={{
          name: session.user.name,
          image: session.user.image,
        }}
        sunSign={sunSign}
        zodiacTheme={zodiacTheme}
        monicaConstant={monicaConstant}
        dominantElement={dominantElement}
        modality={modality}
        spirit={spirit}
        essence={essence}
        matter={matter}
        substance={substance}
        fire={fire}
        water={water}
        air={air}
        earth={earth}
        Heat={Heat}
        Entropy={Entropy}
        Reactivity={Reactivity}
        EnergyValue={EnergyValue}
        computationError={computationError}
        birthInfo={{
          year: resolvedBirth.year,
          month: resolvedBirth.month,
          day: resolvedBirth.day,
          hour: resolvedBirth.hour,
          minute: resolvedBirth.minute,
          latitude: resolvedBirth.latitude,
          longitude: resolvedBirth.longitude,
          locationName: resolvedBirth.locationName,
          timezone: resolvedTimezone,
        }}
        utcBirthIso={utcDate.toISOString()}
        timezoneOffsetLabel={offsetLabel}
        natalBlueprint={natalBlueprint}
        lunarNodes={lunarNodes}
        savedCharts={savedChartSummaries}
        profileName={profile?.name ?? session.user.name ?? null}
        renderAstrologize={renderSupplemental?.raw?.astrology_info}
        renderAlchemize={renderSupplemental?.raw?.alchemy_info}
        renderImaginizer={renderSupplemental?.raw?.imaginizer_info}
        wallet={wallet}
      />
    </>
  )
}
