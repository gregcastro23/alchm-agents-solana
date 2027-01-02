// Alchemizer Engine
// This module implements the core alchemical calculation system

import { performanceCache, createBirthInfoHash } from './performance-cache'
import { utcDateFromParts } from './enhanced-astronomical-calculator'
import { generateAccurateHoroscope } from './monica/horoscope-generator'
import { recordElementalLogicMode } from './observability'
import { calculateThermodynamics } from './thermodynamics/kalchm'
import {
  aggregateZodiacElementalsV2,
  calculateAlchemicalFromPlanetsDetailedV2,
  isNewYorkSkyDiurnalLite,
  type V2PlanetPosition,
  type V2PlanetPositions,
} from './physicsV2'

// Zodiac signs indexed by number
export const signs: Record<number, string> = {
  0: 'Aries',
  1: 'Taurus',
  2: 'Gemini',
  3: 'Cancer',
  4: 'Leo',
  5: 'Virgo',
  6: 'Libra',
  7: 'Scorpio',
  8: 'Sagittarius',
  9: 'Capricorn',
  10: 'Aquarius',
  11: 'Pisces',
}

// Reverse mapping for convenience
export const signIndices: Record<string, number> = Object.entries(signs).reduce(
  (acc, [key, value]) => ({ ...acc, [value]: parseInt(key) }),
  {}
)

// Planet information including dignity effects and elemental properties
export const planetInfo: Record<string, any> = {
  Sun: {
    'Dignity Effect': {
      Leo: 1,
      Aries: 2,
      Aquarius: -1,
      Libra: -2,
    },
    Elements: ['Fire', 'Fire'],
    Alchemy: {
      Spirit: 1,
      Essence: 0,
      Matter: 0,
      Substance: 0,
    },
    'Diurnal Element': 'Fire',
    'Nocturnal Element': 'Fire',
  },
  Moon: {
    'Dignity Effect': {
      Cancer: 1,
      Taurus: 2,
      Capricorn: -1,
      Scorpio: -2,
    },
    Elements: ['Water', 'Water'],
    Alchemy: {
      Spirit: 0,
      Essence: 1,
      Matter: 1,
      Substance: 0,
    },
    'Diurnal Element': 'Water',
    'Nocturnal Element': 'Water',
  },
  Mercury: {
    'Dignity Effect': {
      Gemini: 1,
      Virgo: 3,
      Sagittarius: 1,
      Pisces: -3,
    },
    Elements: ['Air', 'Earth'],
    Alchemy: {
      Spirit: 1,
      Essence: 0,
      Matter: 0,
      Substance: 1,
    },
    'Diurnal Element': 'Air',
    'Nocturnal Element': 'Earth',
  },
  Venus: {
    'Dignity Effect': {
      Libra: 1,
      Taurus: 1,
      Pisces: 2,
      Aries: -1,
      Scorpio: -1,
      Virgo: -2,
    },
    Elements: ['Water', 'Earth'],
    Alchemy: {
      Spirit: 0,
      Essence: 1,
      Matter: 1,
      Substance: 0,
    },
    'Diurnal Element': 'Water',
    'Nocturnal Element': 'Earth',
  },
  Mars: {
    'Dignity Effect': {
      Aries: 1,
      Scorpio: 1,
      Capricorn: 2,
      Taurus: -1,
      Libra: -1,
      Cancer: -2,
    },
    Elements: ['Fire', 'Water'],
    Alchemy: {
      Spirit: 0,
      Essence: 1,
      Matter: 1,
      Substance: 0,
    },
    'Diurnal Element': 'Fire',
    'Nocturnal Element': 'Water',
  },
  Jupiter: {
    'Dignity Effect': {
      Pisces: 1,
      Sagittarius: 1,
      Cancer: 2,
      Gemini: -1,
      Virgo: -1,
      Capricorn: -2,
    },
    Elements: ['Air', 'Fire'],
    Alchemy: {
      Spirit: 1,
      Essence: 1,
      Matter: 0,
      Substance: 0,
    },
    'Diurnal Element': 'Air',
    'Nocturnal Element': 'Fire',
  },
  Saturn: {
    'Dignity Effect': {
      Aquarius: 1,
      Capricorn: 1,
      Libra: 2,
      Cancer: -1,
      Leo: -1,
      Aries: -2,
    },
    Elements: ['Air', 'Earth'],
    Alchemy: {
      Spirit: 1,
      Essence: 0,
      Matter: 1,
      Substance: 0,
    },
    'Diurnal Element': 'Air',
    'Nocturnal Element': 'Earth',
  },
  Uranus: {
    'Dignity Effect': {
      Aquarius: 1,
      Scorpio: 2,
      Taurus: -3,
    },
    Elements: ['Water', 'Air'],
    Alchemy: {
      Spirit: 0,
      Essence: 1,
      Matter: 1,
      Substance: 0,
    },
    'Diurnal Element': 'Water',
    'Nocturnal Element': 'Air',
  },
  Neptune: {
    'Dignity Effect': {
      Pisces: 1,
      Cancer: 2,
      Virgo: -1,
      Capricorn: -2,
    },
    Elements: ['Water', 'Water'],
    Alchemy: {
      Spirit: 0,
      Essence: 1,
      Matter: 0,
      Substance: 1,
    },
    'Diurnal Element': 'Water',
    'Nocturnal Element': 'Water',
  },
  Pluto: {
    'Dignity Effect': {
      Scorpio: 1,
      Leo: 2,
      Taurus: -1,
      Aquarius: -2,
    },
    Elements: ['Earth', 'Water'],
    Alchemy: {
      Spirit: 0,
      Essence: 1,
      Matter: 1,
      Substance: 0,
    },
    'Diurnal Element': 'Earth',
    'Nocturnal Element': 'Water',
  },
  Ascendant: {
    'Diurnal Element': 'Earth',
    'Nocturnal Element': 'Earth',
  },
}

