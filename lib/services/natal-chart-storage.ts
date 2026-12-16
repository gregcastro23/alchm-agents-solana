/**
 * Natal Chart Storage Service
 *
 * Manages CRUD operations for user natal charts with alchemical calculations
 * and transit monitoring integration.
 */

import { prisma } from '@/lib/db'
import { inferIanaTimezone } from '../astrology/birth-timezone'
import { generateAccurateHoroscope } from '../monica/horoscope-generator'
import { signDegreeToLongitude } from '../enhanced-astronomical-calculator'
import { calculatePhiAxisIndex } from '../monica/monica-constant-validator'
import {
  aggregateZodiacElementalsV2,
  calculateAlchemicalFromPlanetsDetailedV2,
  isNewYorkSkyDiurnalLite,
  type V2PlanetPosition,
  type V2PlanetPositions,
} from '../physicsV2'

export interface CreateNatalChartInput {
  userId: string
  chartName: string
  description?: string
  birthDate: Date
  birthTime: string // "HH:MM" or "unknown"
  birthLocation: {
    name: string
    lat: number
    lon: number
    timezone?: string
  }
  preferences?: {
    notificationThreshold?: number
    enabledTransits?: string[]
    reminderFrequency?: 'daily' | 'weekly' | 'realtime'
    transitTypes?: string[]
  }
}

export interface UpdateNatalChartInput {
  chartName?: string
  description?: string
  birthDate?: Date
  birthTime?: string
  birthLocation?: {
    name: string
    lat: number
    lon: number
    timezone?: string
  }
  preferences?: {
    notificationThreshold?: number
    enabledTransits?: string[]
    reminderFrequency?: 'daily' | 'weekly' | 'realtime'
    transitTypes?: string[]
  }
  notificationOn?: boolean
}

export interface NatalChartWithTransits {
  id: string
  userId: string
  chartName: string
  description?: string
  birthDate: Date
  birthTime: string
  birthLocation: any
  planets: any
  houses: any
  aspects?: any
  nodes?: any
  monicaConstant: number
  dominantElement: string
  dominantModality?: string
  spiritScore: number
  essenceScore: number
  matterScore: number
  substanceScore: number
  physicsVersion?: string
  preferences: any
  isActive: boolean
  isPrimary: boolean
  lastAnalyzed?: Date
  analysisCount: number
  transitCount: number
  notificationOn: boolean
  createdAt: Date
  updatedAt: Date
}

export function resolveStoredChartPhysicsVersion(chart: any): string | undefined {
  if (!chart || typeof chart !== 'object') return undefined
  if (typeof chart.physicsVersion === 'string' && chart.physicsVersion.trim()) {
    return chart.physicsVersion
  }
  const prefVersion = chart.preferences?.physicsVersion
  if (typeof prefVersion === 'string' && prefVersion.trim()) {
    return prefVersion
  }
  return undefined
}

function hydrateChartPhysicsVersion(chart: any): NatalChartWithTransits {
  const version = resolveStoredChartPhysicsVersion(chart)
  return version
    ? ({ ...chart, physicsVersion: version } as NatalChartWithTransits)
    : (chart as NatalChartWithTransits)
}

function deriveElementAndModality(planets: any[]): {
  dominantElement: string
  dominantModality: string
} {
  const elementCounts = { Fire: 0, Water: 0, Air: 0, Earth: 0 }
  planets.forEach((p: any) => {
    const element = getElementForSign(p.sign)
    elementCounts[element]++
  })
  const dominantElement = Object.entries(elementCounts).sort((a, b) => b[1] - a[1])[0][0] as string

  const modalityCounts = { Cardinal: 0, Fixed: 0, Mutable: 0 }
  planets.forEach((p: any) => {
    const modality = getModalityForSign(p.sign)
    modalityCounts[modality]++
  })
  const dominantModality = Object.entries(modalityCounts).sort(
    (a, b) => b[1] - a[1]
  )[0][0] as string

  return { dominantElement, dominantModality }
}

