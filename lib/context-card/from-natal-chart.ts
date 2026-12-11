import 'server-only'
import { getPlanetaryDignity, getRulingPlanet } from '@/lib/astrological-data'
import { deriveStatsFromChart } from '@/lib/sacred-7-stats'
import {
  calculateKalchm as calculateCanonicalKalchm,
  calculateMonica,
  calculateThermodynamics,
} from '@/lib/thermodynamics/kalchm'
import {
  calculateAllPlanets,
  calculateProfessionalHouses,
  utcDateFromParts,
} from '@/lib/enhanced-astronomical-calculator'
import {
  calculateAlchemicalFromPlanetsDetailedV2,
  isNewYorkSkyDiurnalLite,
  type V2PlanetPositions,
} from '@/lib/physicsV2'
import { computeExtendedPoints, lonToSignDeg } from './extended-points'
import {
  assignHouse,
  computeAngleAndNodeAspects,
  computeAspectPatterns,
  computeChartRulerDetail,
  computeChartShapeAndHemisphere,
  computeDispositorSummary,
  computeSect,
  computeStelliums,
  enrichHousesWithRulers,
  formatIsoWithOffset,
} from './chart-analysis'
import {
  SIGN_ORDER,
  SIGN_ELEMENTS,
  SIGN_MODALITIES,
  normalizeSign,
  type ContextCardAspect,
  type ContextCardData,
  type ContextCardHouse,
  type ContextCardPlacement,
} from './types'

const SACRED7_KEYS = [
  'power',
  'resonance',
  'wisdom',
  'charisma',
  'intuition',
  'adaptability',
  'vitality',
] as const
const PLANETARY12_KEYS = [
  'solarAgency',
  'lunarReceptivity',
  'mercurialVelocity',
  'venusianCoherence',
  'martialImpetus',
  'jovianExpansion',
  'saturnianStructure',
  'chironicAdaptation',
  'uranianSurprisal',
  'neptunianResonance',
  'plutonicIntegration',
  'kineticAlignment',
] as const

interface StoredChart {
  chartName?: string
  birthDate?: Date | string
  birthTime?: string
  birthLocation?: { name?: string; lat?: number; lon?: number; timezone?: string } | null
  planets?: unknown
  houses?: unknown
  monicaConstant?: number
  dominantElement?: string
  dominantModality?: string
  spiritScore?: number
  essenceScore?: number
  matterScore?: number
  substanceScore?: number
}

const PLANET_ORDER = [
  'Sun',
  'Moon',
  'Mercury',
  'Venus',
  'Mars',
  'Jupiter',
  'Saturn',
  'Uranus',
  'Neptune',
  'Pluto',
]

const HOUSE_SYSTEM_LABELS: Record<string, string> = {
  equal: 'Equal House',
  placidus: 'Placidus',
  koch: 'Koch',
  campanus: 'Campanus',
  regiomontanus: 'Regiomontanus',
}

const TZ_OFFSETS_MIN: Record<string, { offsetMin: number; label: string }> = {
  EDT: { offsetMin: -240, label: 'EDT (UTC-4)' },
  EST: { offsetMin: -300, label: 'EST (UTC-5)' },
  CDT: { offsetMin: -300, label: 'CDT (UTC-5)' },
  CST: { offsetMin: -360, label: 'CST (UTC-6)' },
  MDT: { offsetMin: -360, label: 'MDT (UTC-6)' },
  MST: { offsetMin: -420, label: 'MST (UTC-7)' },
  PDT: { offsetMin: -420, label: 'PDT (UTC-7)' },
  PST: { offsetMin: -480, label: 'PST (UTC-8)' },
  UTC: { offsetMin: 0, label: 'UTC (UTC+0)' },
  GMT: { offsetMin: 0, label: 'GMT (UTC+0)' },
}

const signIdx = (sign: string) => {
  const norm = normalizeSign(sign)
  const i = SIGN_ORDER.indexOf(norm)
  return i < 0 ? 0 : i
}
const absLon = (sign: string, deg: number) => signIdx(sign) * 30 + deg
const round2 = (n: number) => Math.round(n * 100) / 100

const MAJOR_ASPECTS = [
  { type: 'conjunction', angle: 0, orb: 8 },
  { type: 'opposition', angle: 180, orb: 8 },
  { type: 'trine', angle: 120, orb: 7 },
  { type: 'square', angle: 90, orb: 7 },
  { type: 'sextile', angle: 60, orb: 5 },
]