// Sign information
export const signInfo: Record<string, any> = {
  Aries: {
    Element: 'Fire',
    Ruler: 'Mars',
    Modality: 'Cardinal',
  },
  Taurus: {
    Element: 'Earth',
    Ruler: 'Venus',
    Modality: 'Fixed',
  },
  Gemini: {
    Element: 'Air',
    Ruler: 'Mercury',
    Modality: 'Mutable',
  },
  Cancer: {
    Element: 'Water',
    Ruler: 'Moon',
    Modality: 'Cardinal',
  },
  Leo: {
    Element: 'Fire',
    Ruler: 'Sun',
    Modality: 'Fixed',
  },
  Virgo: {
    Element: 'Earth',
    Ruler: 'Mercury',
    Modality: 'Mutable',
  },
  Libra: {
    Element: 'Air',
    Ruler: 'Venus',
    Modality: 'Cardinal',
  },
  Scorpio: {
    Element: 'Water',
    Ruler: 'Mars',
    Modality: 'Fixed',
  },
  Sagittarius: {
    Element: 'Fire',
    Ruler: 'Jupiter',
    Modality: 'Mutable',
  },
  Capricorn: {
    Element: 'Earth',
    Ruler: 'Saturn',
    Modality: 'Cardinal',
  },
  Aquarius: {
    Element: 'Air',
    Ruler: 'Saturn',
    Modality: 'Fixed',
  },
  Pisces: {
    Element: 'Water',
    Ruler: 'Jupiter',
    Modality: 'Mutable',
  },
}

// Helper function to capitalize strings
export function capitalize(string: string): string {
  return string.charAt(0).toUpperCase() + string.slice(1)
}

// Create an empty element object
export function createElementObject(): Record<string, number> {
  return {
    Fire: 0,
    Water: 0,
    Air: 0,
    Earth: 0,
  }
}

// Combine two element objects
export function combineElementObjects(
  element_object_1: Record<string, number>,
  element_object_2: Record<string, number>
): Record<string, number> {
  const combined_object = createElementObject()
  combined_object['Fire'] = element_object_1['Fire'] + element_object_2['Fire']
  combined_object['Water'] = element_object_1['Water'] + element_object_2['Water']
  combined_object['Air'] = element_object_1['Air'] + element_object_2['Air']
  combined_object['Earth'] = element_object_1['Earth'] + element_object_2['Earth']
  return combined_object
}

