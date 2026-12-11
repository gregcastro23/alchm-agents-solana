/**
 * The multiplicative star-staking yield rate:
 *
 *   dailyRatePerUsdc = BASE_DAILY_RATE
 *                      × zoneDominance     (how elementally dominant the sky is for the
 *                                           star's element right now)
 *                      × chartAffinity     (the staker's natal affinity to that element)
 *                      × planetDignity     (dignity of the planet transiting the star's sign)
 *                      × visible           (1 only while the star is above the horizon)
 *
 * Every input is read from data the repo already produces: live transiting positions
 * (useLiveEphemeris / the REST ephemeris), the staker's user_natal_charts row, and the
 * star's (ra, dec). The result is signed by the attestor and minted as ESMS on claim.
 */

import { ELEMENT_TO_ESMS, signOfStar, type ZodiacSign } from './elements'
import { starAltitude } from './visibility'
import type { Element, LivePlanet, YieldRateBreakdown, YieldRateInputs } from './types'
import {
  aggregateZodiacElementalsV2,
  isNewYorkSkyDiurnalLite,
  type V2PlanetPositions,
} from '@/lib/physicsV2'
import {
  dignityFoldsForSign,
  MANIFEST_PLANETS,
  type ManifestPlanet,
} from '@/lib/calculations/dignityManifest'

/** Base ESMS minted per USDC per day before multipliers (≈22% headline at neutral). */
export const BASE_DAILY_RATE = Number(process.env.STAKING_BASE_DAILY_RATE ?? '0.0006')

const MANIFEST_SET: ReadonlySet<string> = new Set<string>(MANIFEST_PLANETS)

function clamp(value: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, value))
}

function toV2Positions(planets: LivePlanet[]): V2PlanetPositions {
  const out: V2PlanetPositions = {}
  for (const p of planets) {
    if (!p?.sign) continue
    out[p.planet] = {
      sign: String(p.sign).toLowerCase(),
      ...(typeof p.degree === 'number' && Number.isFinite(p.degree) ? { degree: p.degree } : {}),
    }
  }
  return out
}

/**
 * Sky elemental dominance for `element` using esms-v2.0 mass-, sect-, and
 * decan-modulated elementals mapped to ~0.5..2.0.
 */
export function zoneDominanceFor(
  element: Element,
  planets: LivePlanet[],
  at: Date = new Date()
): number {
  if (planets.length === 0) return 1
  const isDiurnal = isNewYorkSkyDiurnalLite(at)
  const shares = aggregateZodiacElementalsV2(toV2Positions(planets), isDiurnal)
  const share = shares[element] ?? 0.25
  return clamp(0.5 + share * 3.0, 0.5, 2.0)
}

/**
 * Staker's natal affinity to the star's element, ~0.5..2.5 (1.0 when no chart).
 * Supports both raw esms-v2.0 totals (vector max <= 10) and 0..100 percentages.
 */
export function chartAffinityFor(element: Element, natal?: YieldRateInputs['natal']): number {
  if (!natal) return 1
  let affinity = 0.75
  if (natal.dominantElement && String(natal.dominantElement) === element) affinity += 0.5

  const rawByElement: Record<Element, number | null | undefined> = {
    Fire: natal.spiritScore,
    Water: natal.essenceScore,
    Earth: natal.matterScore,
    Air: natal.substanceScore,
  }
  const sp = typeof natal.spiritScore === 'number' && Number.isFinite(natal.spiritScore) ? Math.max(0, natal.spiritScore) : 0
  const es = typeof natal.essenceScore === 'number' && Number.isFinite(natal.essenceScore) ? Math.max(0, natal.essenceScore) : 0
  const ma = typeof natal.matterScore === 'number' && Number.isFinite(natal.matterScore) ? Math.max(0, natal.matterScore) : 0
  const su = typeof natal.substanceScore === 'number' && Number.isFinite(natal.substanceScore) ? Math.max(0, natal.substanceScore) : 0
  const vectorSum = sp + es + ma + su
  const vectorMax = Math.max(sp, es, ma, su)

  const raw = rawByElement[element]
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    const normalizedShare = vectorMax <= 10 && vectorSum > 0 ? raw / vectorSum : clamp(raw / 100, 0, 1)
    affinity += clamp(normalizedShare, 0, 1) * 0.5
  }
  if (typeof natal.monicaConstant === 'number') {
    affinity += clamp(natal.monicaConstant, 0, 1) * 0.5
  }
  return clamp(affinity, 0.5, 2.5)
}

/**
 * Dignity multiplier from planets transiting the star's sign using the
 * 5-fold dignity manifest (`DIGNITY_SCORE_DIVISOR = 50.0`) and UTC-safe sect.
 */
export function planetDignityFor(
  starSign: ZodiacSign,
  planets: LivePlanet[],
  at: Date = new Date()
): number {
  const sect = isNewYorkSkyDiurnalLite(at) ? 'diurnal' : 'nocturnal'
  const signLower = String(starSign).toLowerCase()
  let delta = 0
  for (const p of planets) {
    if (String(p.sign).toLowerCase() !== signLower) continue
    if (!MANIFEST_SET.has(p.planet)) continue
    const folds = dignityFoldsForSign(p.planet as ManifestPlanet, signLower, sect)
    delta += folds.multiplier - 1
  }
  return clamp(1 + delta, 0.75, 2.0)
}

/** Compute the full yield-rate breakdown for one star + staker at an instant. */
export function computeYieldRate(inputs: YieldRateInputs): YieldRateBreakdown {
  const { star, planets, natal, observer, at = new Date() } = inputs
  const element = star.element
  const esmsId = ELEMENT_TO_ESMS[element]

  // The star's exact sign drives the dignity check for any planet conjunct it.
  const sign = signOfStar(star)

  const zoneDominance = zoneDominanceFor(element, planets, at)
  const chartAffinity = chartAffinityFor(element, natal)
  const planetDignity = planetDignityFor(sign, planets, at)

  let altitudeDeg = 90
  let visible = true
  if (observer) {
    const alt = starAltitude(star.ra, star.dec, observer.lat, observer.lon, at)
    altitudeDeg = alt.altitudeDeg
    visible = alt.visible
  }

  const dailyRatePerUsdc =
    BASE_DAILY_RATE * zoneDominance * chartAffinity * planetDignity * (visible ? 1 : 0)

  return {
    esmsId,
    element,
    baseDailyRate: BASE_DAILY_RATE,
    zoneDominance,
    chartAffinity,
    planetDignity,
    visible,
    altitudeDeg,
    dailyRatePerUsdc,
    apyPct: dailyRatePerUsdc * 365 * 100,
  }
}

/** ESMS (18-dp) accrued for a window: principal(USDC) × dailyRate × visibleDays. */
export function accruedEsms(
  principalUsdc: number,
  dailyRatePerUsdc: number,
  elapsedVisibleSeconds: number
): bigint {
  const days = elapsedVisibleSeconds / 86_400
  const amount = principalUsdc * dailyRatePerUsdc * days
  if (!Number.isFinite(amount) || amount <= 0) return 0n
  // Scale to 18-dp ESMS.
  return BigInt(Math.floor(amount * 1e18))
}
