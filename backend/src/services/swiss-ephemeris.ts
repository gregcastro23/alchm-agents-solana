/**
 * Swiss Ephemeris Service (Backend)
 * ==================================
 *
 * Earth Element - Stable, native compilation
 * Performs high-accuracy astronomical calculations using Swiss Ephemeris
 * ±0.001° accuracy for all planetary positions
 *
 * Traditional Alchemical Principle:
 * This service embodies the Earth element - stable, persistent, and foundational.
 * Heavy computational work (native modules) belongs in the Earth vessel (backend),
 * while light visualization (React) belongs in the Air vessel (frontend).
 */

import swisseph from 'swisseph'
import {
  aggregateZodiacElementalsV2,
  calculateAlchemicalFromPlanetsDetailedV2,
  getGravitationalInertiaV2,
  isNewYorkSkyDiurnalLite,
  resolveCanonicalV2Body,
  type V2PlanetPositions,
} from '../lib/physicsV2/index.js'

export interface PlanetaryPosition {
  longitude: number // 0-360 degrees
  latitude: number // Ecliptic latitude
  distance: number // Distance from Earth in AU
  speed: number // Degrees per day
}

export interface HouseSystem {
  houses: number[] // 12 house cusps in degrees
  ascendant: number // Rising sign degree
  mc: number // Midheaven degree
}

export interface ConsciousnessParameters {
  physicsVersion: 'esms-v2.0'
  spirit: number
  essence: number
  matter: number
  substance: number
  monicaConstant: number // (Spirit × φ + Essence) / (Matter + Substance + 1)
  planetaryInfluences: Record<
    string,
    {
      element: string
      strength: number
    }
  >
}

// Swiss Ephemeris planet constants
const PLANETS = {
  sun: swisseph.SE_SUN,
  moon: swisseph.SE_MOON,
  mercury: swisseph.SE_MERCURY,
  venus: swisseph.SE_VENUS,
  mars: swisseph.SE_MARS,
  jupiter: swisseph.SE_JUPITER,
  saturn: swisseph.SE_SATURN,
  uranus: swisseph.SE_URANUS,
  neptune: swisseph.SE_NEPTUNE,
  pluto: swisseph.SE_PLUTO,
  'north-node': swisseph.SE_TRUE_NODE,
  chiron: swisseph.SE_CHIRON,
} as const

const GOLDEN_RATIO = 1.618033988749895 // φ (phi)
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
const ELEMENT_CYCLE = ['fire', 'earth', 'air', 'water'] as const

/**
 * Convert Date to Julian Day Number
 */
function dateToJulianDay(date: Date): number {
  const year = date.getUTCFullYear()
  const month = date.getUTCMonth() + 1
  const day = date.getUTCDate()
  const hour = date.getUTCHours()
  const minute = date.getUTCMinutes()
  const second = date.getUTCSeconds()

  const decimalHour = hour + minute / 60 + second / 3600

  return swisseph.swe_julday(year, month, day, decimalHour, swisseph.SE_GREG_CAL)
}

/**
 * Calculate planetary position using Swiss Ephemeris
 */
function calculatePlanetPosition(planetId: number, julianDay: number): PlanetaryPosition {
  // Use MOSHIER ephemeris (built-in, no external files needed)
  const flags = swisseph.SEFLG_MOSEPH | swisseph.SEFLG_SPEED

  const result = swisseph.swe_calc_ut(julianDay, planetId, flags) as any

  if (!result || result.error || result.longitude === undefined) {
    throw new Error(`Swiss Ephemeris calculation failed: ${result?.error || 'Unknown error'}`)
  }

  return {
    longitude: result.longitude,
    latitude: result.latitude || 0,
    distance: result.distance || 0,
    speed: result.longitudeSpeed || 0,
  }
}

/**
 * Get planetary positions for a given moment in time
 */
export function getPlanetaryPositions(
  date: Date,
  planets: string[] = Object.keys(PLANETS)
): Record<string, PlanetaryPosition> {
  const julianDay = dateToJulianDay(date)
  const positions: Record<string, PlanetaryPosition> = {}

  for (const planetName of planets) {
    const planetId = PLANETS[planetName as keyof typeof PLANETS]
    if (planetId === undefined) {
      console.warn(`Unknown planet: ${planetName}`)
      continue
    }

    try {
      positions[planetName] = calculatePlanetPosition(planetId, julianDay)
    } catch (error) {
      // Skip planets that fail (e.g., Chiron without ephemeris files)
      console.warn(`Failed to calculate position for ${planetName}:`, error)
    }
  }

  return positions
}

/**
 * Calculate house system for a birth chart
 */
export function getHouseSystem(
  date: Date,
  latitude: number,
  longitude: number,
  houseSystem: string = 'P' // Placidus (default)
): HouseSystem {
  const julianDay = dateToJulianDay(date)

  const result = swisseph.swe_houses(julianDay, latitude, longitude, houseSystem) as any

  if (!result || !result.house) {
    throw new Error('House system calculation failed')
  }

  return {
    houses: result.house, // Array of 12 house cusps
    ascendant: result.ascendant,
    mc: result.mc,
  }
}

/**
 * Calculate consciousness parameters from planetary positions using canonical esms-v2.0
 */
export function calculateConsciousness(
  date: Date,
  _birthLatitude?: number,
  _birthLongitude?: number
): ConsciousnessParameters {
  const positions = getPlanetaryPositions(date)
  const diurnal = isNewYorkSkyDiurnalLite(date)
  const v2Positions: V2PlanetPositions = {}
  const planetaryInfluences: Record<string, { element: string; strength: number }> = {}

  for (const [planet, position] of Object.entries(positions)) {
    const canonical = resolveCanonicalV2Body(planet)
    if (!canonical || !Number.isFinite(position.longitude)) continue
    const normLon = ((position.longitude % 360) + 360) % 360
    const signIdx = Math.floor(normLon / 30) % 12
    v2Positions[canonical] = {
      sign: ZODIAC_SIGNS_LOWER[signIdx],
      degree: normLon % 30,
      exactLongitude: normLon,
      longitudeSpeed: position.speed,
      distance: position.distance,
    }
    planetaryInfluences[planet] = {
      element: ELEMENT_CYCLE[signIdx % 4],
      strength: getGravitationalInertiaV2(canonical, position.distance),
    }
  }

  const detail = calculateAlchemicalFromPlanetsDetailedV2(v2Positions, diurnal)
  aggregateZodiacElementalsV2(v2Positions, diurnal)
  const { Spirit: spirit, Essence: essence, Matter: matter, Substance: substance } = detail.totals

  // Calculate Monica Constant: MC = φ * (1 + E/T) * (1 + C/10)
  const elementalBalance = spirit + essence
  const totalElemental = Math.max(spirit + essence + matter + substance, 1e-12)
  const consciousnessLevel = (spirit * GOLDEN_RATIO + essence) / (matter + substance + 1)

  const monicaConstant =
    GOLDEN_RATIO * (1 + elementalBalance / totalElemental) * (1 + consciousnessLevel / 10)

  return {
    physicsVersion: 'esms-v2.0',
    spirit,
    essence,
    matter,
    substance,
    monicaConstant,
    planetaryInfluences,
  }
}

/**
 * Close Swiss Ephemeris (cleanup)
 */
export function closeSwissEphemeris(): void {
  swisseph.swe_close()
}

// Export singleton-style functions
export const swissEphemerisService = {
  getPlanetaryPositions,
  getHouseSystem,
  calculateConsciousness,
  close: closeSwissEphemeris,
}