// Get ranking of elements by value
export function getElementRanking(
  element_object: Record<string, number>,
  rank = 1
): Record<number, string> {
  const element_rank_dict: Record<number, string> = {
    1: '',
    2: '',
    3: '',
    4: '',
  }

  let largest_element_value = -Infinity
  let largest_element = ''

  // Find the largest element
  for (const element in element_object) {
    if (element_object[element] > largest_element_value) {
      largest_element_value = element_object[element]
      largest_element = element
    }
  }

  element_rank_dict[1] = largest_element

  // For a complete implementation, you would continue to find 2nd, 3rd, and 4th
  // largest elements, but this simplified version just returns the dominant element

  return element_rank_dict
}

// Get sum of all element values
export function getAbsoluteElementValue(element_object: Record<string, number>): number {
  return (
    element_object['Fire'] +
    element_object['Water'] +
    element_object['Air'] +
    element_object['Earth']
  )
}

// Calculate elemental compatibility according to elementallogic principles
export function getElementalCompatibility(element1: string, element2: string): number {
  // Same element has highest compatibility
  if (element1 === element2) {
    return 0.9 // Same element has high compatibility
  }

  // All different element combinations have good compatibility
  return 0.7 // Different elements have good compatibility
}

// Get the complementary element (according to elementallogic, each element complements itself)
export function getComplementaryElement(element: string): string {
  return element // Each element complements itself most strongly
}

