import { logger } from '../utils/logger.js'
import { alchemize as alchemizeCore } from '../lib/alchemizer-core.js'
import { cacheService } from './cache.js'
import { swissEphemerisService } from './swiss-ephemeris.js'
import {
  calculateAlchemicalFromPlanetsDetailedV2,
  isNewYorkSkyDiurnalLite,
  type V2PlanetPositions,
} from '../lib/physicsV2/index.js'

const ZODIAC_SIGNS_LOWER = [
  'aries',
  'taurus',
  'gemini',
  'cancer',
  'leo',
  'virgo',
  'libra',
  'scorpio',
  'sagittarius',
  'capricorn',
  'aquarius',
  'pisces',
] as const

const EPHEMERIS_KEY_TO_BODY: Record<string, string> = {
  sun: 'Sun',
  moon: 'Moon',
  mercury: 'Mercury',
  venus: 'Venus',
  mars: 'Mars',
  jupiter: 'Jupiter',
  saturn: 'Saturn',
  uranus: 'Uranus',
  neptune: 'Neptune',
  pluto: 'Pluto',
}

function resolveUtcDateFromBirthData(birthData: SimpleBirthData | FullBirthInfo): Date {
  const b = birthData as Record<string, any>
  if (typeof b.year === 'number' && typeof b.month === 'number') {
    const dt = new Date(
      Date.UTC(b.year, b.month - 1, b.day ?? 1, b.hour ?? 12, b.minute ?? 0, 0)
    )
    if (!Number.isNaN(dt.getTime())) return dt
  }
  if (typeof b.birthDate === 'string' && b.birthDate.trim()) {
    const time =
      typeof b.birthTime === 'string' && b.birthTime.trim() ? b.birthTime.trim() : '12:00'
    const normalizedTime = time.length === 5 ? `${time}:00` : time
    const dt = new Date(`${b.birthDate.trim()}T${normalizedTime}Z`)
    if (!Number.isNaN(dt.getTime())) return dt
  }
  throw new Error('Unable to resolve UTC date from birthData for esms-v2.0 calculation')
}

function buildV2PositionsAtDate(date: Date): V2PlanetPositions {
  const raw = swissEphemerisService.getPlanetaryPositions(date)
  const positions: V2PlanetPositions = {}
  for (const [key, body] of Object.entries(EPHEMERIS_KEY_TO_BODY)) {
    const pos = raw[key]
    if (!pos || !Number.isFinite(pos.longitude)) continue
    const normLon = ((pos.longitude % 360) + 360) % 360
    const signIdx = Math.floor(normLon / 30) % 12
    positions[body] = {
      sign: ZODIAC_SIGNS_LOWER[signIdx],
      degree: normLon % 30,
      exactLongitude: normLon,
      longitudeSpeed: pos.speed,
      distance: pos.distance,
    }
  }
  return positions
}

export interface AlchemicalElements {
  spirit: number
  essence: number
  matter: number
  substance: number
  aNumber: number
}

export interface ElementalTokens {
  spirit: number
  essence: number
  matter: number
  substance: number
}

export interface TokenEquilibrium {
  goldenRatio: number
  elementalHarmony: number
  planetaryDignity: number
  overallHealth: number
}

export interface PlanetaryPosition {
  planet: string
  sign: string
  degree: number
  retrograde: boolean
}

/**
 * Validate token equilibrium according to traditional elemental derivations
 */