function resolveTimezoneOffset(
  tzRaw: string | undefined,
  month: number
): { offsetMin: number; label: string } {
  const tz = (tzRaw || '').trim()
  if (tz) {
    const upper = tz.toUpperCase()
    for (const [abbr, info] of Object.entries(TZ_OFFSETS_MIN)) {
      if (upper === abbr || upper.includes(abbr)) {
        return info
      }
    }
    const hmMatch = tz.match(/([+-])(\d{1,2}):?(\d{2})/)
    if (hmMatch) {
      const sign = hmMatch[1] === '-' ? -1 : 1
      const hrs = parseInt(hmMatch[2], 10)
      const mins = parseInt(hmMatch[3], 10)
      const offsetMin = sign * (hrs * 60 + mins)
      return {
        offsetMin,
        label: `UTC${hmMatch[1]}${hrs}${mins ? `:${String(mins).padStart(2, '0')}` : ''}`,
      }
    }
    const hMatch = tz.match(/(?:UTC|GMT)\s*([+-]\d{1,2})/i)
    if (hMatch) {
      const hrs = parseInt(hMatch[1], 10)
      return { offsetMin: hrs * 60, label: `UTC${hrs >= 0 ? `+${hrs}` : hrs}` }
    }
    if (/new_york|eastern/i.test(tz)) {
      const isDst = month >= 3 && month <= 10
      return isDst ? TZ_OFFSETS_MIN.EDT : TZ_OFFSETS_MIN.EST
    }
  }
  const isDst = month >= 3 && month <= 10
  return isDst ? TZ_OFFSETS_MIN.EDT : TZ_OFFSETS_MIN.EST
}

function birthMoment(chart: StoredChart): {
  utcDate: Date
  localDateFormatted: string
  localTimeFormatted: string
  tzLabel: string
  isoTimestamp: string
} {
  const d = chart.birthDate ? new Date(chart.birthDate) : new Date()
  const year = d.getUTCFullYear()
  const month = d.getUTCMonth() + 1
  const day = d.getUTCDate()

  let h = 12
  let m = 0
  if (typeof chart.birthTime === 'string') {
    const match = chart.birthTime.match(/(\d{1,2}):(\d{2})(?:\s*(AM|PM))?/i)
    if (match) {
      h = parseInt(match[1], 10)
      m = parseInt(match[2], 10)
      const mer = match[3]?.toUpperCase()
      if (mer === 'PM' && h < 12) h += 12
      if (mer === 'AM' && h === 12) h = 0
    }
  }

  const { offsetMin, label } = resolveTimezoneOffset(chart.birthLocation?.timezone, month)
  const utcMinutesTotal = h * 60 + m - offsetMin
  const utcHour = Math.floor(utcMinutesTotal / 60)
  const utcMinute = ((utcMinutesTotal % 60) + 60) % 60
  const utcDate = utcDateFromParts(year, month, day, utcHour, utcMinute)

  const localDisplayDate = utcDateFromParts(year, month, day, 12, 0)
  const localDateFormatted = localDisplayDate.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
  const localTimeFormatted =
    typeof chart.birthTime === 'string' && chart.birthTime.trim() ? chart.birthTime.trim() : '12:00'

  return {
    utcDate,
    localDateFormatted,
    localTimeFormatted,
    tzLabel: label,
    isoTimestamp: formatIsoWithOffset(utcDate, offsetMin),
  }
}

export function computeKalchm(
  spirit: number,
  essence: number,
  matter: number,
  substance: number
): number {
  return calculateCanonicalKalchm({ spirit, essence, matter, substance })
}

function closestMajor(sep: number) {
  let best: { type: string; angle: number; orb: number } | null = null
  for (const a of MAJOR_ASPECTS) {
    const delta = Math.abs(sep - a.angle)
    if (delta <= a.orb && (!best || delta < best.orb)) {
      best = { type: a.type, angle: a.angle, orb: Math.round(delta * 10) / 10 }
    }
  }
  return best
}

function deriveEsmsFromPlacements(
  placements: ContextCardPlacement[],
  date: Date,
  calcPlanets: Record<string, { sign: string; signDegree: number; longitude: number; speed?: number }>,
  ascendant?: { sign: string; deg: number; longitude: number }
): {
  spirit: number
  essence: number
  matter: number
  substance: number
} {
  const v2Positions: V2PlanetPositions = {}
  for (const p of placements) {
    const measured = calcPlanets[p.body]
    v2Positions[p.body] = {
      sign: p.sign.toLowerCase(),
      degree: measured?.signDegree ?? p.deg,
      ...(typeof measured?.longitude === 'number' && Number.isFinite(measured.longitude)
        ? { exactLongitude: measured.longitude }
        : {}),
      ...(typeof measured?.speed === 'number' && Number.isFinite(measured.speed)
        ? { longitudeSpeed: measured.speed }
        : {}),
    }
  }
  if (ascendant) {
    v2Positions.Ascendant = {
      sign: ascendant.sign.toLowerCase(),
      degree: ascendant.deg,
      ...(Number.isFinite(ascendant.longitude) ? { exactLongitude: ascendant.longitude } : {}),
    }
  }

  const diurnal = isNewYorkSkyDiurnalLite(date)
  const detail = calculateAlchemicalFromPlanetsDetailedV2(v2Positions, diurnal)

  return {
    spirit: round2(detail.totals.Spirit),
    essence: round2(detail.totals.Essence),
    matter: round2(detail.totals.Matter),
    substance: round2(detail.totals.Substance),
  }
}