// Main alchemizer function
export function alchemize(
  birth_info: Record<string, any>,
  horoscope_dict: Record<string, any>
): Record<string, any> {
  // Feature flag: additive-only elemental logic (no negative penalties)
  // Prefer env var if present; default false to preserve legacy behavior until rollout
  // Runtime UI override via localStorage if available
  let uiOverride: boolean | null = null
  try {
    if (typeof window !== 'undefined' && window?.localStorage) {
      const v = window.localStorage.getItem('additiveOnlyElements')
      if (v === 'true') uiOverride = true
      else if (v === 'false') uiOverride = false
    }
  } catch {
    // localStorage may be unavailable (SSR/private mode) — fall back to the env flag.
  }

  const envFlag =
    (typeof process !== 'undefined' &&
      process.env?.NEXT_PUBLIC_ADDITIVE_ONLY_ELEMENTS === 'true') ||
    false
  const ADDITIVE_ONLY_ELEMENTS = uiOverride !== null ? uiOverride : envFlag
  // Emit analytics for A/B tracking
  recordElementalLogicMode(ADDITIVE_ONLY_ELEMENTS ? 'additive' : 'legacy')
  // Check cache first
  const birthInfoHash = createBirthInfoHash(birth_info)
  const cachedResult = performanceCache.getAlchemicalData(birthInfoHash)
  if (cachedResult) {
    return cachedResult
  }

  // Simplified implementation for UI integration
  const horoscope = horoscope_dict['tropical'] || horoscope_dict

  // Determine UTC-safe solar altitude sect via NEW_YORK_OBSERVER
  const birthYear = typeof birth_info?.year === 'number' ? birth_info.year : 2000
  const birthMonth = typeof birth_info?.month === 'number' ? birth_info.month : 1
  const birthDay = typeof birth_info?.day === 'number' ? birth_info.day : 1
  const birthHour = typeof birth_info?.hour === 'number' ? birth_info.hour : 12
  const birthMinute = typeof birth_info?.minute === 'number' ? birth_info.minute : 0
  const birthUtcDate = utcDateFromParts(birthYear, birthMonth, birthDay, birthHour, birthMinute)
  const isDiurnal = isNewYorkSkyDiurnalLite(birthUtcDate)
  const diurnal_or_nocturnal = isDiurnal ? 'Diurnal' : 'Nocturnal'

  // Create metadata and initial alchmInfo structure
  const metadata: Record<string, any> = {
    name: 'Alchm NFT',
    description:
      'Alchm is unlike any other NFT collection on Earth. Just like people, no two Alchm NFTs are the same, and there is no limit on how many can exist. Your Alchm NFT has no random features, and is completely customized and unique to you. By minting, you gain permanent access to limitless information about your astrology and identity through our sites and apps.',
    attributes: [],
  }

  // Initialize the alchemical information object
  const alchmInfo: Record<string, any> = {
    physicsVersion: 'esms-v2.0',
    'Sun Sign': '',
    'Major Arcana': { Sun: '', Ascendant: '' },
    'Minor Arcana': { Decan: '', Cusp: 'None' },
    'Alchemy Effects': {
      'Total Spirit': 0,
      'Total Essence': 0,
      'Total Day Essence': 0,
      'Total Matter': 0,
      'Total Substance': 0,
      'Total Night Essence': 0,
    },
    'Chart Ruler': '',
    'Total Dignity Effect': createElementObject(),
    'Total Decan Effect': createElementObject(),
    'Total Degree Effect': createElementObject(),
    'Total Aspect Effect': createElementObject(),
    'Total Elemental Effect': createElementObject(),
    'Total Effect Value': createElementObject(),
    'Dominant Element': '',
    'Total Chart Absolute Effect': 0,
    Heat: 0,
    Entropy: 0,
    Reactivity: 0,
    Energy: 0,
    '# Cardinal': 0,
    '# Fixed': 0,
    '# Mutable': 0,
    '% Cardinal': 0,
    '% Fixed': 0,
    '% Mutable': 0,
    'Dominant Modality': '',
    'All Conjunctions': [],
    'All Trines': [],
    'All Squares': [],
    'All Oppositions': [],
    Stelliums: [],
    Signs: {},
    Planets: {},
  }

  // Initialize the Signs and Planets objects
  Object.values(signs).forEach(sign => {
    alchmInfo['Signs'][sign] = {}
  })

  Object.keys(planetInfo).forEach(planet => {
    alchmInfo['Planets'][planet] = {}
  })

  if (!alchmInfo['Planets']['Ascendant']) {
    alchmInfo['Planets']['Ascendant'] = {}
  }

  const v2Positions: V2PlanetPositions = {}

  // Process Ascendant information first (if available — never fabricate)
  if (horoscope.Ascendant?.Sign?.label) {
    const rising_sign = horoscope.Ascendant.Sign.label
    const rising_element = signInfo[rising_sign]?.Element || 'Earth'
    const ascDegreeRaw =
      horoscope.Ascendant?.degrees ??
      horoscope.Ascendant?.degree ??
      horoscope.Ascendant?.ChartPosition?.Ecliptic?.ArcDegreesFormatted30
    const ascDegreeParsed =
      typeof ascDegreeRaw === 'number'
        ? ascDegreeRaw
        : typeof ascDegreeRaw === 'string'
          ? parseFloat(ascDegreeRaw)
          : NaN

    alchmInfo['Planets']['Ascendant']['Sign'] = rising_sign
    alchmInfo['Planets']['Ascendant']['Element'] = rising_element
    alchmInfo['Planets']['Ascendant']['Diurnal Element'] = rising_element
    alchmInfo['Planets']['Ascendant']['Nocturnal Element'] = rising_element
    if (signInfo[rising_sign]?.['Major Tarot Card']) {
      alchmInfo['Major Arcana']['Ascendant'] = signInfo[rising_sign]['Major Tarot Card']
    }

    const ascPos: V2PlanetPosition = { sign: String(rising_sign).toLowerCase() }
    if (Number.isFinite(ascDegreeParsed)) {
      ascPos.degree = ascDegreeParsed
    }
    v2Positions['Ascendant'] = ascPos
  }

  // Process Sun placement to get Sun Sign and Chart Ruler
  let sun_sign = ''
  if (horoscope.CelestialBodies?.all) {
    const sunData = horoscope.CelestialBodies.all.find((p: any) => p.label === 'Sun')
    if (sunData?.Sign?.label) {
      sun_sign = sunData.Sign.label
      alchmInfo['Sun Sign'] = sun_sign
      alchmInfo['Chart Ruler'] = signInfo[sun_sign]?.Ruler || ''

      if (signInfo[sun_sign]?.['Major Tarot Card']) {
        alchmInfo['Major Arcana']['Sun'] = signInfo[sun_sign]['Major Tarot Card']
      }
    }
  }

  // Build V2 positions and preserve modality / sign metadata from horoscope
  if (horoscope.CelestialBodies?.all) {
    horoscope.CelestialBodies.all.forEach((planet_data: any) => {
      const planet = planet_data.label
      const sign = planet_data.Sign?.label

      if (planet && sign && signInfo[sign]) {
        const element = signInfo[sign].Element
        const modality = signInfo[sign].Modality

        if (modality === 'Cardinal') alchmInfo['# Cardinal'] += 1
        else if (modality === 'Fixed') alchmInfo['# Fixed'] += 1
        else if (modality === 'Mutable') alchmInfo['# Mutable'] += 1

        if (!alchmInfo['Planets'][planet]) {
          alchmInfo['Planets'][planet] = {}
        }
        alchmInfo['Planets'][planet]['Sign'] = sign
        alchmInfo['Planets'][planet]['Element'] = element

        const bodyKey = String(planet).toLowerCase()
        const rawArc =
          planet_data.degrees ??
          planet_data.degree ??
          horoscope.CelestialBodies?.[bodyKey]?.ChartPosition?.Ecliptic?.ArcDegreesFormatted30
        const parsedDegree =
          typeof rawArc === 'number'
            ? rawArc
            : typeof rawArc === 'string'
              ? parseFloat(rawArc)
              : NaN
        const rawLon = planet_data.exactLongitude ?? planet_data.longitude
        const rawSpeed = planet_data.longitudeSpeed ?? planet_data.speed
        const rawDist = planet_data.distance ?? planet_data.distanceAu

        const v2Pos: V2PlanetPosition = { sign: String(sign).toLowerCase() }
        if (Number.isFinite(parsedDegree)) {
          v2Pos.degree = ((parsedDegree % 30) + 30) % 30
        }
        if (typeof rawLon === 'number' && Number.isFinite(rawLon)) {
          v2Pos.exactLongitude = rawLon
        }
        if (typeof rawSpeed === 'number' && Number.isFinite(rawSpeed)) {
          v2Pos.longitudeSpeed = rawSpeed
        }
        if (typeof rawDist === 'number' && Number.isFinite(rawDist) && rawDist > 0) {
          v2Pos.distance = rawDist
        }
        v2Positions[planet] = v2Pos
      }
    })
  }

  // Canonical esms-v2.0 three-layer calculation (zero v1 fallback math)
  const detail = calculateAlchemicalFromPlanetsDetailedV2(v2Positions, isDiurnal, {
    injectAscendant: true,
  })
  const elemPositions: V2PlanetPositions = detail.ascendantInjected
    ? { ...v2Positions, Ascendant: { sign: 'aries', degree: 0 } }
    : v2Positions
  const elementals = aggregateZodiacElementalsV2(elemPositions, isDiurnal)

  alchmInfo['Total Effect Value'] = {
    Fire: elementals.Fire,
    Water: elementals.Water,
    Air: elementals.Air,
    Earth: elementals.Earth,
  }
  alchmInfo['Dominant Element'] = getElementRanking(alchmInfo['Total Effect Value'])[1]

  alchmInfo['esmsResidual'] = detail.residual
  alchmInfo['Alchemy Effects'] = {
    'Total Spirit': detail.totals.Spirit,
    'Total Essence': detail.totals.Essence,
    'Total Day Essence': isDiurnal ? detail.totals.Essence : 0,
    'Total Matter': detail.totals.Matter,
    'Total Substance': detail.totals.Substance,
    'Total Night Essence': isDiurnal ? 0 : detail.totals.Essence,
    'A #':
      detail.totals.Spirit + detail.totals.Essence + detail.totals.Matter + detail.totals.Substance,
    Residual: detail.residual,
  }

  for (const [body, contrib] of Object.entries(detail.perPlanet)) {
    if (!alchmInfo['Planets'][body]) {
      alchmInfo['Planets'][body] = {}
    }
    alchmInfo['Planets'][body]['Total Effect Multiplier'] = contrib.dignityMultiplier
    alchmInfo['Planets'][body]['Alchemy Effects'] = {
      Spirit: contrib.esms.Spirit,
      Essence: contrib.esms.Essence,
      Matter: contrib.esms.Matter,
      Substance: contrib.esms.Substance,
      dignityType: contrib.dignityType,
      dignityMultiplier: contrib.dignityMultiplier,
    }
  }

  for (const aspect of detail.aspects) {
    const summary = {
      Planets: [aspect.planet1, aspect.planet2],
      type: aspect.type,
      orb: aspect.orb,
      kinematicState: aspect.kinematicState,
      delta: aspect.delta,
    }
    if (aspect.type === 'conjunction') alchmInfo['All Conjunctions'].push(summary)
    else if (aspect.type === 'trine') alchmInfo['All Trines'].push(summary)
    else if (aspect.type === 'square') alchmInfo['All Squares'].push(summary)
    else if (aspect.type === 'opposition') alchmInfo['All Oppositions'].push(summary)
  }

  // Calculate percentages for modalities
  const total_planets = alchmInfo['# Cardinal'] + alchmInfo['# Fixed'] + alchmInfo['# Mutable']
  if (total_planets > 0) {
    alchmInfo['% Cardinal'] = alchmInfo['# Cardinal'] / total_planets
    alchmInfo['% Fixed'] = alchmInfo['# Fixed'] / total_planets
    alchmInfo['% Mutable'] = alchmInfo['# Mutable'] / total_planets

    if (
      alchmInfo['% Cardinal'] >= alchmInfo['% Fixed'] &&
      alchmInfo['% Cardinal'] >= alchmInfo['% Mutable']
    ) {
      alchmInfo['Dominant Modality'] = 'Cardinal'
    } else if (
      alchmInfo['% Fixed'] >= alchmInfo['% Cardinal'] &&
      alchmInfo['% Fixed'] >= alchmInfo['% Mutable']
    ) {
      alchmInfo['Dominant Modality'] = 'Fixed'
    } else {
      alchmInfo['Dominant Modality'] = 'Mutable'
    }
  }

  // Canonical thermodynamics over esms-v2.0 totals and decan-modulated elementals
  const thermodynamics = calculateThermodynamics({
    spirit: detail.totals.Spirit,
    essence: detail.totals.Essence,
    matter: detail.totals.Matter,
    substance: detail.totals.Substance,
    fire: elementals.Fire,
    water: elementals.Water,
    air: elementals.Air,
    earth: elementals.Earth,
  })

  alchmInfo['Heat'] = thermodynamics.heat || 0
  alchmInfo['Entropy'] = thermodynamics.entropy || 0
  alchmInfo['Reactivity'] = thermodynamics.reactivity || 0
  alchmInfo['Energy'] = thermodynamics.gregsEnergy || 0
  alchmInfo['diurnal_or_nocturnal'] = diurnal_or_nocturnal

  // Cache the result before returning
  performanceCache.setAlchemicalData(birthInfoHash, alchmInfo)

  return alchmInfo
}