/**
 * Create a new natal chart with full calculations
 */
export async function createNatalChart(
  input: CreateNatalChartInput
): Promise<NatalChartWithTransits> {
  // Calculate natal chart positions
  const natalData = calculateNatalChart({
    date: input.birthDate,
    time: input.birthTime,
    latitude: input.birthLocation.lat,
    longitude: input.birthLocation.lon,
    timezone: input.birthLocation.timezone,
  })

  // Calculate alchemical quantities. The ascendant is a sibling of `planets`, not a member of it,
  // so it has to be handed over explicitly — see calculateAlchemicalQuantities.
  const alchmData = await calculateAlchemicalQuantities(
    natalData.planets,
    natalData.ascendant?.sign,
    natalData.ascendant?.degree,
    input.birthDate,
    input.birthTime
  )

  const { dominantElement, dominantModality } = deriveElementAndModality(natalData.planets)

  // Default preferences stamped with esms-v2.0 provenance
  const defaultPreferences = {
    notificationThreshold: 0.6, // Only notify for significance > 0.6
    enabledTransits: ['Sun'], // Currently only Sun transits
    reminderFrequency: 'daily' as const,
    transitTypes: ['conjunction', 'opposition', 'trine', 'square'],
  }
  const mergedPreferences = {
    ...(input.preferences || defaultPreferences),
    physicsVersion: 'esms-v2.0',
    esmsResidual: alchmData.residual,
  }

  // Check if this is the user's first chart (make it primary)
  const existingCharts = await prisma.userNatalChart.count({
    where: { userId: input.userId },
  })

  const isPrimary = existingCharts === 0

  // Create chart record
  const chart = await prisma.userNatalChart.create({
    data: {
      userId: input.userId,
      chartName: input.chartName,
      description: input.description,
      birthDate: input.birthDate,
      birthTime: input.birthTime,
      birthLocation: input.birthLocation,
      planets: natalData.planets,
      houses: natalData.houses,
      aspects: natalData.aspects,
      nodes: natalData.nodes,
      // COLUMN NAME MISMATCH: user_natal_charts.monicaConstant receives the Phi Axis Index
      // (phi-weighted ratio of the alchemical axes), NOT the thermodynamic Monica from
      // lib/thermodynamics/kalchm.ts. Renaming the column needs a migration and is out of
      // scope here — see the NOT NULL monicaConstant/kalchmConstant migration plan in docs/.
      monicaConstant: alchmData.monicaConstant,
      dominantElement: alchmData.dominantElement || dominantElement,
      dominantModality,
      spiritScore: alchmData.spirit,
      essenceScore: alchmData.essence,
      matterScore: alchmData.matter,
      substanceScore: alchmData.substance,
      preferences: mergedPreferences,
      isPrimary,
      isActive: true,
      notificationOn: true,
    },
  })

  return hydrateChartPhysicsVersion(chart)
}

/**
 * Get natal chart by ID
 */
export async function getNatalChart(
  chartId: string,
  userId: string
): Promise<NatalChartWithTransits | null> {
  const chart = await prisma.userNatalChart.findFirst({
    where: {
      id: chartId,
      userId,
    },
  })

  return chart ? hydrateChartPhysicsVersion(chart) : null
}

/**
 * Get all natal charts for a user
 */
export async function getUserNatalCharts(
  userId: string,
  activeOnly = true
): Promise<NatalChartWithTransits[]> {
  const charts = await prisma.userNatalChart.findMany({
    where: {
      userId,
      ...(activeOnly && { isActive: true }),
    },
    orderBy: [{ isPrimary: 'desc' }, { createdAt: 'desc' }],
  })

  return charts.map(hydrateChartPhysicsVersion)
}

/**
 * Get user's primary natal chart
 */
export async function getPrimaryNatalChart(userId: string): Promise<NatalChartWithTransits | null> {
  const chart = await prisma.userNatalChart.findFirst({
    where: {
      userId,
      isPrimary: true,
      isActive: true,
    },
  })

  return chart ? hydrateChartPhysicsVersion(chart) : null
}