export function validateTokenEquilibrium(tokens: ElementalTokens): TokenEquilibrium {
  const { spirit, essence, matter, substance } = tokens

  // Canonical esms-v2.0 planetary correspondences:
  // - Spirit: Sun, Mercury, Jupiter, Saturn (diurnal), Night Moon
  // - Essence: Day Moon, Venus, Mars (nocturnal), Jupiter, Saturn (nocturnal), Neptune, Pluto
  // - Matter: Moon, Venus, Mars, Uranus, Pluto
  // - Substance: Mercury, Neptune

  // Validate natural elemental flow rather than forced equilibrium
  // Elements should reflect planetary influences, not mathematical balance

  // Golden ratio as aspirational harmony (φ ≈ 1.618) between complementary pairs
  const spiritEssenceRatio = spirit / Math.max(essence, 0.001)
  const matterSubstanceRatio = matter / Math.max(substance, 0.001)
  const goldenRatioDeviation =
    Math.abs(spiritEssenceRatio - 1.618) + Math.abs(matterSubstanceRatio - 1.618)

  // Natural elemental harmony - elements complement rather than balance
  // Spirit and Essence work together, Matter and Substance work together
  const elementalHarmony = Math.abs(spirit - essence) + Math.abs(matter - substance)

  // Planetary dignity influence based on traditional rulerships
  // Higher values indicate stronger traditional correspondences
  const planetaryDignity = spirit * 1.0 + essence * 1.2 + matter * 1.1 + substance * 0.9

  // Overall elemental health based on individual element vitality
  const overallHealth = (tokens.spirit + tokens.essence + tokens.matter + tokens.substance) / 4

  return {
    goldenRatio: goldenRatioDeviation,
    elementalHarmony,
    planetaryDignity,
    overallHealth,
  }
}

/**
 * Calculate stabilization adjustments for imbalanced tokens
 */
export function calculateStabilizationAdjustment(
  tokens: ElementalTokens
): Partial<ElementalTokens> {
  const adjustment: Partial<ElementalTokens> = {}

  // Healthy ranges recalibrated for esms-v2.0 canonical magnitudes
  const tokenStabilization = {
    spirit: { min: 0.5, max: 5.0, equilibrium: 2.5 },
    essence: { min: 0.5, max: 4.5, equilibrium: 2.0 },
    matter: { min: 0.5, max: 4.5, equilibrium: 2.0 },
    substance: { min: 0.25, max: 2.5, equilibrium: 1.0 },
  }

  // Individual element stabilization based on planetary rulership ranges
  Object.entries(tokenStabilization).forEach(([element, bounds]) => {
    const elementKey = element as keyof ElementalTokens
    const currentValue = tokens[elementKey]

    // Check if element is outside healthy bounds
    if (currentValue < bounds.min) {
      // Element is deficient - gently increase toward equilibrium
      const deficit = bounds.equilibrium - currentValue
      adjustment[elementKey] = currentValue + deficit * 0.3 // 30% correction
    } else if (currentValue > bounds.max) {
      // Element is excessive - gently decrease toward equilibrium
      const excess = currentValue - bounds.equilibrium
      adjustment[elementKey] = currentValue - excess * 0.2 // 20% correction
    }
  })

  // Validate adjustments don't create new imbalances
  // Ensure adjustments respect elemental relationships
  if (adjustment.spirit && adjustment.essence) {
    // Spirit and Essence should maintain complementary relationship
    const spiritAdjustment = adjustment.spirit - tokens.spirit
    const essenceAdjustment = adjustment.essence - tokens.essence

    if (Math.abs(spiritAdjustment - essenceAdjustment) > 1.0) {
      // Adjustments are too divergent - harmonize them
      const averageAdjustment = (spiritAdjustment + essenceAdjustment) / 2
      adjustment.spirit = tokens.spirit + averageAdjustment
      adjustment.essence = tokens.essence + averageAdjustment
    }
  }

  if (adjustment.matter && adjustment.substance) {
    // Matter and Substance should maintain complementary relationship
    const matterAdjustment = adjustment.matter - tokens.matter
    const substanceAdjustment = adjustment.substance - tokens.substance

    if (Math.abs(matterAdjustment - substanceAdjustment) > 1.0) {
      // Adjustments are too divergent - harmonize them
      const averageAdjustment = (matterAdjustment + substanceAdjustment) / 2
      adjustment.matter = tokens.matter + averageAdjustment
      adjustment.substance = tokens.substance + averageAdjustment
    }
  }

  // Final bounds check
  Object.keys(adjustment).forEach(key => {
    const tokenKey = key as keyof ElementalTokens
    const value = adjustment[tokenKey]!
    const bounds = tokenStabilization[tokenKey]

    // Ensure final values are within absolute bounds
    if (value < bounds.min) adjustment[tokenKey] = bounds.min
    if (value > bounds.max) adjustment[tokenKey] = bounds.max
  })

  return adjustment
}