// Function to generate alchemical data for the current moment
// Simple cache for current moment calculations (5-minute TTL)
const currentMomentCache = new Map<string, { data: any; timestamp: number }>()
const CACHE_TTL = 5 * 60 * 1000 // 5 minutes

export async function generateAlchmForCurrentMoment(): Promise<Record<string, any>> {
  try {
    console.log('Generating alchemical data for current moment...')

    // Get current date and time
    const now = new Date()

    // Create cache key (rounded to 5-minute intervals for efficiency)
    const roundedTime = Math.floor(now.getTime() / (5 * 60 * 1000)) * (5 * 60 * 1000)
    const cacheKey = `current-moment-${roundedTime}`

    // Check cache first
    const cached = currentMomentCache.get(cacheKey)
    if (cached && now.getTime() - cached.timestamp < CACHE_TTL) {
      console.log('Using cached alchemical data for current moment')
      return cached.data
    }

    // Format UTC date & time for sect consistency
    const year = now.getUTCFullYear()
    const month = String(now.getUTCMonth() + 1).padStart(2, '0')
    const day = String(now.getUTCDate()).padStart(2, '0')
    const hour = String(now.getUTCHours()).padStart(2, '0')
    const minute = String(now.getUTCMinutes()).padStart(2, '0')

    const currentMomentInfo = {
      year,
      month: parseInt(month),
      day: parseInt(day),
      hour: parseInt(hour),
      minute: parseInt(minute),
      latitude: 40.7128,
      longitude: -74.006,
    }

    const { getCurrentPlanetaryPositions } = await import('./calculate-transits')
    const currentPositions = getCurrentPlanetaryPositions(now)

    if (!currentPositions || Object.keys(currentPositions).length === 0) {
      throw new Error('Failed to get current planetary positions')
    }

    const tenPlanets = [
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
    ] as const
    const bodyEntries = tenPlanets
      .filter(planet => Boolean(currentPositions[planet]?.sign))
      .map((planet, idx) => {
        const pos = currentPositions[planet]
        return {
          label: planet,
          Sign: { label: pos.sign },
          House: { label: String((idx % 12) + 1) },
          degrees: pos.degree,
          longitude: pos.longitude,
          speed: pos.speed,
        }
      })

    const chartPositions: Record<string, any> = { all: bodyEntries }
    for (const entry of bodyEntries) {
      chartPositions[entry.label.toLowerCase()] = {
        ChartPosition: {
          Ecliptic: {
            ArcDegreesFormatted30: `${entry.degrees ?? 0}°`,
          },
        },
      }
    }

    const horoscope = {
      tropical: {
        ...(currentPositions['Ascendant']?.sign
          ? { Ascendant: { Sign: { label: currentPositions['Ascendant'].sign } } }
          : {}),
        CelestialBodies: chartPositions,
        Aspects: {
          points: generateCurrentAspects(currentPositions),
        },
      },
    }

    console.log('Calculating alchemical data...')
    // Calculate alchemical data using the alchemize function
    const alchmData = alchemize(currentMomentInfo, horoscope)

    // Log the calculated values
    console.log('Alchemical calculations complete:')
    console.log(`Spirit: ${alchmData['Alchemy Effects']['Total Spirit']}`)
    console.log(`Essence: ${alchmData['Alchemy Effects']['Total Essence']}`)
    console.log(`Matter: ${alchmData['Alchemy Effects']['Total Matter']}`)
    console.log(`Substance: ${alchmData['Alchemy Effects']['Total Substance']}`)

    // Cache the result for future requests
    currentMomentCache.set(cacheKey, {
      data: alchmData,
      timestamp: now.getTime(),
    })

    // Clean up old cache entries (keep only last 10)
    if (currentMomentCache.size > 10) {
      const oldestKey = currentMomentCache.keys().next().value
      if (oldestKey !== undefined) currentMomentCache.delete(oldestKey)
    }

    return alchmData
  } catch (error) {
    console.error('Error generating alchemical data:', error)
    throw error
  }
}

