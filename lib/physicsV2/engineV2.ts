/**
 * Unified Alchm Physics Model v2 (`esms-v2.0`) Core Engine
 */

import {
  dignityFoldsAtLongitude,
  dignityFoldsForSign,
  MANIFEST_PLANETS,
  toLegacyDignityType,
  toLegacyEsmsScale,
  type DignityFoldSummary,
  type ManifestPlanet,
} from '@/lib/calculations/dignityManifest'
import { _logger } from '@/lib/alchm-fbd/logger'
import type { AlchemicalProperties } from '@/lib/alchm-fbd/types'
import {
  evaluateAllAspectsV2,
  resolveBodyEclipticLongitude,
  resolveBodyLongitudeSpeed,
  type ResolvedBodyStateV2,
} from './aspectSynthesisV2'
import {
  calculatePositionalAscendantVesselV2,
  getGravitationalInertiaV2,
  isExcludedAspectBodyV2,
  type V2CalculationOptions,
  type V2PlanetPosition,
  type V2PlanetPositions,
} from './planetaryPrimitives'
import {
  ESMS_CHANNEL_FLOOR,
  PLANETARY_SECTARIAN_ESMS_V2,
  resolveCanonicalV2Body,
} from './sectAndDecansV2'
import {
  CANONICAL_V2_BODIES,
  type CanonicalV2Body,
  type EnhancedAlchemicalDetailV2,
  type V2AspectContribution,
  type V2PlanetContribution,
} from './types'

const NO_DIGNITY_FOLDS: DignityFoldSummary = {
  domicile: 0,
  exaltation: 0,
  triplicity: 0,
  term: 0,
  face: 0,
  detriment: 0,
  fall: 0,
  score: 0,
  multiplier: 1.0,
  resolution: 'degree',
}

const IGNORED_META_KEYS: ReadonlySet<string> = new Set<string>([
  'midheaven',
  'lunarphase',
  'moonphase',
  'physicsversion',
  'physics_model_version',
])

const MANIFEST_BODY_SET: ReadonlySet<string> = new Set<string>(MANIFEST_PLANETS)

function isManifestBody(body: string): body is ManifestPlanet {
  return MANIFEST_BODY_SET.has(body)
}

function zeroEsms(): AlchemicalProperties {
  return { Spirit: 0, Essence: 0, Matter: 0, Substance: 0 }
}

function addEsms(a: AlchemicalProperties, b: AlchemicalProperties): AlchemicalProperties {
  return {
    Spirit: a.Spirit + b.Spirit,
    Essence: a.Essence + b.Essence,
    Matter: a.Matter + b.Matter,
    Substance: a.Substance + b.Substance,
  }
}

function scaleEsms(a: AlchemicalProperties, factor: number): AlchemicalProperties {
  return {
    Spirit: a.Spirit * factor,
    Essence: a.Essence * factor,
    Matter: a.Matter * factor,
    Substance: a.Substance * factor,
  }
}

function clampEsmsFloor(raw: AlchemicalProperties): AlchemicalProperties {
  return {
    Spirit: Math.max(raw.Spirit, ESMS_CHANNEL_FLOOR),
    Essence: Math.max(raw.Essence, ESMS_CHANNEL_FLOOR),
    Matter: Math.max(raw.Matter, ESMS_CHANNEL_FLOOR),
    Substance: Math.max(raw.Substance, ESMS_CHANNEL_FLOOR),
  }
}

function normalizeInputPositions(
  planetaryPositions: V2PlanetPositions,
  injectAscendant: boolean
): {
  byBody: Map<CanonicalV2Body, V2PlanetPosition>
  ascendantInjected: boolean
} {
  const byBody = new Map<CanonicalV2Body, V2PlanetPosition>()
  for (const [rawKey, rawPos] of Object.entries(planetaryPositions)) {
    const compact = rawKey.replace(/\s+/g, '').toLowerCase()
    if (isExcludedAspectBodyV2(rawKey) || IGNORED_META_KEYS.has(compact)) continue
    const body = resolveCanonicalV2Body(rawKey)
    if (!body) {
      _logger.error(`Unknown planet in v2 alchemical calculation: ${rawKey}`)
      continue
    }
    const posObj: V2PlanetPosition = typeof rawPos === 'string' ? { sign: rawPos } : rawPos
    if (!posObj.sign) {
      _logger.error(`Planet has no sign in v2 alchemical calculation: ${body}`)
      continue
    }
    byBody.set(body, posObj)
  }
  const ascendantInjected = Boolean(injectAscendant && !byBody.has('Ascendant'))
  if (ascendantInjected) {
    byBody.set('Ascendant', { sign: 'aries', degree: 0 })
  }
  return { byBody, ascendantInjected }
}

function computeBodyLayer12(
  body: CanonicalV2Body,
  position: V2PlanetPosition,
  diurnal: boolean
): {
  layer12: AlchemicalProperties
  dignityFolds: DignityFoldSummary
  state: ResolvedBodyStateV2
} {
  const { sign } = position
  const sectEntry = PLANETARY_SECTARIAN_ESMS_V2[body]
  const baseEsms =
    body === 'Ascendant'
      ? calculatePositionalAscendantVesselV2(sign, position.degree ?? 0)
      : diurnal
        ? sectEntry.diurnal
        : sectEntry.nocturnal
  const distance = position.distance ?? position.distanceAu
  const inertia = getGravitationalInertiaV2(body, distance)
  const longitude = resolveBodyEclipticLongitude(position, sign)
  const longitudeSpeed = resolveBodyLongitudeSpeed(position)
  const dignityFolds: DignityFoldSummary = !isManifestBody(body)
    ? NO_DIGNITY_FOLDS
    : longitude !== null
      ? dignityFoldsAtLongitude(body, longitude, diurnal ? 'diurnal' : 'nocturnal')
      : dignityFoldsForSign(body, sign, diurnal ? 'diurnal' : 'nocturnal')
  const dignityMultiplier = dignityFolds.multiplier
  return {
    layer12: scaleEsms(baseEsms, inertia * dignityMultiplier),
    dignityFolds,
    state: { body, longitude, longitudeSpeed, inertia, dignityMultiplier },
  }
}