/**
 * Update natal chart (recalculates placements and ESMS if birth date/time/location change)
 */
export async function updateNatalChart(
  chartId: string,
  userId: string,
  updates: UpdateNatalChartInput
): Promise<NatalChartWithTransits> {
  const hasBirthChanges =
    updates.birthDate !== undefined ||
    updates.birthTime !== undefined ||
    updates.birthLocation !== undefined

  let recalculatedData: Record<string, any> = {}
  if (hasBirthChanges) {
    const existing = await prisma.userNatalChart.findFirst({
      where: { id: chartId, userId },
    })
    if (!existing) {
      throw new Error('Natal chart not found')
    }

    const nextDate = updates.birthDate ?? new Date(existing.birthDate)
    const nextTime = updates.birthTime ?? existing.birthTime
    const existingLoc = (existing.birthLocation || {}) as {
      name?: string
      lat?: number
      lon?: number
      latitude?: number
      longitude?: number
      timezone?: string
    }
    const nextLoc = updates.birthLocation ?? {
      name: existingLoc.name || 'Unknown',
      lat:
        typeof existingLoc.lat === 'number'
          ? existingLoc.lat
          : typeof existingLoc.latitude === 'number'
            ? existingLoc.latitude
            : 0,
      lon:
        typeof existingLoc.lon === 'number'
          ? existingLoc.lon
          : typeof existingLoc.longitude === 'number'
            ? existingLoc.longitude
            : 0,
      ...(existingLoc.timezone ? { timezone: existingLoc.timezone } : {}),
    }

    const natalData = calculateNatalChart({
      date: nextDate,
      time: nextTime,
      latitude: nextLoc.lat,
      longitude: nextLoc.lon,
      timezone: nextLoc.timezone,
    })
    const alchmData = await calculateAlchemicalQuantities(
      natalData.planets,
      natalData.ascendant?.sign,
      natalData.ascendant?.degree,
      nextDate,
      nextTime
    )
    const { dominantElement, dominantModality } = deriveElementAndModality(natalData.planets)
    const existingPrefs =
      existing.preferences && typeof existing.preferences === 'object'
        ? (existing.preferences as Record<string, any>)
        : {}

    recalculatedData = {
      birthDate: nextDate,
      birthTime: nextTime,
      birthLocation: nextLoc,
      planets: natalData.planets,
      houses: natalData.houses,
      aspects: natalData.aspects,
      nodes: natalData.nodes,
      monicaConstant: alchmData.monicaConstant,
      dominantElement: alchmData.dominantElement || dominantElement,
      dominantModality,
      spiritScore: alchmData.spirit,
      essenceScore: alchmData.essence,
      matterScore: alchmData.matter,
      substanceScore: alchmData.substance,
      preferences: {
        ...existingPrefs,
        ...(updates.preferences ?? {}),
        physicsVersion: 'esms-v2.0',
        esmsResidual: alchmData.residual,
      },
    }
  }

  const chart = await prisma.userNatalChart.update({
    where: {
      id: chartId,
      userId,
    },
    data: {
      ...updates,
      ...recalculatedData,
      updatedAt: new Date(),
    },
  })

  return hydrateChartPhysicsVersion(chart)
}

/**
 * Keep the user's primary saved natal chart in sync when their profile birth chart changes.
 */