// Helper function to generate aspects based on current planetary positions
function generateCurrentAspects(positions: Record<string, any>): Record<string, any> {
  const aspects: Record<string, any> = {}
  const planets = [
    'sun',
    'moon',
    'mercury',
    'venus',
    'mars',
    'jupiter',
    'saturn',
    'uranus',
    'neptune',
    'pluto',
  ]

  // Initialize aspect arrays for each planet
  planets.forEach(planet => {
    aspects[planet] = []
  })

  // Calculate aspects between planets
  for (let i = 0; i < planets.length; i++) {
    const planet1 = planets[i]
    const planet1Cap = planet1.charAt(0).toUpperCase() + planet1.slice(1)

    for (let j = i + 1; j < planets.length; j++) {
      const planet2 = planets[j]
      const planet2Cap = planet2.charAt(0).toUpperCase() + planet2.slice(1)

      // Skip if either planet's position is missing
      if (!positions[planet1Cap] || !positions[planet2Cap]) continue

      // Get sign indices (0-11 for Aries-Pisces)
      const signIndices = getSignIndices()
      const planet1SignIndex = signIndices[positions[planet1Cap].sign] || 0
      const planet2SignIndex = signIndices[positions[planet2Cap].sign] || 0

      // Calculate aspect type based on sign relationship
      const difference = Math.abs(planet1SignIndex - planet2SignIndex)

      let aspectType = ''

      // Simple aspect calculation based on sign relationships
      if (difference === 0) {
        aspectType = 'conjunction'
      } else if (difference === 4 || difference === 8) {
        aspectType = 'trine'
      } else if (difference === 3 || difference === 9) {
        aspectType = 'square'
      } else if (difference === 6) {
        aspectType = 'opposition'
      } else {
        continue // No significant aspect
      }

      // Add the aspect to both planets' arrays
      aspects[planet1].push({
        aspectKey: aspectType,
        point1Label: planet1Cap,
        point2Label: planet2Cap,
      })

      aspects[planet2].push({
        aspectKey: aspectType,
        point1Label: planet2Cap,
        point2Label: planet1Cap,
      })
    }
  }

  return aspects
}

