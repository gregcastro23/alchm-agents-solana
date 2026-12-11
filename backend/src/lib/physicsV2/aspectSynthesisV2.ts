/**
 * Track B.3 & B.4 — `esms-v2.0` 5-Major Aspect Discovery, Applying/Separating
 * Kinematics (Decision 11), Gram-Matrix Pair Interaction (OP2), and
 * Susceptibility Attribution (OP1).
 */

import { computeAspectKinematics } from './aspectKinematics.js'
import {
  computeGramCoupling,
  computeSusceptibilityShares,
  getActiveSectarianVectorV2,
  getUnitSynthesisSignature,
  lookupArchetypalOverride,
  MAJOR_ASPECT_POLARITY,
  MOTION_MULTIPLIERS,
  OP2_ETA,
  vector4ToProperties,
} from './gramMatrixAndOverridesV2.js'
import { signIndexFromName } from './sectAndDecansV2.js'
import type { V2PlanetPosition } from './planetaryPrimitives.js'
import type {
  CanonicalV2Body,
  EsmsVector4,
  KinematicState,
  MajorAspectType,
  V2AspectContribution,
} from './types.js'

export interface ResolvedBodyStateV2 {
  body: CanonicalV2Body
  longitude: number | null
  longitudeSpeed: number | null
  inertia: number
  dignityMultiplier: number
}

interface MajorAspectDef {
  readonly type: MajorAspectType
  readonly angle: number
  readonly maxOrb: number
}

interface BestMajorAspectMatch {
  readonly type: MajorAspectType
  readonly angle: number
  readonly orb: number
  readonly maxOrb: number
  readonly cosineBell: number
}

interface AspectDeltaEvalInput {
  readonly body1: CanonicalV2Body
  readonly body2: CanonicalV2Body
  readonly aspectType: MajorAspectType
  readonly cosineBell: number
  readonly motionMultiplier: number
  readonly dignityGeomMean: number
  readonly gramCoupling: number
  readonly isDiurnal: boolean
}

const MAJOR_ASPECT_DEFS: readonly MajorAspectDef[] = [
  { type: 'conjunction', angle: 0.0, maxOrb: 8.0 },
  { type: 'opposition', angle: 180.0, maxOrb: 8.0 },
  { type: 'trine', angle: 120.0, maxOrb: 8.0 },
  { type: 'square', angle: 90.0, maxOrb: 7.0 },
  { type: 'sextile', angle: 60.0, maxOrb: 6.0 },
]

export function resolveBodyEclipticLongitude(
  position: V2PlanetPosition,
  sign: string
): number | null {
  if (typeof position.exactLongitude === 'number' && Number.isFinite(position.exactLongitude)) {
    return ((position.exactLongitude % 360) + 360) % 360
  }
  const signIdx = signIndexFromName(sign)
  if (signIdx < 0) return null
  if (typeof position.degree === 'number' && Number.isFinite(position.degree)) {
    return (((signIdx * 30 + position.degree) % 360) + 360) % 360
  }
  return null
}

export function resolveBodyLongitudeSpeed(position: V2PlanetPosition): number | null {
  if (typeof position.longitudeSpeed === 'number' && Number.isFinite(position.longitudeSpeed)) {
    return position.longitudeSpeed
  }
  return null
}

function findBestMajorAspect(
  long1: number,
  long2: number,
  body1: CanonicalV2Body,
  body2: CanonicalV2Body
): BestMajorAspectMatch | null {
  let diff = Math.abs(long1 - long2)
  if (diff > 180.0) diff = 360.0 - diff

  const isLuminary = body1 === 'Sun' || body1 === 'Moon' || body2 === 'Sun' || body2 === 'Moon'
  const orbMult = isLuminary ? 1.2 : 1.0

  let best: BestMajorAspectMatch | null = null

  for (const def of MAJOR_ASPECT_DEFS) {
    const adjustedMaxOrb = def.maxOrb * orbMult
    const orb = Math.abs(diff - def.angle)
    if (orb <= adjustedMaxOrb) {
      const cosineBell = 0.5 * (1.0 + Math.cos((Math.PI * orb) / adjustedMaxOrb))
      if (!best || cosineBell > best.cosineBell) {
        best = {
          type: def.type,
          angle: def.angle,
          orb,
          maxOrb: adjustedMaxOrb,
          cosineBell,
        }
      }
    }
  }
  return best
}