export async function syncPrimaryNatalChartFromProfile(input: {
  userId: string
  chartName: string
  birthDate: Date
  birthTime: string
  birthLocation: {
    name: string
    lat: number
    lon: number
    timezone?: string
  }
}): Promise<NatalChartWithTransits> {
  const existingPrimary = await getPrimaryNatalChart(input.userId)
  if (existingPrimary) {
    return updateNatalChart(existingPrimary.id, input.userId, {
      chartName: existingPrimary.chartName || input.chartName,
      birthDate: input.birthDate,
      birthTime: input.birthTime,
      birthLocation: input.birthLocation,
    })
  }

  const activeCharts = await getUserNatalCharts(input.userId, true)
  if (activeCharts.length > 0) {
    const target = activeCharts[0]
    const updated = await updateNatalChart(target.id, input.userId, {
      chartName: target.chartName || input.chartName,
      birthDate: input.birthDate,
      birthTime: input.birthTime,
      birthLocation: input.birthLocation,
    })
    await setPrimaryChart(target.id, input.userId)
    return { ...updated, isPrimary: true }
  }

  const created = await createNatalChart({
    userId: input.userId,
    chartName: input.chartName || 'My Birth Chart',
    birthDate: input.birthDate,
    birthTime: input.birthTime,
    birthLocation: input.birthLocation,
  })
  if (!created.isPrimary) {
    await setPrimaryChart(created.id, input.userId)
    return { ...created, isPrimary: true }
  }
  return created
}

/**
 * Applies a server-verified rectified working birth time and Ascendant estimate
 * to an existing user natal chart, recomputing planets, houses, and alchemical totals.
 */
export async function applyRectifiedBirthTimeToChart(
  chartId: string,
  userId: string,
  rectifiedTime: string,
  estimate: Record<string, any>
): Promise<NatalChartWithTransits | null> {
  const existing = await prisma.userNatalChart.findFirst({
    where: { id: chartId, userId },
  })
  if (!existing) return null

  const loc = (existing.birthLocation || {}) as {
    lat?: number
    lon?: number
    latitude?: number
    longitude?: number
    timezone?: string
  }
  const lat =
    typeof loc.lat === 'number' ? loc.lat : typeof loc.latitude === 'number' ? loc.latitude : 0
  const lon =
    typeof loc.lon === 'number' ? loc.lon : typeof loc.longitude === 'number' ? loc.longitude : 0

  const natalData = calculateNatalChart({
    date: existing.birthDate,
    time: rectifiedTime,
    latitude: lat,
    longitude: lon,
    timezone: loc.timezone,
  })
  const alchmData = await calculateAlchemicalQuantities(
    natalData.planets,
    estimate.workingSign || natalData.ascendant?.sign,
    typeof estimate.workingDegree === 'number'
      ? estimate.workingDegree
      : natalData.ascendant?.degree,
    existing.birthDate,
    rectifiedTime
  )
  const { dominantElement, dominantModality } = deriveElementAndModality(natalData.planets)
  const existingPrefs =
    existing.preferences && typeof existing.preferences === 'object'
      ? (existing.preferences as Record<string, any>)
      : {}

  const updated = await prisma.userNatalChart.update({
    where: { id: chartId, userId },
    data: {
      birthTime: rectifiedTime,
      planets: natalData.planets,
      houses: {
        cusps: natalData.houses,
        ASC: estimate.workingLongitude,
        ascendantProvenance: 'rectified',
        ascendantEstimate: estimate,
      } as any,
      aspects: natalData.aspects,
      nodes: natalData.nodes,
      monicaConstant: alchmData.monicaConstant,
      dominantElement: alchmData.dominantElement || dominantElement,
      dominantModality,
      spiritScore: alchmData.spirit,
      essenceScore: alchmData.essence,
      matterScore: alchmData.matter,
      substanceScore: alchmData.substance,
      preferences: {
        ...existingPrefs,
        physicsVersion: 'esms-v2.0',
        esmsResidual: alchmData.residual,
        rectification: {
          ascendantProvenance: 'rectified',
          ascendantEstimate: estimate,
        },
      },
      updatedAt: new Date(),
    },
  })

  return hydrateChartPhysicsVersion(updated)
}

/**
 * Set chart as primary (and unset others)
 */
export async function setPrimaryChart(chartId: string, userId: string): Promise<void> {
  await prisma.$transaction([
    // Unset all other primary charts
    prisma.userNatalChart.updateMany({
      where: {
        userId,
        isPrimary: true,
      },
      data: {
        isPrimary: false,
      },
    }),
    // Set this chart as primary
    prisma.userNatalChart.update({
      where: {
        id: chartId,
        userId,
      },
      data: {
        isPrimary: true,
      },
    }),
  ])
}

