/**
 * Track B.1 & B.2 — `esms-v2.0` Sect Table (§1a) & Decan Elemental Modulation
 * (Decisions 8 & 15, `docs/physics/UNIFIED_PHYSICS_MODEL.md`).
 */

import type { AlchemicalProperties, ElementalProperties } from '@/lib/alchm-fbd/types'
import {
  getSectElementsV2,
  inertialMassWeightV2,
  isExcludedAspectBodyV2,
  type AlchemicalElementV2,
  type V2PlanetPosition,
  type V2PlanetPositions,
} from './planetaryPrimitives'
import { CANONICAL_V2_BODIES, type CanonicalV2Body } from './types'

export const ESMS_CHANNEL_FLOOR = 1e-6

export interface SectEsmsEntry {
  readonly diurnal: AlchemicalProperties
  readonly nocturnal: AlchemicalProperties
}

export const PLANETARY_SECTARIAN_ESMS_V2: Readonly<Record<CanonicalV2Body, SectEsmsEntry>> = {
  Sun: {
    diurnal: { Spirit: 1, Essence: 0, Matter: 0, Substance: 0 },
    nocturnal: { Spirit: 1, Essence: 0, Matter: 0, Substance: 0 },
  },
  Moon: {
    diurnal: { Spirit: 0, Essence: 1, Matter: 1, Substance: 0 },
    nocturnal: { Spirit: 0, Essence: 1, Matter: 1, Substance: 0 },
  },
  Mercury: {
    diurnal: { Spirit: 1, Essence: 0, Matter: 0, Substance: 0 },
    nocturnal: { Spirit: 0, Essence: 0, Matter: 0, Substance: 1 },
  },
  Venus: {
    diurnal: { Spirit: 0, Essence: 1, Matter: 0, Substance: 0 },
    nocturnal: { Spirit: 0, Essence: 0, Matter: 1, Substance: 0 },
  },
  Mars: {
    diurnal: { Spirit: 0, Essence: 1, Matter: 0, Substance: 0 },
    nocturnal: { Spirit: 0, Essence: 0, Matter: 1, Substance: 0 },
  },
  Jupiter: {
    diurnal: { Spirit: 1, Essence: 0, Matter: 0, Substance: 0 },
    nocturnal: { Spirit: 0, Essence: 1, Matter: 0, Substance: 0 },
  },
  Saturn: {
    diurnal: { Spirit: 1, Essence: 0, Matter: 0, Substance: 0 },
    nocturnal: { Spirit: 0, Essence: 0, Matter: 1, Substance: 0 },
  },
  Uranus: {
    diurnal: { Spirit: 0, Essence: 0, Matter: 1, Substance: 0 },
    nocturnal: { Spirit: 0, Essence: 1, Matter: 0, Substance: 0 },
  },
  Neptune: {
    diurnal: { Spirit: 0, Essence: 1, Matter: 0, Substance: 0 },
    nocturnal: { Spirit: 0, Essence: 0, Matter: 0, Substance: 1 },
  },
  Pluto: {
    diurnal: { Spirit: 0, Essence: 1, Matter: 0, Substance: 0 },
    nocturnal: { Spirit: 0, Essence: 0, Matter: 1, Substance: 0 },
  },
  Ascendant: {
    diurnal: { Spirit: 1, Essence: 1, Matter: 1, Substance: 1 },
    nocturnal: { Spirit: 1, Essence: 1, Matter: 1, Substance: 1 },
  },
}

const CANONICAL_BODY_MAP: ReadonlyMap<string, CanonicalV2Body> = new Map(
  CANONICAL_V2_BODIES.map(body => [body.toLowerCase(), body])
)

export function resolveCanonicalV2Body(raw: string): CanonicalV2Body | undefined {
  return CANONICAL_BODY_MAP.get(raw.trim().toLowerCase())
}

export const ZODIAC_SIGNS_LOWER: readonly string[] = [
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
]

const ELEMENT_CYCLE: readonly AlchemicalElementV2[] = ['Fire', 'Earth', 'Air', 'Water']

const CHALDEAN_FACE_ORDER: readonly string[] = [
  'Saturn',
  'Jupiter',
  'Mars',
  'Sun',
  'Venus',
  'Mercury',
  'Moon',
]

const CHALDEAN_START_OFFSET = 2

export function signIndexFromName(sign: string | undefined): number {
  if (!sign) return -1
  return ZODIAC_SIGNS_LOWER.indexOf(sign.trim().toLowerCase())
}

export function elementFromSignIndex(signIndex: number): AlchemicalElementV2 | undefined {
  if (signIndex < 0 || signIndex >= 12) return undefined
  return ELEMENT_CYCLE[signIndex % 4]
}