function evaluateAspectDeltaVector(input: AspectDeltaEvalInput): {
  deltaVec: EsmsVector4
  overrideApplied: boolean
} {
  const override = lookupArchetypalOverride(input.body1, input.body2, input.aspectType)
  if (override) {
    const scale = input.cosineBell * input.motionMultiplier * input.dignityGeomMean
    return {
      deltaVec: [
        override[0] * scale,
        override[1] * scale,
        override[2] * scale,
        override[3] * scale,
      ],
      overrideApplied: true,
    }
  }

  const s1 = getActiveSectarianVectorV2(input.body1, input.isDiurnal)
  const s2 = getActiveSectarianVectorV2(input.body2, input.isDiurnal)
  const polarity = MAJOR_ASPECT_POLARITY[input.aspectType]
  const coeff =
    OP2_ETA *
    polarity *
    input.cosineBell *
    input.motionMultiplier *
    input.dignityGeomMean *
    input.gramCoupling

  return {
    deltaVec: [
      coeff * 0.5 * (s1[0] + s2[0]),
      coeff * 0.5 * (s1[1] + s2[1]),
      coeff * 0.5 * (s1[2] + s2[2]),
      coeff * 0.5 * (s1[3] + s2[3]),
    ],
    overrideApplied: false,
  }
}

function resolveKinematicStateV2(
  state1: ResolvedBodyStateV2,
  state2: ResolvedBodyStateV2,
  long1: number,
  long2: number,
  idealAngle: number
): KinematicState {
  if (state1.longitudeSpeed === null || state2.longitudeSpeed === null) {
    return 'static'
  }
  return computeAspectKinematics(
    long1,
    long2,
    idealAngle,
    state1.longitudeSpeed,
    state2.longitudeSpeed
  ).state
}

export function evaluatePairAspectV2(
  state1: ResolvedBodyStateV2,
  state2: ResolvedBodyStateV2,
  isDiurnal: boolean
): V2AspectContribution | null {
  if (state1.longitude === null || state2.longitude === null) return null
  const match = findBestMajorAspect(state1.longitude, state2.longitude, state1.body, state2.body)
  if (!match) return null

  const kinematicState = resolveKinematicStateV2(
    state1,
    state2,
    state1.longitude,
    state2.longitude,
    match.angle
  )
  const motionMultiplier = MOTION_MULTIPLIERS[kinematicState]
  const gramCoupling = computeGramCoupling(
    getUnitSynthesisSignature(state1.body),
    getUnitSynthesisSignature(state2.body)
  )
  const dignityGeomMean = Math.sqrt(state1.dignityMultiplier * state2.dignityMultiplier)
  const { deltaVec, overrideApplied } = evaluateAspectDeltaVector({
    body1: state1.body,
    body2: state2.body,
    aspectType: match.type,
    cosineBell: match.cosineBell,
    motionMultiplier,
    dignityGeomMean,
    gramCoupling,
    isDiurnal,
  })
  const { alphaA, alphaB } = computeSusceptibilityShares(
    state1.dignityMultiplier,
    state1.inertia,
    state2.dignityMultiplier,
    state2.inertia
  )

  return {
    planet1: state1.body,
    planet2: state2.body,
    type: match.type,
    orb: match.orb,
    maxOrb: match.maxOrb,
    cosineBell: match.cosineBell,
    kinematicState,
    motionMultiplier,
    gramCoupling,
    overrideApplied,
    alpha1: alphaA,
    alpha2: alphaB,
    delta: vector4ToProperties(deltaVec),
  }
}

export function evaluateAllAspectsV2(
  states: readonly ResolvedBodyStateV2[],
  isDiurnal: boolean
): V2AspectContribution[] {
  const results: V2AspectContribution[] = []
  for (let i = 0; i < states.length; i++) {
    const s1 = states[i]
    if (!s1) continue
    for (let j = i + 1; j < states.length; j++) {
      const s2 = states[j]
      if (!s2) continue
      const contrib = evaluatePairAspectV2(s1, s2, isDiurnal)
      if (contrib) results.push(contrib)
    }
  }
  return results
}