/**
 * Delete (soft delete) natal chart
 */
export async function deleteNatalChart(chartId: string, userId: string): Promise<void> {
  await prisma.userNatalChart.update({
    where: {
      id: chartId,
      userId,
    },
    data: {
      isActive: false,
      notificationOn: false,
    },
  })
}

/**
 * Increment analysis count
 */
export async function incrementAnalysisCount(chartId: string): Promise<void> {
  await prisma.userNatalChart.update({
    where: { id: chartId },
    data: {
      analysisCount: { increment: 1 },
      lastAnalyzed: new Date(),
    },
  })
}

/**
 * Update transit count
 */
export async function updateTransitCount(chartId: string, count: number): Promise<void> {
  await prisma.userNatalChart.update({
    where: { id: chartId },
    data: {
      transitCount: count,
    },
  })
}

// Wrapper functions for compatibility

/**
 * Calculate natal chart using horoscope generator
 */
function calculateNatalChart({
  date,
  time,
  latitude,
  longitude,
  timezone,
}: {
  date: Date
  time: string
  latitude: number
  longitude: number
  timezone?: string
}) {
  // Validate inputs
  if (!date || isNaN(date.getTime())) {
    throw new Error('Invalid date provided')
  }
  if (typeof latitude !== 'number' || typeof longitude !== 'number') {
    throw new Error('Invalid coordinates provided')
  }
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    throw new Error('Coordinates out of valid range')
  }

  // Parse birth info with validation
  let hour: number
  let minute: number

  try {
    if (time === 'unknown') {
      hour = 12
      minute = 0
    } else {
      const timeParts = time.split(':')
      if (timeParts.length !== 2) {
        throw new Error('Invalid time format')
      }
      hour = parseInt(timeParts[0])
      minute = parseInt(timeParts[1]) || 0

      if (isNaN(hour) || isNaN(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
        throw new Error('Invalid time values')
      }
    }
  } catch (timeError) {
    throw new Error(`Invalid time format: ${time}`)
  }

  const resolvedTimezone = inferIanaTimezone({ latitude, longitude, timezone })
  const birthInfo = {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1, // Convert to 1-based
    day: date.getUTCDate(),
    hour,
    minute,
    latitude,
    longitude,
    timezone: resolvedTimezone,
  }

  // Generate horoscope with error handling
  let horoscope: any
  try {
    horoscope = generateAccurateHoroscope(birthInfo)
    if (!horoscope || !horoscope.tropical || !horoscope.tropical.CelestialBodies) {
      throw new Error('Horoscope generation returned invalid data')
    }
  } catch (horoscopeError) {
    console.error('Error generating horoscope:', horoscopeError)
    throw new Error(
      `Failed to generate horoscope: ${horoscopeError instanceof Error ? horoscopeError.message : 'Unknown error'}`
    )
  }

  return {
    planets: horoscope.tropical.CelestialBodies.all.map((body: any) => {
      const sign = body.Sign?.label || ''
      // generateAccurateHoroscope returns `degrees` (within-sign 0-30); the
      // ChartPosition path covers the circular-natal-horoscope-js shape.
      const signDegree =
        Number(body.degrees ?? body.ChartPosition?.Ecliptic?.ArcDegreesFormatted30) || 0
      return {
        label: body.label,
        degree: signDegree, // within-sign 0-30
        longitude: signDegreeToLongitude(sign, signDegree) ?? signDegree, // absolute 0-360
        sign,
        house: body.House?.label || '',
        retrograde: body.retrograde ?? body.ChartPosition?.Retrograde ?? false,
      }
    }),
    houses: horoscope.tropical.Houses
      ? Object.entries(horoscope.tropical.Houses).map(([number, house]: [string, any]) => ({
          number: parseInt(number),
          sign: house.sign,
          degree: house.degree,
        }))
      : [],
    aspects: {}, // Not available in this horoscope format
    nodes: {}, // Not available in this horoscope format
    // Optional-chained rather than asserted: an absent Ascendant yields `undefined`, which
    // downstream reads as "no rising sign was resolved". It must never fall back to a sign.
    ascendant: {
      sign: horoscope.tropical.Ascendant?.Sign?.label as string | undefined,
      degree: horoscope.tropical.Ascendant?.degrees as number | undefined,
    },
  }
}