function accumulateAspectShares(
  aspects: readonly V2AspectContribution[],
  aspectShareByBody: Map<CanonicalV2Body, AlchemicalProperties>
): AlchemicalProperties {
  let aspectModifications = zeroEsms()
  for (const aspect of aspects) {
    aspectModifications = addEsms(aspectModifications, aspect.delta)
    const prev1 = aspectShareByBody.get(aspect.planet1) ?? zeroEsms()
    const prev2 = aspectShareByBody.get(aspect.planet2) ?? zeroEsms()
    aspectShareByBody.set(aspect.planet1, addEsms(prev1, scaleEsms(aspect.delta, aspect.alpha1)))
    aspectShareByBody.set(aspect.planet2, addEsms(prev2, scaleEsms(aspect.delta, aspect.alpha2)))
  }
  return aspectModifications
}

function buildPerPlanetAndClampedSum(
  byBody: ReadonlyMap<CanonicalV2Body, V2PlanetPosition>,
  layer12ByBody: ReadonlyMap<CanonicalV2Body, AlchemicalProperties>,
  foldsByBody: ReadonlyMap<CanonicalV2Body, DignityFoldSummary>,
  aspectShareByBody: ReadonlyMap<CanonicalV2Body, AlchemicalProperties>
): {
  perPlanet: Record<string, V2PlanetContribution>
  clampedBodySum: AlchemicalProperties
} {
  const perPlanet: Record<string, V2PlanetContribution> = {}
  let clampedBodySum = zeroEsms()
  for (const body of CANONICAL_V2_BODIES) {
    const pos = byBody.get(body)
    const layer12Esms = layer12ByBody.get(body)
    const dignityFolds = foldsByBody.get(body)
    if (!pos || !layer12Esms || !dignityFolds) continue
    const aspectShareEsms = aspectShareByBody.get(body) ?? zeroEsms()
    const unclampedEsms = addEsms(layer12Esms, aspectShareEsms)
    const esms = clampEsmsFloor(unclampedEsms)
    clampedBodySum = addEsms(clampedBodySum, esms)
    perPlanet[body] = {
      esms,
      layer12Esms,
      aspectShareEsms,
      unclampedEsms,
      sign: pos.sign,
      alchmWeight: getGravitationalInertiaV2(body, pos.distance ?? pos.distanceAu),
      dignityType: toLegacyDignityType(dignityFolds),
      dignityEsmsScale: toLegacyEsmsScale(dignityFolds.score),
      dignityMultiplier: dignityFolds.multiplier,
      dignityFolds,
      isGroundingVessel: body === 'Ascendant',
    }
  }
  return { perPlanet, clampedBodySum }
}

export function calculateAlchemicalFromPlanetsDetailedV2(
  planetaryPositions: V2PlanetPositions,
  diurnal: boolean,
  options: V2CalculationOptions = {}
): EnhancedAlchemicalDetailV2 {
  const { byBody, ascendantInjected } = normalizeInputPositions(
    planetaryPositions,
    Boolean(options.injectAscendant)
  )
  const states: ResolvedBodyStateV2[] = []
  const layer12ByBody = new Map<CanonicalV2Body, AlchemicalProperties>()
  const foldsByBody = new Map<CanonicalV2Body, DignityFoldSummary>()
  const aspectShareByBody = new Map<CanonicalV2Body, AlchemicalProperties>()
  let rawLayer12Sum = zeroEsms()

  for (const body of CANONICAL_V2_BODIES) {
    const pos = byBody.get(body)
    if (!pos) continue
    const { layer12, dignityFolds, state } = computeBodyLayer12(body, pos, diurnal)
    layer12ByBody.set(body, layer12)
    foldsByBody.set(body, dignityFolds)
    aspectShareByBody.set(body, zeroEsms())
    rawLayer12Sum = addEsms(rawLayer12Sum, layer12)
    if (!ascendantInjected || body !== 'Ascendant') states.push(state)
  }

  const aspects = evaluateAllAspectsV2(states, diurnal)
  const aspectModifications = accumulateAspectShares(aspects, aspectShareByBody)
  const rawTotals = addEsms(rawLayer12Sum, aspectModifications)
  const totals = clampEsmsFloor(rawTotals)
  const { perPlanet, clampedBodySum } = buildPerPlanetAndClampedSum(
    byBody,
    layer12ByBody,
    foldsByBody,
    aspectShareByBody
  )
  const residual: AlchemicalProperties = {
    Spirit: totals.Spirit - clampedBodySum.Spirit,
    Essence: totals.Essence - clampedBodySum.Essence,
    Matter: totals.Matter - clampedBodySum.Matter,
    Substance: totals.Substance - clampedBodySum.Substance,
  }
  return {
    physicsVersion: 'esms-v2.0',
    totals,
    rawTotals,
    residual,
    aspectModifications,
    aspects,
    perPlanet,
    ascendantInjected,
  }
}

export function calculateAlchemicalFromPlanetsV2(
  planetaryPositions: V2PlanetPositions,
  diurnal: boolean,
  options: V2CalculationOptions = {}
): AlchemicalProperties {
  return calculateAlchemicalFromPlanetsDetailedV2(planetaryPositions, diurnal, options).totals
}