export async function generateAlchmForCurrentMoment(): Promise<any> {
  const cacheKey = 'alchm:current-moment:esms-v2.0'
  const cacheTTL = 300 // 5 minutes

  try {
    const cached = await cacheService.get(cacheKey)
    if (cached) {
      logger.debug('Returning cached current moment esms-v2.0 alchemical values')
      return cached
    }

    const now = new Date()
    const positions = buildV2PositionsAtDate(now)
    const diurnal = isNewYorkSkyDiurnalLite(now)
    const detail = calculateAlchemicalFromPlanetsDetailedV2(positions, diurnal)

    const result = {
      physicsVersion: 'esms-v2.0',
      esmsResidual: detail.residual,
      'Alchemy Effects': {
        'Total Spirit': detail.totals.Spirit,
        'Total Essence': detail.totals.Essence,
        'Total Matter': detail.totals.Matter,
        'Total Substance': detail.totals.Substance,
        'A #':
          detail.totals.Spirit +
          detail.totals.Essence +
          detail.totals.Matter +
          detail.totals.Substance,
      },
    }

    await cacheService.set(cacheKey, result, cacheTTL)
    logger.debug('Cached current moment esms-v2.0 alchemical values for 5 minutes')

    return result
  } catch (error) {
    logger.error('Error generating esms-v2.0 alchemical values:', error)

    const cached = await cacheService.get(cacheKey)
    if (cached) {
      logger.warn('Returning cached fallback values due to error')
      return cached
    }

    throw error
  }
}

/**
 * Alchemizes values based on birth chart data using canonical esms-v2.0 physics.
 */
export interface SimpleBirthData {
  birthDate?: string
  birthTime?: string
}
export interface FullBirthInfo {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  latitude: number
  longitude: number
}

export async function alchemize(
  birthData: SimpleBirthData | FullBirthInfo,
  horoscopeDict?: any
): Promise<any> {
  if (horoscopeDict) {
    return alchemizeCore(birthData, horoscopeDict)
  }

  const birthDate = resolveUtcDateFromBirthData(birthData)
  const positions = buildV2PositionsAtDate(birthDate)
  const diurnal = isNewYorkSkyDiurnalLite(birthDate)
  const detail = calculateAlchemicalFromPlanetsDetailedV2(positions, diurnal)
  const { Spirit: spirit, Essence: essence, Matter: matter, Substance: substance } = detail.totals
  const aNumber = (spirit + essence + matter + substance) / 7

  return {
    spirit,
    essence,
    matter,
    substance,
    aNumber,
    physicsVersion: 'esms-v2.0',
    esmsResidual: detail.residual,
  }
}