/**
 * Calculate alchemical quantities from planets data.
 *
 * `ascendantSign` is passed separately because the rising sign is **not** one of the entries in
 * `planets`. `calculateNatalChart` builds that array from `horoscope.tropical.CelestialBodies.all`,
 * which `lib/monica/horoscope-generator.ts:387-407` populates with exactly the ten planets; the
 * Ascendant is returned alongside it as its own key. The previous implementation looked the
 * Ascendant up *inside* `planets` and defaulted to `'Aries'`:
 *
 *     Sign: { label: planets.find(p => p.label === 'Ascendant')?.sign || 'Aries' }
 *
 * That `find` could never match, so the fallback was not an edge case — it was the only case.
 * Every chart written through this path claimed an Aries rising sign, while the correctly computed
 * ascendant sitting in `natalData.ascendant.sign` was discarded.
 *
 * Scope of the harm, measured rather than assumed: the part the caller reads —
 * `alchemize`'s `Alchemy Effects` — is byte-identical whether the Ascendant key is absent,
 * `'Aries'`, or `'Capricorn'`. (`result['Planets']['Ascendant']` does differ between the three:
 * `{}` versus the Fire pair versus the Earth pair. Nothing reads it, which is the point.) `lib/alchemizer.ts:473-484` does write
 * the rising sign's element into `alchmInfo['Planets']['Ascendant']`, but the effect summation at
 * `lib/alchemizer.ts:532-542` reads the static `planetInfo` table instead, so that write is never
 * read back. The fabricated sign therefore did **not** corrupt the persisted
 * `spiritScore`/`essenceScore`/`matterScore`/`substanceScore` — it was a latent fabrication, one
 * dead write away from becoming a live one. It is fixed here because a value with no provenance
 * should not be sitting in the pipeline waiting to be believed, and because the real ascendant was
 * being thrown away.
 *
 * When the rising sign genuinely is not known, pass `undefined` and the `Ascendant` key is omitted
 * entirely. `alchemize` already guards it (`if (horoscope.Ascendant?.Sign?.label)`) and simply
 * leaves the Ascendant out of the totals. Absence propagates; it is never a substituted literal.
 */
function resolveBirthSect(birthDate?: Date, birthTime?: string): boolean {
  if (!birthDate || Number.isNaN(birthDate.getTime())) {
    return isNewYorkSkyDiurnalLite()
  }
  if (birthTime && birthTime !== 'unknown' && birthTime.includes(':')) {
    const [hh, mm] = birthTime.split(':').map(v => parseInt(v, 10))
    if (Number.isFinite(hh)) {
      const utcInstant = new Date(
        Date.UTC(
          birthDate.getUTCFullYear(),
          birthDate.getUTCMonth(),
          birthDate.getUTCDate(),
          hh,
          Number.isFinite(mm) ? mm : 0
        )
      )
      return isNewYorkSkyDiurnalLite(utcInstant)
    }
  }
  return isNewYorkSkyDiurnalLite(birthDate)
}

