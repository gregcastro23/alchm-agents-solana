/**
 * Pure Leaf Planetary Primitives for `esms-v2.0` (`lib/physicsV2/*`)
 */

import { PLANET_WEIGHTS } from '@/lib/alchm-fbd/planetData'
import type { AlchemicalProperties } from '@/lib/alchm-fbd/types'
import type { PhysicsModelVersion } from './types'

export type AlchemicalElementV2 = 'Fire' | 'Water' | 'Earth' | 'Air'

export interface SectElementPairV2 {
  readonly diurnal: AlchemicalElementV2
  readonly nocturnal: AlchemicalElementV2
}

export interface V2PlanetPosition {
  sign: string
  degree?: number
  exactLongitude?: number
  distance?: number
  distanceAu?: number
  longitudeSpeed?: number
}

export type V2PlanetPositions = Record<string, string | V2PlanetPosition>

export interface V2CalculationOptions {
  injectAscendant?: boolean
  modelVersion?: PhysicsModelVersion | string | null
}

const SECT_ELEMENTS_BY_PLANET_V2: ReadonlyMap<string, SectElementPairV2> = new Map<
  string,
  SectElementPairV2
>([
  ['Sun', { diurnal: 'Fire', nocturnal: 'Fire' }],
  ['Moon', { diurnal: 'Water', nocturnal: 'Water' }],
  ['Mercury', { diurnal: 'Air', nocturnal: 'Earth' }],
  ['Venus', { diurnal: 'Water', nocturnal: 'Earth' }],
  ['Mars', { diurnal: 'Fire', nocturnal: 'Water' }],
  ['Jupiter', { diurnal: 'Air', nocturnal: 'Fire' }],
  ['Saturn', { diurnal: 'Air', nocturnal: 'Earth' }],
  ['Uranus', { diurnal: 'Water', nocturnal: 'Air' }],
  ['Neptune', { diurnal: 'Water', nocturnal: 'Water' }],
  ['Pluto', { diurnal: 'Earth', nocturnal: 'Water' }],
])

const ZODIAC_ELEMENTS_BY_LOWER: ReadonlyMap<string, AlchemicalElementV2> = new Map<
  string,
  AlchemicalElementV2
>([
  ['aries', 'Fire'],
  ['taurus', 'Earth'],
  ['gemini', 'Air'],
  ['cancer', 'Water'],
  ['leo', 'Fire'],
  ['virgo', 'Earth'],
  ['libra', 'Air'],
  ['scorpio', 'Water'],
  ['sagittarius', 'Fire'],
  ['capricorn', 'Earth'],
  ['aquarius', 'Air'],
  ['pisces', 'Water'],
])

const PLANET_MEAN_GEOCENTRIC_AU_V2: ReadonlyMap<string, number> = new Map<string, number>([
  ['Sun', 1.0001517506922113],
  ['Moon', 0.002571016680904456],
  ['Mercury', 1.0527771261580632],
  ['Venus', 1.0162138470401183],
  ['Mars', 1.9442585501420186],
  ['Jupiter', 5.429789190115696],
  ['Saturn', 9.484384119258557],
  ['Uranus', 19.49876988921305],
  ['Neptune', 29.88354939796314],
  ['Pluto', 35.52718536398905],
])

const EXCLUDED_ASPECT_BODIES_V2: ReadonlySet<string> = new Set<string>([
  'northnode',
  'southnode',
  'truenode',
  'meannode',
  'chiron',
  'lilith',
  'vertex',
  'parsfortune',
  'mc',
])

const ASCENDANT_VESSEL_WEIGHT_V2 = 1.0
const INERTIAL_LOG_MIN = Math.log10(0.0022 / 10)
const INERTIAL_LOG_MAX = Math.log10(333054.2532)

export function getSectElementsV2(planet: string): SectElementPairV2 | undefined {
  return SECT_ELEMENTS_BY_PLANET_V2.get(planet)
}

export function isExcludedAspectBodyV2(planet: string): boolean {
  return EXCLUDED_ASPECT_BODIES_V2.has(String(planet).toLowerCase().replace(/\s+/g, ''))
}

export function inertialMassWeightV2(planet: string): number {
  if (planet === 'Ascendant') return ASCENDANT_VESSEL_WEIGHT_V2
  const relMass = PLANET_WEIGHTS[planet]
  if (relMass === undefined) {
    throw new Error(`inertialMassWeightV2: no mass for ${JSON.stringify(planet)}.`)
  }
  return (
    (Math.log10(Math.max(relMass, 1e-9)) - INERTIAL_LOG_MIN) / (INERTIAL_LOG_MAX - INERTIAL_LOG_MIN)
  )
}

export function getGravitationalInertiaV2(planet: string, distanceAu?: number): number {
  const mass = inertialMassWeightV2(planet)
  const rBar = PLANET_MEAN_GEOCENTRIC_AU_V2.get(planet)
  if (rBar === undefined) return mass
  const r = distanceAu !== undefined && distanceAu > 0 ? distanceAu : rBar
  return mass * (rBar / r) * (rBar / r)
}

export function calculatePositionalAscendantVesselV2(
  sign: string,
  degree = 0
): AlchemicalProperties {
  const element = ZODIAC_ELEMENTS_BY_LOWER.get(sign.trim().toLowerCase()) ?? 'Earth'
  const deg = Math.max(0.0, Math.min(29.999, Number(degree) || 0))
  const decanIndex = Math.floor(deg / 10)

  const vessel: AlchemicalProperties = {
    Spirit: 0.5,
    Essence: 0.5,
    Matter: 0.5,
    Substance: 0.5,
  }

  if (element === 'Fire') {
    vessel.Spirit += 0.5
    vessel.Substance += 0.25
  } else if (element === 'Earth') {
    vessel.Matter += 0.5
    vessel.Substance += 0.25
  } else if (element === 'Water') {
    vessel.Essence += 0.5
    vessel.Matter += 0.25
  } else {
    vessel.Spirit += 0.25
    vessel.Substance += 0.5
  }

  if (decanIndex === 0) {
    vessel.Matter += 0.1
  } else if (decanIndex === 1) {
    vessel.Essence += 0.1
  } else {
    vessel.Spirit += 0.1
  }

  return vessel
}