// Core constants from workspace rules
const signs = {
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

const planetInfo = {
  Sun: {
    'Dignity Effect': { Leo: 1, Aries: 2, Aquarius: -1, Libra: -2 },
    Elements: ['Fire', 'Fire'],
    Alchemy: { Spirit: 1, Essence: 0, Matter: 0, Substance: 0 },
    'Diurnal Element': 'Fire',
    'Nocturnal Element': 'Fire',
  },
  Moon: {
    'Dignity Effect': { Cancer: 1, Taurus: 2, Capricorn: -1, Scorpio: -2 },
    Elements: ['Water', 'Water'],
    Alchemy: { Spirit: 0, Essence: 1, Matter: 1, Substance: 0 },
    'Diurnal Element': 'Water',
    'Nocturnal Element': 'Water',
  },
  Mercury: {
    'Dignity Effect': { Gemini: 1, Virgo: 3, Sagittarius: 1, Pisces: -3 },
    Elements: ['Air', 'Earth'],
    Alchemy: { Spirit: 1, Essence: 0, Matter: 0, Substance: 1 },
    'Diurnal Element': 'Air',
    'Nocturnal Element': 'Earth',
  },
  Venus: {
    'Dignity Effect': { Libra: 1, Taurus: 1, Pisces: 2, Aries: -1, Scorpio: -1, Virgo: -2 },
    Elements: ['Water', 'Earth'],
    Alchemy: { Spirit: 0, Essence: 1, Matter: 1, Substance: 0 },
    'Diurnal Element': 'Water',
    'Nocturnal Element': 'Earth',
  },
  Mars: {
    'Dignity Effect': { Aries: 1, Scorpio: 1, Capricorn: 2, Taurus: -1, Libra: -1, Cancer: -2 },
    Elements: ['Fire', 'Water'],
    Alchemy: { Spirit: 0, Essence: 1, Matter: 1, Substance: 0 },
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
    Alchemy: { Spirit: 1, Essence: 1, Matter: 0, Substance: 0 },
    'Diurnal Element': 'Air',
    'Nocturnal Element': 'Fire',
  },
  Saturn: {
    'Dignity Effect': { Aquarius: 1, Capricorn: 1, Libra: 2, Cancer: -1, Leo: -1, Aries: -2 },
    Elements: ['Air', 'Earth'],
    Alchemy: { Spirit: 1, Essence: 0, Matter: 1, Substance: 0 },
    'Diurnal Element': 'Air',
    'Nocturnal Element': 'Earth',
  },
  Uranus: {
    'Dignity Effect': { Aquarius: 1, Scorpio: 2, Taurus: -3 },
    Elements: ['Water', 'Air'],
    Alchemy: { Spirit: 0, Essence: 1, Matter: 1, Substance: 0 },
    'Diurnal Element': 'Water',
    'Nocturnal Element': 'Air',
  },
  Neptune: {
    'Dignity Effect': { Pisces: 1, Cancer: 2, Virgo: -1, Capricorn: -2 },
    Elements: ['Water', 'Water'],
    Alchemy: { Spirit: 0, Essence: 1, Matter: 0, Substance: 1 },
    'Diurnal Element': 'Water',
    'Nocturnal Element': 'Water',
  },
  Pluto: {
    'Dignity Effect': { Scorpio: 1, Leo: 2, Taurus: -1, Aquarius: -2 },
    Elements: ['Earth', 'Water'],
    Alchemy: { Spirit: 0, Essence: 1, Matter: 1, Substance: 0 },
    'Diurnal Element': 'Earth',
    'Nocturnal Element': 'Water',
  },
  Ascendant: {
    'Diurnal Element': 'Earth',
    'Nocturnal Element': 'Earth',
  },
}

const signInfo = {
  Aries: {
    Element: 'Fire',
    Start: { Day: 21, Month: 3, Year: 2022 },
    End: { Day: 19, Month: 4, Year: 2022 },
    'Major Tarot Card': 'The Emperor',
    'Minor Tarot Cards': {
      '1st Decan': '2 of Wands',
      '2nd Decan': '3 of Wands',
      '3rd Decan': '4 of Wands',
    },
    'Decan Effects': { '1st Decan': ['Mars'], '2nd Decan': ['Sun'], '3rd Decan': ['Venus'] },
    'Degree Effects': {
      Mercury: [15, 21],
      Venus: [7, 14],
      Mars: [22, 26],
      Jupiter: [1, 6],
      Saturn: [27, 30],
    },
    Ruler: 'Mars',
    Modality: 'Cardinal',
  },
  Taurus: {
    Element: 'Earth',
    Start: { Day: 20, Month: 4, Year: 2022 },
    End: { Day: 20, Month: 5, Year: 2022 },
    'Major Tarot Card': 'The Heirophant',
    'Minor Tarot Cards': {
      '1st Decan': '5 of Pentacles',
      '2nd Decan': '6 of Pentacles',
      '3rd Decan': '7 of Pentacles',
    },
    'Decan Effects': { '1st Decan': ['Mercury'], '2nd Decan': ['Moon'], '3rd Decan': ['Saturn'] },
    'Degree Effects': {
      Mercury: [9, 15],
      Venus: [1, 8],
      Mars: [27, 30],
      Jupiter: [16, 22],
      Saturn: [23, 26],
    },
    Ruler: 'Venus',
    Modality: 'Fixed',
  },
  Gemini: {
    Element: 'Air',
    Start: { Day: 21, Month: 5, Year: 2022 },
    End: { Day: 20, Month: 6, Year: 2022 },
    'Major Tarot Card': 'The Lovers',
    'Minor Tarot Cards': {
      '1st Decan': '8 of Swords',
      '2nd Decan': '9 of Swords',
      '3rd Decan': '10 of Swords',
    },
    'Decan Effects': {
      '1st Decan': ['Jupiter'],
      '2nd Decan': ['Mars'],
      '3rd Decan': ['Uranus', 'Sun'],
    },
    'Degree Effects': {
      Mercury: [1, 7],
      Venus: [15, 20],
      Mars: [26, 30],
      Jupiter: [8, 14],
      Saturn: [22, 25],
    },
    Ruler: 'Mercury',
    Modality: 'Mutable',
  },
  Cancer: {
    Element: 'Water',
    Start: { Day: 21, Month: 6, Year: 2022 },
    End: { Day: 22, Month: 7, Year: 2022 },
    'Major Tarot Card': 'The Chariot',
    'Minor Tarot Cards': {
      '1st Decan': '2 of Cups',
      '2nd Decan': '3 of Cups',
      '3rd Decan': '4 of Cups',
    },
    'Decan Effects': {
      '1st Decan': ['Venus'],
      '2nd Decan': ['Mercury', 'Pluto'],
      '3rd Decan': ['Neptune', 'Moon'],
    },
    'Degree Effects': {
      Mercury: [14, 20],
      Venus: [21, 27],
      Mars: [1, 6],
      Jupiter: [7, 13],
      Saturn: [28, 30],
    },
    Ruler: 'Moon',
    Modality: 'Cardinal',
  },
  Leo: {
    Element: 'Fire',
    Start: { Day: 23, Month: 7, Year: 2022 },
    End: { Day: 22, Month: 8, Year: 2022 },
    'Major Tarot Card': 'Strength',
    'Minor Tarot Cards': {
      '1st Decan': '5 of Wands',
      '2nd Decan': '6 of Wands',
      '3rd Decan': '7 of Wands',
    },
    'Decan Effects': { '1st Decan': ['Saturn'], '2nd Decan': ['Jupiter'], '3rd Decan': ['Mars'] },
    'Degree Effects': {
      Mercury: [7, 13],
      Venus: [14, 19],
      Mars: [26, 30],
      Jupiter: [20, 25],
      Saturn: [1, 6],
    },
    Ruler: 'Sun',
    Modality: 'Fixed',
  },
  Virgo: {
    Element: 'Earth',
    Start: { Day: 23, Month: 7, Year: 2022 },
    End: { Day: 22, Month: 8, Year: 2022 },
    'Major Tarot Card': 'The Hermit',
    'Minor Tarot Cards': {
      '1st Decan': '8 of Pentacles',
      '2nd Decan': '9 of Pentacles',
      '3rd Decan': '10 of Pentacles',
    },
    'Decan Effects': {
      '1st Decan': ['Mars', 'Sun'],
      '2nd Decan': ['Venus'],
      '3rd Decan': ['Mercury'],
    },
    'Degree Effects': {
      Mercury: [1, 7],
      Venus: [8, 13],
      Mars: [25, 30],
      Jupiter: [14, 18],
      Saturn: [19, 24],
    },
    Ruler: 'Mercury',
    Modality: 'Mutable',
  },
  Libra: {
    Element: 'Air',
    Start: { Day: 23, Month: 9, Year: 2022 },
    End: { Day: 22, Month: 10, Year: 2022 },
    'Major Tarot Card': 'Justice',
    'Minor Tarot Cards': {
      '1st Decan': '2 of Swords',
      '2nd Decan': '3 of Swords',
      '3rd Decan': '4 of Swords',
    },
    'Decan Effects': {
      '1st Decan': ['Moon'],
      '2nd Decan': ['Saturn', 'Uranus'],
      '3rd Decan': ['Jupiter'],
    },
    'Degree Effects': {
      Mercury: [20, 24],
      Venus: [7, 11],
      Mars: [],
      Jupiter: [12, 19],
      Saturn: [1, 6],
    },
    Ruler: 'Venus',
    Modality: 'Cardinal',
  },
  Scorpio: {
    Element: 'Water',
    Start: { Day: 23, Month: 10, Year: 2022 },
    End: { Day: 21, Month: 11, Year: 2022 },
    'Major Tarot Card': 'Death',
    'Minor Tarot Cards': {
      '1st Decan': '5 of Cups',
      '2nd Decan': '6 of Cups',
      '3rd Decan': '7 of Cups',
    },
    'Decan Effects': {
      '1st Decan': ['Pluto'],
      '2nd Decan': ['Neptune', 'Sun'],
      '3rd Decan': ['Venus'],
    },
    'Degree Effects': {
      Mercury: [22, 27],
      Venus: [15, 21],
      Mars: [1, 6],
      Jupiter: [7, 14],
      Saturn: [28, 30],
    },
    Ruler: 'Mars',
    Modality: 'Fixed',
  },
  Sagittarius: {
    Element: 'Fire',
    Start: { Day: 22, Month: 11, Year: 2022 },
    End: { Day: 21, Month: 12, Year: 2022 },
    'Major Tarot Card': 'Temperance',
    'Minor Tarot Cards': {
      '1st Decan': '8 of Wands',
      '2nd Decan': '9 of Wands',
      '3rd Decan': '10 of Wands',
    },
    'Decan Effects': { '1st Decan': ['Mercury'], '2nd Decan': ['Moon'], '3rd Decan': ['Saturn'] },
    'Degree Effects': {
      Mercury: [15, 20],
      Venus: [9, 14],
      Mars: [],
      Jupiter: [1, 8],
      Saturn: [21, 25],
    },
    Ruler: 'Jupiter',
    Modality: 'Mutable',
  },
  Capricorn: {
    Element: 'Earth',
    Start: { Day: 22, Month: 12, Year: 2022 },
    End: { Day: 19, Month: 1, Year: 2022 },
    'Major Tarot Card': 'The Devil',
    'Minor Tarot Cards': {
      '1st Decan': '2 of Pentacles',
      '2nd Decan': '3 of Pentacles',
      '3rd Decan': '4 of Pentacles',
    },
    'Decan Effects': { '1st Decan': ['Jupiter'], '2nd Decan': [], '3rd Decan': ['Sun'] },
    'Degree Effects': {
      Mercury: [7, 12],
      Venus: [1, 6],
      Mars: [],
      Jupiter: [13, 19],
      Saturn: [26, 30],
    },
    Ruler: 'Saturn',
    Modality: 'Cardinal',
  },
  Aquarius: {
    Element: 'Air',
    Start: { Day: 20, Month: 1, Year: 2022 },
    End: { Day: 18, Month: 2, Year: 2022 },
    'Major Tarot Card': 'The Star',
    'Minor Tarot Cards': {
      '1st Decan': '5 of Swords',
      '2nd Decan': '6 of Swords',
      '3rd Decan': '7 of Swords',
    },
    'Decan Effects': { '1st Decan': ['Uranus'], '2nd Decan': ['Mercury'], '3rd Decan': ['Moon'] },
    'Degree Effects': {
      Mercury: [],
      Venus: [13, 20],
      Mars: [26, 30],
      Jupiter: [21, 25],
      Saturn: [1, 6],
    },
    Ruler: 'Saturn',
    Modality: 'Fixed',
  },
  Pisces: {
    Element: 'Water',
    Start: { Day: 19, Month: 2, Year: 2022 },
    End: { Day: 20, Month: 3, Year: 2022 },
    'Major Tarot Card': 'The Moon',
    'Minor Tarot Cards': {
      '1st Decan': '8 of Cups',
      '2nd Decan': '9 of Cups',
      '3rd Decan': '10 of Cups',
    },
    'Decan Effects': {
      '1st Decan': ['Saturn', 'Neptune', 'Venus'],
      '2nd Decan': ['Jupiter'],
      '3rd Decan': ['Pisces', 'Mars'],
    },
    'Degree Effects': {
      Mercury: [15, 20],
      Venus: [1, 8],
      Mars: [21, 26],
      Jupiter: [9, 14],
      Saturn: [27, 30],
    },
    Ruler: 'Jupiter',
    Modality: 'Mutable',
  },
}

function capitalize(string: string): string {
  return string.charAt(0).toUpperCase() + string.slice(1)
}

function createElementObject(): Record<string, number> {
  return {
    Fire: 0,
    Water: 0,
    Air: 0,
    Earth: 0,
  }
}

function combineElementObjects(
  obj1: Record<string, number>,
  obj2: Record<string, number>
): Record<string, number> {
  const combined = createElementObject()
  combined['Fire'] = obj1['Fire'] + obj2['Fire']
  combined['Water'] = obj1['Water'] + obj2['Water']
  combined['Air'] = obj1['Air'] + obj2['Air']
  combined['Earth'] = obj1['Earth'] + obj2['Earth']
  return combined
}

function getElementRanking(elementObject: Record<string, number>): Record<number, string> {
  const elementRankDict: Record<number, string> = { 1: '', 2: '', 3: '', 4: '' }
  let largestElementValue = 0
  for (const element in elementObject) {
    if (elementObject[element] > largestElementValue) {
      largestElementValue = elementObject[element]
      elementRankDict[1] = element
    }
  }
  return elementRankDict
}

function getAbsoluteElementValue(elementObject: Record<string, number>): number {
  return (
    elementObject['Fire'] + elementObject['Water'] + elementObject['Air'] + elementObject['Earth']
  )
}

async function alchemizeFullImplementation(birthInfo: any, horoscopeDict: any): Promise<any> {
  // Use the complete alchemize function from alchemizer-core
  // This implements the full alchemical calculation system including:
  // - Dignity effects
  // - Decan effects
  // - Degree effects
  // - Elemental effects
  // - Aspect effects
  // - Alchemy values (Spirit, Essence, Matter, Substance)
  // - Thermodynamic properties (Heat, Entropy, Reactivity, Energy)

  try {
    const alchmInfo = alchemizeCore(birthInfo, horoscopeDict)

    logger.info('Alchemical calculation complete', {
      spirit: alchmInfo['Alchemy Effects']['Total Spirit'],
      essence: alchmInfo['Alchemy Effects']['Total Essence'],
      matter: alchmInfo['Alchemy Effects']['Total Matter'],
      substance: alchmInfo['Alchemy Effects']['Total Substance'],
      aNumber: alchmInfo['Alchemy Effects']['A #'],
      dominantElement: alchmInfo['Dominant Element'],
      heat: alchmInfo['Heat'],
      entropy: alchmInfo['Entropy'],
      reactivity: alchmInfo['Reactivity'],
      energy: alchmInfo['Energy'],
    })

    return alchmInfo
  } catch (error) {
    logger.error('Alchemize error:', error)
    throw error
  }
}

async function generateAlchmForCurrentMomentFull(): Promise<any> {
  return generateAlchmForCurrentMoment()
}