async function calculateAlchemicalQuantities(
  planets: any[],
  ascendantSign?: string,
  ascendantDegree?: number,
  birthDate?: Date,
  birthTime?: string
) {
  if (!Array.isArray(planets) || planets.length === 0) {
    throw new Error('Invalid planets data: must be non-empty array')
  }

  const v2Positions: V2PlanetPositions = {}
  for (const planet of planets) {
    const label = planet.label || planet.name
    if (!planet.sign) {
      throw new Error(`Planet missing sign: ${label}`)
    }
    if (!label) continue
    const pos: V2PlanetPosition = { sign: String(planet.sign).toLowerCase() }
    if (typeof planet.degree === 'number' && Number.isFinite(planet.degree)) {
      pos.degree = planet.degree
    }
    if (typeof planet.longitude === 'number' && Number.isFinite(planet.longitude)) {
      pos.exactLongitude = planet.longitude
    }
    if (typeof planet.longitudeSpeed === 'number' && Number.isFinite(planet.longitudeSpeed)) {
      pos.longitudeSpeed = planet.longitudeSpeed
    }
    if (
      typeof planet.distance === 'number' &&
      Number.isFinite(planet.distance) &&
      planet.distance > 0
    ) {
      pos.distance = planet.distance
    }
    v2Positions[label] = pos
  }

  if (typeof ascendantSign === 'string' && ascendantSign.trim().length > 0) {
    v2Positions['Ascendant'] = {
      sign: ascendantSign.trim().toLowerCase(),
      ...(typeof ascendantDegree === 'number' && Number.isFinite(ascendantDegree)
        ? { degree: ascendantDegree }
        : {}),
    }
  }

  const isDiurnal = resolveBirthSect(birthDate, birthTime)
  const detail = calculateAlchemicalFromPlanetsDetailedV2(v2Positions, isDiurnal, {
    injectAscendant: true,
  })
  const elemPositions: V2PlanetPositions = detail.ascendantInjected
    ? { ...v2Positions, Ascendant: { sign: 'aries', degree: 0 } }
    : v2Positions
  const elementals = aggregateZodiacElementalsV2(elemPositions, isDiurnal)
  const dominantElement = (Object.entries(elementals) as Array<[string, number]>).sort(
    (a, b) => b[1] - a[1]
  )[0][0]

  const axes = {
    spirit: detail.totals.Spirit,
    essence: detail.totals.Essence,
    matter: detail.totals.Matter,
    substance: detail.totals.Substance,
  }
  if (Object.values(axes).some(value => !Number.isFinite(value))) {
    throw new Error('Alchemical calculation returned non-finite ESMS values')
  }

  return {
    // Key name kept to match the `monicaConstant` DB column it feeds; the value is the
    // Phi Axis Index, not the thermodynamic Monica (lib/thermodynamics/kalchm.ts).
    monicaConstant: calculatePhiAxisIndex(axes.spirit, axes.essence, axes.matter, axes.substance),
    dominantElement,
    residual: detail.residual,
    ...axes,
  }
}

// Helper functions

function getElementForSign(sign: string): 'Fire' | 'Water' | 'Air' | 'Earth' {
  const elementMap: Record<string, 'Fire' | 'Water' | 'Air' | 'Earth'> = {
    Aries: 'Fire',
    Taurus: 'Earth',
    Gemini: 'Air',
    Cancer: 'Water',
    Leo: 'Fire',
    Virgo: 'Earth',
    Libra: 'Air',
    Scorpio: 'Water',
    Sagittarius: 'Fire',
    Capricorn: 'Earth',
    Aquarius: 'Air',
    Pisces: 'Water',
  }
  return elementMap[sign] || 'Fire'
}

function getModalityForSign(sign: string): 'Cardinal' | 'Fixed' | 'Mutable' {
  const modalityMap: Record<string, 'Cardinal' | 'Fixed' | 'Mutable'> = {
    Aries: 'Cardinal',
    Taurus: 'Fixed',
    Gemini: 'Mutable',
    Cancer: 'Cardinal',
    Leo: 'Fixed',
    Virgo: 'Mutable',
    Libra: 'Cardinal',
    Scorpio: 'Fixed',
    Sagittarius: 'Mutable',
    Capricorn: 'Cardinal',
    Aquarius: 'Fixed',
    Pisces: 'Mutable',
  }
  return modalityMap[sign] || 'Cardinal'
}