// Helper function to get sign indices
function getSignIndices(): Record<string, number> {
  return {
    Aries: 0,
    Taurus: 1,
    Gemini: 2,
    Cancer: 3,
    Leo: 4,
    Virgo: 5,
    Libra: 6,
    Scorpio: 7,
    Sagittarius: 8,
    Capricorn: 9,
    Aquarius: 10,
    Pisces: 11,
  }
}

// Export the main alchemizer function
const alchemizerExport = { alchemize, generateAlchmForCurrentMoment }
export default alchemizerExport

// Generate alchemical data for a provided birth date/time/location
// Accepts flexible string inputs and normalizes to BirthInfo used by horoscope generator
export async function generateAlchmForBirthInfo(input: {
  birthDate: string // YYYY-MM-DD or any Date-parsable string
  birthTime?: string // HH:MM
  birthLocation?: string // Optional (not geocoded in this helper)
}): Promise<Record<string, any>> {
  try {
    const dateObj = new Date(input.birthDate)
    if (isNaN(dateObj.getTime())) {
      // Try manual parse for YYYY-MM-DD
      const [y, m, d] = input.birthDate.split('-').map(v => parseInt(v, 10))
      if (!y || !m || !d) throw new Error('Invalid birthDate format')
      // month expected 1-12 by horoscope generator
      dateObj.setFullYear(y)
      dateObj.setMonth(m - 1)
      dateObj.setDate(d)
    }

    const time = input.birthTime || '12:00'
    const [hhStr, mmStr] = time.split(':')
    const hour = Math.max(0, Math.min(23, parseInt(hhStr || '12', 10)))
    const minute = Math.max(0, Math.min(59, parseInt(mmStr || '0', 10)))

    const year = dateObj.getFullYear()
    const month = dateObj.getMonth() + 1 // horoscope generator expects 1-12
    const day = dateObj.getDate()

    const birthInfo = {
      year,
      month,
      day,
      hour,
      minute,
      // Default coordinates; future enhancement: parse input.birthLocation
      latitude: 0,
      longitude: 0,
    }

    const horoscope = generateAccurateHoroscope(birthInfo as any)
    const alchmData = alchemize(birthInfo as any, horoscope as any)
    return alchmData
  } catch (error) {
    console.error('generateAlchmForBirthInfo error:', error)
    // Provide a minimal fallback to avoid breaking callers
    return {
      'Alchemy Effects': {
        'Total Spirit': 0,
        'Total Essence': 0,
        'Total Matter': 0,
        'Total Substance': 0,
        'A #': 0,
      },
      'Total Effect Value': createElementObject(),
      'Dominant Element': 'Fire',
      Heat: 0,
      Entropy: 0,
      Reactivity: 0,
      Energy: 0,
    }
  }
}
