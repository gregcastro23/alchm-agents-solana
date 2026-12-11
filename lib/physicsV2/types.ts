/**
 * Unified Alchm Physics Model v2 (`esms-v2.0`) Type Definitions
 *
 * Strictly typed data structures for Track B (`docs/physics/UNIFIED_PHYSICS_MODEL.md`),
 * carrying zero type assertions and full Decision 16 residual provenance.
 */

import type { DignityFoldSummary } from '@/lib/calculations/dignityManifest'
import type { AlchemicalProperties, DignityType } from '@/lib/alchm-fbd/types'

export type PhysicsModelVersion = 'esms-v2.0'

/** Ordered 4-tuple `[Spirit, Essence, Matter, Substance]`. */
export type EsmsVector4 = readonly [number, number, number, number]

export type EsmsAxisKey = 'Spirit' | 'Essence' | 'Matter' | 'Substance'

export const ESMS_AXIS_KEYS: readonly EsmsAxisKey[] = ['Spirit', 'Essence', 'Matter', 'Substance']

export type CanonicalV2Body =
  | 'Sun'
  | 'Moon'
  | 'Mercury'
  | 'Venus'
  | 'Mars'
  | 'Jupiter'
  | 'Saturn'
  | 'Uranus'
  | 'Neptune'
  | 'Pluto'
  | 'Ascendant'

export const CANONICAL_V2_BODIES: readonly CanonicalV2Body[] = [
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
  'Ascendant',
]

export type MajorAspectType = 'conjunction' | 'opposition' | 'trine' | 'square' | 'sextile'

export type KinematicState = 'applying' | 'separating' | 'stationary' | 'static'

export interface V2AspectContribution {
  planet1: CanonicalV2Body
  planet2: CanonicalV2Body
  type: MajorAspectType
  orb: number
  maxOrb: number
  cosineBell: number
  kinematicState: KinematicState
  motionMultiplier: number
  gramCoupling: number
  overrideApplied: boolean
  alpha1: number
  alpha2: number
  delta: AlchemicalProperties
}

export interface V2PlanetContribution {
  /** Final clamped per-body ESMS (`max(unclampedEsms[c], 1e-6)`). */
  esms: AlchemicalProperties
  /** Layer 1 × Layer 2 intrinsic body contribution (`base × Λ_k × D_k`). */
  layer12Esms: AlchemicalProperties
  /** OP1 susceptibility-attributed aspect share (`Σ α_{k <- (a,b)} Δ_{ab}`). */
  aspectShareEsms: AlchemicalProperties
  /** Unclamped sum `layer12Esms + aspectShareEsms` prior to `1e-6` floor. */
  unclampedEsms: AlchemicalProperties
  sign: string
  alchmWeight: number
  dignityType: DignityType
  dignityEsmsScale: number
  dignityMultiplier: number
  dignityFolds: DignityFoldSummary
  isGroundingVessel: boolean
}

export interface EnhancedAlchemicalDetailV2 {
  physicsVersion: 'esms-v2.0'
  /** Clamped aggregate ESMS totals (`max(rawTotals[c], 1e-6)`). */
  totals: AlchemicalProperties
  /** Unclamped aggregate ESMS totals (`Σ layer12 + Σ Δ_{ab}`). */
  rawTotals: AlchemicalProperties
  /** Explicit Decision 16 residual (`totals - Σ perPlanet[k].esms`). */
  residual: AlchemicalProperties
  /** Sum of all pair aspect deltas `Σ Δ_{ab}`. */
  aspectModifications: AlchemicalProperties
  /** Evaluated 5-major aspect interaction records. */
  aspects: V2AspectContribution[]
  perPlanet: Record<string, V2PlanetContribution>
  ascendantInjected: boolean
}