export async function buildContextCardDataFromChart(chart: StoredChart): Promise<ContextCardData> {
  const lat = chart.birthLocation?.lat ?? 40.7128
  const lon = chart.birthLocation?.lon ?? -74.006
  const {
    utcDate: date,
    localDateFormatted,
    localTimeFormatted,
    tzLabel,
    isoTimestamp,
  } = birthMoment(chart)

  const birthInfo = {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    hour: date.getUTCHours(),
    minute: date.getUTCMinutes(),
    latitude: lat,
    longitude: lon,
  }

  const { planets: calcPlanets, ascendant: calcAsc } = calculateAllPlanets(birthInfo)
  const houseResult = calculateProfessionalHouses(birthInfo, 'equal')
  const cuspLons = (houseResult?.houses || []).map(h => h.longitude)
  const houseSystemLabel = HOUSE_SYSTEM_LABELS[houseResult.system] || 'Equal House'

  const placements: ContextCardPlacement[] = []
  const absByBody: Record<string, number> = {}

  for (const name of PLANET_ORDER) {
    const p = calcPlanets[name]
    if (!p) continue
    const normSign = normalizeSign(p.sign)
    absByBody[name] = p.longitude

    const houseNum = assignHouse(p.longitude, cuspLons, name)

    placements.push({
      body: name,
      kind: 'planet' as const,
      sign: normSign,
      deg: Math.round(p.signDegree * 100) / 100,
      house: houseNum,
      retro: p.retrograde,
      dignity: getPlanetaryDignity(name, normSign),
    })
  }

  const rawHouses: ContextCardHouse[] = (houseResult?.houses || []).map(h => ({
    house: h.houseNumber,
    sign: normalizeSign(h.sign),
    deg: Math.round(h.signDegree * 100) / 100,
    ruler: getRulingPlanet(h.sign),
  }))
  const houses = enrichHousesWithRulers(rawHouses, placements)

  const risingSign = normalizeSign(calcAsc?.sign || houses.find(h => h.house === 1)?.sign || 'Leo')
  const ascendantLon = calcAsc?.longitude ?? absLon(risingSign, 0)
  const extPlacements: ContextCardPlacement[] = []
  try {
    const ext = computeExtendedPoints({
      date,
      observerLon: lon,
      ascendantLon,
      sunLon: absByBody.Sun ?? null,
      moonLon: absByBody.Moon ?? null,
    })
    for (const e of ext) {
      const { sign, deg } = lonToSignDeg(e.lon)
      const normSign = normalizeSign(sign)
      absByBody[e.body] = e.lon
      const houseNum = assignHouse(e.lon, cuspLons, e.body)
      extPlacements.push({
        body: e.body,
        kind: 'point',
        sign: normSign,
        deg: Math.round(deg * 100) / 100,
        house: houseNum,
        retro: e.retro,
      })
    }
  } catch {
    /* extended points best effort */
  }

  const allPoints = [...placements, ...extPlacements]

  const planetAspects: ContextCardAspect[] = []
  if (placements.length) {
    for (let i = 0; i < placements.length; i++) {
      for (let j = i + 1; j < placements.length; j++) {
        const a = placements[i]
        const b = placements[j]
        const la = absByBody[a.body]
        const lb = absByBody[b.body]
        if (la == null || lb == null) continue
        let sep = Math.abs(la - lb) % 360
        if (sep > 180) sep = 360 - sep
        const asp = closestMajor(sep)
        if (asp) {
          const speedA = calcPlanets[a.body]?.speed ?? 0
          const speedB = calcPlanets[b.body]?.speed ?? 0
          const laNext = (la + speedA * 0.01 + 360) % 360
          const lbNext = (lb + speedB * 0.01 + 360) % 360
          let sepNext = Math.abs(laNext - lbNext) % 360
          if (sepNext > 180) sepNext = 360 - sepNext
          const applying = Math.abs(sepNext - asp.angle) < Math.abs(sep - asp.angle)
          planetAspects.push({
            a: a.body,
            b: b.body,
            type: asp.type,
            orb: asp.orb,
            applying,
            klass: 'major',
            category: 'planet',
          })
        }
      }
    }
    planetAspects.sort((x, y) => x.orb - y.orb)
  }

  const angleNodeAspects = computeAngleAndNodeAspects(placements, extPlacements, absByBody)
  const aspects = [...planetAspects, ...angleNodeAspects]

  const signOf = (body: string) => placements.find(p => p.body === body)?.sign || 'Aries'
  const bigThree = {
    sun: signOf('Sun'),
    moon: signOf('Moon'),
    rising: risingSign,
  }

  const elementTally: Record<string, number> = { Fire: 0, Water: 0, Earth: 0, Air: 0 }
  const modalityTally: Record<string, number> = { Cardinal: 0, Fixed: 0, Mutable: 0 }
  for (const p of placements) {
    const normSign = normalizeSign(p.sign)
    const el = SIGN_ELEMENTS[normSign]
    const mo = SIGN_MODALITIES[normSign]
    if (el) elementTally[el] = (elementTally[el] || 0) + 1
    if (mo) modalityTally[mo] = (modalityTally[mo] || 0) + 1
  }

  const rankedElements = Object.entries(elementTally)
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k)
  const rankedModalities = Object.entries(modalityTally)
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k)
  const dominantElement = rankedElements[0] || 'Air'
  const secondaryElement = rankedElements[1] || 'Water'
  const dominantModality = rankedModalities[0] || 'Cardinal'

  // ── Zodiac Sign Percent Composition & Weighted Sign Character ──
  const signCounts: Record<string, number> = {}
  const signWeights: Record<string, number> = {}
  let totalWeight = 0

  const BODY_WEIGHTS: Record<string, number> = {
    Sun: 3.0,
    Moon: 2.5,
    Ascendant: 2.0,
    Mercury: 1.5,
    Venus: 1.5,
    Mars: 1.5,
    Jupiter: 1.0,
    Saturn: 1.0,
    Uranus: 0.5,
    Neptune: 0.5,
    Pluto: 0.5,
    Chiron: 0.5,
  }

  for (const p of placements) {
    const normSign = normalizeSign(p.sign)
    signCounts[normSign] = (signCounts[normSign] || 0) + 1
    const w = BODY_WEIGHTS[p.body] || 1.0
    signWeights[normSign] = (signWeights[normSign] || 0) + w
    totalWeight += w
  }

  if (risingSign) {
    const ascSign = normalizeSign(risingSign)
    const w = BODY_WEIGHTS.Ascendant || 2.0
    signWeights[ascSign] = (signWeights[ascSign] || 0) + w
    totalWeight += w
  }

  const totalPlanets = placements.length || 10
  const signComposition: Record<string, number> = {}
  for (const [s, count] of Object.entries(signCounts)) {
    signComposition[s] = Math.round((count / totalPlanets) * 1000) / 10
  }

  const weightedSignComposition: Record<string, number> = {}
  if (totalWeight > 0) {
    for (const [s, w] of Object.entries(signWeights)) {
      weightedSignComposition[s] = Math.round((w / totalWeight) * 1000) / 10
    }
  }

  const hasStoredEsms =
    typeof chart.spiritScore === 'number' &&
    Number.isFinite(chart.spiritScore) &&
    chart.spiritScore > 0 &&
    typeof chart.essenceScore === 'number' &&
    Number.isFinite(chart.essenceScore) &&
    chart.essenceScore > 0 &&
    typeof chart.matterScore === 'number' &&
    Number.isFinite(chart.matterScore) &&
    chart.matterScore > 0 &&
    typeof chart.substanceScore === 'number' &&
    Number.isFinite(chart.substanceScore) &&
    chart.substanceScore > 0

  const esms = hasStoredEsms
    ? {
        spirit: round2(chart.spiritScore!),
        essence: round2(chart.essenceScore!),
        matter: round2(chart.matterScore!),
        substance: round2(chart.substanceScore!),
      }
    : deriveEsmsFromPlacements(placements, date, calcPlanets, {
        sign: risingSign,
        deg: ascendantLon % 30,
        longitude: ascendantLon,
      })

  const kalchm = round2(computeKalchm(esms.spirit, esms.essence, esms.matter, esms.substance))
  const thermo = calculateThermodynamics({
    spirit: esms.spirit,
    essence: esms.essence,
    matter: esms.matter,
    substance: esms.substance,
    fire: elementTally.Fire,
    water: elementTally.Water,
    air: elementTally.Air,
    earth: elementTally.Earth,
  })

  const rawComputedMonica = calculateMonica({
    energy: thermo.gregsEnergy,
    reactivity: thermo.reactivity,
    kalchm,
  })
  const storedMonica =
    typeof chart.monicaConstant === 'number' && Number.isFinite(chart.monicaConstant)
      ? chart.monicaConstant
      : null
  const chartMonica =
    storedMonica !== null
      ? storedMonica
      : rawComputedMonica !== null
        ? round2(rawComputedMonica)
        : null

  let sacred7: Record<string, number> = {}
  let planetary12: Record<string, number> = {}
  if (chartMonica !== null) {
    try {
      const stats = deriveStatsFromChart({
        monicaConstant: chartMonica,
        sunLongitude: absByBody.Sun ?? 0,
        moonLongitude: absByBody.Moon ?? 0,
        mercuryLongitude: absByBody.Mercury ?? 0,
        venusLongitude: absByBody.Venus ?? 0,
        marsLongitude: absByBody.Mars ?? 0,
        ascendantLongitude: ascendantLon,
      }) as unknown as Record<string, number>
      sacred7 = Object.fromEntries(
        SACRED7_KEYS.flatMap(key =>
          typeof stats[key] === 'number' && Number.isFinite(stats[key])
            ? [[key, Math.round(stats[key])]]
            : []
        )
      )
      planetary12 = Object.fromEntries(
        PLANETARY12_KEYS.flatMap(key =>
          typeof stats[key] === 'number' && Number.isFinite(stats[key])
            ? [[key, Math.round(stats[key])]]
            : []
        )
      )
    } catch {
      sacred7 = {}
      planetary12 = {}
    }
  }

  const sect = computeSect(
    absByBody.Sun ?? null,
    ascendantLon,
    placements.find(p => p.body === 'Sun')?.house
  )
  const chartRulerDetail = computeChartRulerDetail(houses, placements, risingSign)
  const dispositors = computeDispositorSummary(placements)
  const stelliums = computeStelliums(placements, extPlacements)
  const aspectPatterns = computeAspectPatterns(placements, planetAspects)
  const { chartShape, shapeNote, hemisphere } = computeChartShapeAndHemisphere(placements)

  return {
    birth: {
      handle: chart.chartName || 'Self · Council Native',
      date: localDateFormatted,
      time: localTimeFormatted,
      tz: tzLabel,
      utc: `${date.getUTCHours().toString().padStart(2, '0')}:${date.getUTCMinutes().toString().padStart(2, '0')} UTC`,
      isoTimestamp,
      place: chart.birthLocation?.name || 'New York, NY, USA',
      lat: `${Math.abs(lat).toFixed(4)}°${lat >= 0 ? 'N' : 'S'}`,
      lon: `${Math.abs(lon).toFixed(4)}°${lon >= 0 ? 'E' : 'W'}`,
      zodiac: 'Tropical',
      houseSystem: houseSystemLabel,
      ephemeris: 'VSOP87 / High-Precision Astronomical Ephemeris',
      bigThree,
    },
    points: allPoints,
    houses,
    aspects,
    synthesis: {
      dominantElement,
      secondaryElement,
      dominantModality,
      chartShape,
      shapeNote,
      hemisphere,
      chartRuler: getRulingPlanet(risingSign),
      chartRulerDetail,
      sect,
      stelliums,
      aspectPatterns,
      dispositors,
      elementTally,
      modalityTally,
      signature: `${dominantElement}-${dominantModality} Core`,
      signComposition,
      weightedSignComposition,
    },
    alchm: {
      elemental: elementTally,
      esms,
      kalchm,
      monica: chartMonica,
      thermodynamics: {
        heat: round2(thermo.heat),
        entropy: round2(thermo.entropy),
        reactivity: round2(thermo.reactivity),
        energy: round2(thermo.gregsEnergy),
        aNumber: round2(esms.spirit + esms.essence + esms.matter + esms.substance),
      },
      sacred7,
      planetary12,
      note: `Verified Ephemeris Calculation. Core elemental tally: Fire ${elementTally.Fire}, Earth ${elementTally.Earth}, Air ${elementTally.Air}, Water ${elementTally.Water}.`,
    },
    synopsis: [
      `Born with Sun in ${bigThree.sun}, Moon in ${bigThree.moon}, and ${bigThree.rising} Ascendant.`,
      `Elemental balance is ${dominantElement}-led (${elementTally[dominantElement]} planets) with strong ${dominantModality} modality emphasis.`,
    ],
  }
}