export function getChaldeanFaceRuler(signIndex: number, decanIndex: number): string {
  const faceIndex = signIndex * 3 + decanIndex
  return CHALDEAN_FACE_ORDER[(faceIndex + CHALDEAN_START_OFFSET) % 7] ?? 'Mars'
}

export function extractDegreeInSign(position: V2PlanetPosition): number | null {
  if (typeof position.exactLongitude === 'number' && Number.isFinite(position.exactLongitude)) {
    const norm = ((position.exactLongitude % 360) + 360) % 360
    return norm % 30
  }
  if (typeof position.degree === 'number' && Number.isFinite(position.degree)) {
    return Math.max(0, Math.min(29.999999999, position.degree))
  }
  return null
}

export function computeDecanElementalWeights(
  signIndex: number,
  degreeInSign: number,
  isDiurnal: boolean
): Record<AlchemicalElementV2, number> {
  const clampedDeg = Math.max(0, Math.min(29.999999999, degreeInSign))
  const decanIndex = Math.min(2, Math.floor(clampedDeg / 10))
  const faceIndex = signIndex * 3 + decanIndex
  const faceRuler = getChaldeanFaceRuler(signIndex, decanIndex)
  const rulerSect = getSectElementsV2(faceRuler)
  const faceElement: AlchemicalElementV2 = rulerSect
    ? isDiurnal
      ? rulerSect.diurnal
      : rulerSect.nocturnal
    : (ELEMENT_CYCLE[signIndex % 4] ?? 'Fire')
  const cycleElement: AlchemicalElementV2 = ELEMENT_CYCLE[faceIndex % 4] ?? 'Fire'

  const out: Record<AlchemicalElementV2, number> = {
    Fire: 0,
    Water: 0,
    Earth: 0,
    Air: 0,
  }
  out[faceElement] += 0.06
  out[cycleElement] += 0.04
  return out
}

function accumulateBodyElementalsV2(
  totals: Record<AlchemicalElementV2, number>,
  canonical: CanonicalV2Body,
  rawPos: string | V2PlanetPosition,
  isDiurnal: boolean
): number {
  const posObj: V2PlanetPosition = typeof rawPos === 'string' ? { sign: rawPos } : rawPos
  const signIdx = signIndexFromName(posObj.sign)
  const signElement = elementFromSignIndex(signIdx)
  if (!signElement) return 0

  const sectInfo = getSectElementsV2(canonical)
  const sectElement = sectInfo ? (isDiurnal ? sectInfo.diurnal : sectInfo.nocturnal) : signElement

  const weight = inertialMassWeightV2(canonical)
  const degreeInSign = typeof rawPos === 'string' ? null : extractDegreeInSign(posObj)

  if (degreeInSign === null) {
    totals[signElement] += weight * 0.6
    totals[sectElement] += weight * 0.4
    return weight
  }

  const decanWeights = computeDecanElementalWeights(signIdx, degreeInSign, isDiurnal)
  totals[signElement] += weight * 0.5
  totals.Fire += weight * decanWeights.Fire
  totals.Water += weight * decanWeights.Water
  totals.Earth += weight * decanWeights.Earth
  totals.Air += weight * decanWeights.Air
  totals[sectElement] += weight * 0.4
  return weight
}

export function aggregateZodiacElementalsV2(
  planetaryPositions: V2PlanetPositions,
  isDiurnal: boolean
): ElementalProperties {
  const totals: Record<AlchemicalElementV2, number> = {
    Fire: 0,
    Water: 0,
    Earth: 0,
    Air: 0,
  }
  let totalWeight = 0

  const byCanonical = new Map<CanonicalV2Body, string | V2PlanetPosition>()
  for (const [rawKey, rawPos] of Object.entries(planetaryPositions)) {
    if (isExcludedAspectBodyV2(rawKey)) continue
    const canonical = resolveCanonicalV2Body(rawKey)
    if (canonical) byCanonical.set(canonical, rawPos)
  }

  for (const body of CANONICAL_V2_BODIES) {
    const rawPos = byCanonical.get(body)
    if (rawPos !== undefined) {
      totalWeight += accumulateBodyElementalsV2(totals, body, rawPos, isDiurnal)
    }
  }

  if (totalWeight === 0) {
    return { Fire: 0.25, Water: 0.25, Earth: 0.25, Air: 0.25 }
  }

  return {
    Fire: totals.Fire / totalWeight,
    Water: totals.Water / totalWeight,
    Earth: totals.Earth / totalWeight,
    Air: totals.Air / totalWeight,
  }
}
