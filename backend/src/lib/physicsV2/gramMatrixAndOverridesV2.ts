/**
 * Track B.4 — Open Problems 1 & 2 (`docs/physics/UNIFIED_PHYSICS_MODEL.md`):
 * - OP1 Susceptibility Attribution (`u_k = max(D_k, 0.1) / Λ_k`, `α_a + α_b ≡ 1`)
 * - OP2 45-Pair Gram-Matrix Reinforcement + Synthesis (`G_reinf + G_syn` with
 *   Substance × Matter null `G_{M,Σ} = G_{Σ,M} = 0`, `η = 0.04`)
 * - 10 Archetypal Pair Overrides (`SYNTHESIS_MODEL.md` §12 / `aspectESMSEffects.ts`)
 */

import type { AlchemicalProperties } from './fbdTypes.js'
import { PLANETARY_SECTARIAN_ESMS_V2 } from './sectAndDecansV2.js'
import type {
  CanonicalV2Body,
  EsmsVector4,
  KinematicState,
  MajorAspectType,
} from './types.js'

export const OP2_ETA = 0.04
export const MIN_DIGNITY_SUSCEPTIBILITY_FLOOR = 0.1

export const GRAM_TOTAL: readonly [EsmsVector4, EsmsVector4, EsmsVector4, EsmsVector4] = [
  [3.0, 2.5, 2.0, 2.5],
  [2.5, 2.0, 1.5, 2.0],
  [2.0, 1.5, 1.0, 0.0],
  [2.5, 2.0, 0.0, 2.0],
]

export const MAJOR_ASPECT_POLARITY: Readonly<Record<MajorAspectType, number>> = {
  conjunction: 1.0,
  trine: 2.0 / 3.0,
  sextile: 1.0 / 3.0,
  square: -0.5,
  opposition: -1.0,
}

export const MOTION_MULTIPLIERS: Readonly<Record<KinematicState, number>> = {
  applying: 8.0 / 7.0,
  stationary: 1.0,
  separating: 6.0 / 7.0,
  static: 1.0,
}

const UNIT_SYNTHESIS_SIGNATURES: Readonly<Record<CanonicalV2Body, EsmsVector4>> = {
  Sun: [1.0, 0.0, 0.0, 0.0],
  Moon: [0.0, 0.5, 0.5, 0.0],
  Mercury: [0.5, 0.0, 0.0, 0.5],
  Venus: [0.0, 0.5, 0.5, 0.0],
  Mars: [0.0, 0.5, 0.5, 0.0],
  Jupiter: [0.5, 0.5, 0.0, 0.0],
  Saturn: [0.5, 0.0, 0.5, 0.0],
  Uranus: [0.0, 0.5, 0.5, 0.0],
  Neptune: [0.0, 0.5, 0.0, 0.5],
  Pluto: [0.0, 0.5, 0.5, 0.0],
  Ascendant: [0.25, 0.25, 0.25, 0.25],
}

export const ARCHETYPAL_PAIR_OVERRIDES: Readonly<
  Record<string, Partial<Record<MajorAspectType, EsmsVector4>>>
> = {
  'Moon-Sun': {
    conjunction: [-0.5, -0.5, 0.0, 0.0],
    opposition: [0.3, 0.3, 0.0, 0.0],
    square: [-0.1, -0.1, 0.2, 0.0],
  },
  'Mars-Venus': {
    conjunction: [0.0, 0.4, 0.2, 0.0],
    opposition: [0.0, -0.2, 0.0, 0.2],
    square: [0.0, -0.1, 0.3, 0.0],
  },
  'Jupiter-Mercury': {
    conjunction: [0.4, 0.0, 0.0, 0.2],
    opposition: [0.1, 0.0, 0.0, 0.2],
  },
  'Saturn-Sun': {
    conjunction: [-0.3, 0.0, 0.4, 0.2],
    opposition: [0.0, 0.0, 0.2, 0.3],
  },
}

export function getUnitSynthesisSignature(body: CanonicalV2Body): EsmsVector4 {
  return UNIT_SYNTHESIS_SIGNATURES[body]
}

export function getActiveSectarianVectorV2(body: CanonicalV2Body, isDiurnal: boolean): EsmsVector4 {
  const entry = isDiurnal
    ? PLANETARY_SECTARIAN_ESMS_V2[body].diurnal
    : PLANETARY_SECTARIAN_ESMS_V2[body].nocturnal
  return [entry.Spirit, entry.Essence, entry.Matter, entry.Substance]
}

export function lookupArchetypalOverride(
  bodyA: CanonicalV2Body,
  bodyB: CanonicalV2Body,
  aspectType: MajorAspectType
): EsmsVector4 | undefined {
  const pairKey = bodyA < bodyB ? `${bodyA}-${bodyB}` : `${bodyB}-${bodyA}`
  return ARCHETYPAL_PAIR_OVERRIDES[pairKey]?.[aspectType]
}

export function computeGramCoupling(u: EsmsVector4, v: EsmsVector4): number {
  let sum = 0
  for (let i = 0; i < 4; i++) {
    const row = GRAM_TOTAL[i]
    const ui = u[i]
    if (!row || ui === undefined || ui === 0) continue
    for (let j = 0; j < 4; j++) {
      const gij = row[j]
      const vj = v[j]
      if (gij !== undefined && vj !== undefined && vj !== 0) {
        sum += ui * gij * vj
      }
    }
  }
  return sum
}

export function computeSusceptibilityShares(
  dignityA: number,
  inertiaA: number,
  dignityB: number,
  inertiaB: number
): { alphaA: number; alphaB: number } {
  const dA = Math.max(dignityA, MIN_DIGNITY_SUSCEPTIBILITY_FLOOR)
  const dB = Math.max(dignityB, MIN_DIGNITY_SUSCEPTIBILITY_FLOOR)
  const uA = dA / inertiaA
  const uB = dB / inertiaB
  const alphaA = uA / (uA + uB)
  const alphaB = 1.0 - alphaA
  return { alphaA, alphaB }
}

export function vector4ToProperties(vec: EsmsVector4): AlchemicalProperties {
  return {
    Spirit: vec[0],
    Essence: vec[1],
    Matter: vec[2],
    Substance: vec[3],
  }
}
