/**
 * Unified Alchm Physics Model v2 (`esms-v2.0`) Conformance & Parity Suite
 *
 * Verifies every Track B ruling across all 27 golden charts in
 * `test/fixtures/esms_conformance_v2.json` alongside `planetaryAlchemyMapping.ts`
 * and `adapter.ts` cutover guarantees.
 */

import { describe, expect, it } from 'vitest'
import v2Fixture from '../fixtures/esms_conformance_v2.json'
import { assertManifestInvariants } from '@/lib/calculations/dignityManifest'
import { isNewYorkSkyDiurnalLite } from '@/lib/astrology/observerSolarSect'
import {
  aggregateZodiacElementalsV2,
  calculateAlchemicalFromPlanetsDetailedV2,
  calculatePositionalAscendantVesselV2,
  CANONICAL_V2_BODIES,
  computeDecanElementalWeights,
  computeGramCoupling,
  computeSusceptibilityShares,
  ESMS_AXIS_KEYS,
  ESMS_CHANNEL_FLOOR,
  evaluateAllAspectsV2,
  getGravitationalInertiaV2,
  getSectElementsV2,
  GRAM_TOTAL,
  inertialMassWeightV2,
  isExcludedAspectBodyV2,
  PLANETARY_SECTARIAN_ESMS_V2,
  ZODIAC_SIGNS_LOWER,
  type ResolvedBodyStateV2,
} from '@/lib/physicsV2'
import {
  aggregateEnhancedZodiacElementals,
  calculateAlchemicalFromPlanets,
  calculateEnhancedAlchemicalFromPlanets,
  calculateEnhancedAlchemicalFromPlanetsDetailed,
  isSectDiurnal,
  PLANETARY_SECTARIAN_ALCHEMICAL,
  PLANETARY_SECTARIAN_ESMS,
} from '@/lib/alchm-fbd/planetaryAlchemyMapping'
import { isDiurnal } from '@/lib/alchm-fbd/adapter'

describe('Unified Physics Track B (`esms-v2.0`) Conformance Suite', () => {
  it('contains 27 golden charts and passes dignity manifest invariants', () => {
    expect(v2Fixture.version).toBe('esms-v2.0')
    expect(v2Fixture.charts.length).toBe(27)
    expect(() => assertManifestInvariants()).not.toThrow()
  })

  it('enforces Track B.1 §1a dual-axis Moon and inverted Uranus sect assignments', () => {
    const dualMoon = { Spirit: 0, Essence: 1, Matter: 1, Substance: 0 }
    expect(PLANETARY_SECTARIAN_ESMS_V2.Moon.diurnal).toEqual(dualMoon)
    expect(PLANETARY_SECTARIAN_ESMS_V2.Moon.nocturnal).toEqual(dualMoon)
    expect(PLANETARY_SECTARIAN_ESMS_V2.Uranus.diurnal).toEqual({
      Spirit: 0,
      Essence: 0,
      Matter: 1,
      Substance: 0,
    })
    expect(PLANETARY_SECTARIAN_ESMS_V2.Uranus.nocturnal).toEqual({
      Spirit: 0,
      Essence: 1,
      Matter: 0,
      Substance: 0,
    })

    // Cutover parity on planetaryAlchemyMapping.ts exports
    expect(PLANETARY_SECTARIAN_ESMS.Moon).toEqual(PLANETARY_SECTARIAN_ESMS_V2.Moon)
    expect(PLANETARY_SECTARIAN_ESMS.Uranus).toEqual(PLANETARY_SECTARIAN_ESMS_V2.Uranus)
    expect(PLANETARY_SECTARIAN_ALCHEMICAL.Moon).toEqual(PLANETARY_SECTARIAN_ESMS_V2.Moon)
    expect(PLANETARY_SECTARIAN_ALCHEMICAL.Uranus).toEqual(PLANETARY_SECTARIAN_ESMS_V2.Uranus)

    expect(inertialMassWeightV2('Uranus')).toBeCloseTo(0.525052, 6)
    expect(inertialMassWeightV2('Moon')).toBeCloseTo(0.190356, 6)
    for (const body of CANONICAL_V2_BODIES) {
      expect(getGravitationalInertiaV2(body)).toBeGreaterThan(0)
      if (body !== 'Ascendant') {
        expect(getSectElementsV2(body)).toBeDefined()
      }
    }
    expect(isExcludedAspectBodyV2('North Node')).toBe(true)
    for (const sign of ZODIAC_SIGNS_LOWER) {
      expect(calculatePositionalAscendantVesselV2(sign, 15).Spirit).toBeGreaterThan(0)
    }
  })

  it('enforces Track B.2 non-degenerate decan modulation across all 24 sign x sect cells', () => {
    for (let signIdx = 0; signIdx < 12; signIdx++) {
      for (const diurnal of [true, false]) {
        const d1 = JSON.stringify(computeDecanElementalWeights(signIdx, 5, diurnal))
        const d2 = JSON.stringify(computeDecanElementalWeights(signIdx, 15, diurnal))
        const d3 = JSON.stringify(computeDecanElementalWeights(signIdx, 25, diurnal))
        expect(d1).not.toBe(d2)
        expect(d2).not.toBe(d3)
        expect(d1).not.toBe(d3)
      }
    }

    const signOnly = { Sun: 'aries', Moon: 'cancer', Saturn: 'capricorn' }
    expect(aggregateEnhancedZodiacElementals(signOnly, true)).toEqual(
      aggregateZodiacElementalsV2(signOnly, true)
    )
  })

  it('enforces Track B.3 Decision 11 applying (8/7) vs separating (6/7) vs stationary (1.0) kinematics', () => {
    const applyingStates: ResolvedBodyStateV2[] = [
      { body: 'Sun', longitude: 0, longitudeSpeed: 1.0, inertia: 1.0, dignityMultiplier: 1.0 },
      { body: 'Mars', longitude: 122, longitudeSpeed: 0.4, inertia: 0.3, dignityMultiplier: 1.0 },
    ]
    const separatingStates: ResolvedBodyStateV2[] = [
      { body: 'Sun', longitude: 0, longitudeSpeed: 0.4, inertia: 1.0, dignityMultiplier: 1.0 },
      { body: 'Mars', longitude: 122, longitudeSpeed: 1.0, inertia: 0.3, dignityMultiplier: 1.0 },
    ]
    const stationaryStates: ResolvedBodyStateV2[] = [
      { body: 'Sun', longitude: 0, longitudeSpeed: 0.5, inertia: 1.0, dignityMultiplier: 1.0 },
      { body: 'Mars', longitude: 122, longitudeSpeed: 0.5, inertia: 0.3, dignityMultiplier: 1.0 },
    ]

    const [applying] = evaluateAllAspectsV2(applyingStates, true)
    const [separating] = evaluateAllAspectsV2(separatingStates, true)
    const [stationary] = evaluateAllAspectsV2(stationaryStates, true)

    expect(applying?.kinematicState).toBe('applying')
    expect(applying?.motionMultiplier).toBeCloseTo(8 / 7, 12)
    expect(separating?.kinematicState).toBe('separating')
    expect(separating?.motionMultiplier).toBeCloseTo(6 / 7, 12)
    expect(stationary?.kinematicState).toBe('stationary')
    expect(stationary?.motionMultiplier).toBe(1)
    expect((applying?.motionMultiplier ?? 0) / (separating?.motionMultiplier ?? 1)).toBeCloseTo(
      4 / 3,
      12
    )
  })

  it('enforces Track B.4 Substance x Matter Gram null and OP1 exact normalization', () => {
    expect(GRAM_TOTAL[2][3]).toBe(0)
    expect(GRAM_TOTAL[3][2]).toBe(0)
    expect(computeGramCoupling([0, 0, 1, 0], [0, 0, 0, 1])).toBe(0)
    const { alphaA, alphaB } = computeSusceptibilityShares(1.14, 1.0, 0.9, 0.190356)
    expect(alphaA + alphaB).toBe(1.0)
    expect(alphaB).toBeGreaterThan(alphaA)
  })

  it('uses UTC-safe NEW_YORK_OBSERVER sect across observerSolarSect, planetaryAlchemyMapping, and adapter', () => {
    const nyNoonUtc = new Date('2026-06-21T16:00:00.000Z') // ~noon EDT in NY
    const nyMidnightUtc = new Date('2026-06-21T04:00:00.000Z') // ~midnight EDT in NY
    expect(isNewYorkSkyDiurnalLite(nyNoonUtc)).toBe(true)
    expect(isNewYorkSkyDiurnalLite(nyMidnightUtc)).toBe(false)
    expect(isSectDiurnal(nyNoonUtc)).toBe(true)
    expect(isSectDiurnal(nyMidnightUtc)).toBe(false)
    expect(isDiurnal(nyNoonUtc)).toBe(true)
    expect(isDiurnal(nyMidnightUtc)).toBe(false)
  })

  v2Fixture.charts.forEach(chart => {
    it(`reproduces golden v2 fixture and Decision 16 reconciliation within 1e-12 for ${chart.id}`, () => {
      const detail = calculateAlchemicalFromPlanetsDetailedV2(
        chart.planetary_positions,
        chart.is_diurnal,
        { injectAscendant: true }
      )
      const routedTotals = calculateAlchemicalFromPlanets(
        chart.planetary_positions,
        chart.is_diurnal,
        { injectAscendant: true }
      )
      const routedEnhancedTotals = calculateEnhancedAlchemicalFromPlanets(
        chart.planetary_positions,
        chart.is_diurnal
      )
      const routedDetail = calculateEnhancedAlchemicalFromPlanetsDetailed(
        chart.planetary_positions,
        chart.is_diurnal
      )

      expect(routedTotals).toEqual(detail.totals)
      expect(routedEnhancedTotals).toEqual(detail.totals)
      expect(routedDetail.physicsVersion).toBe('esms-v2.0')
      expect(routedDetail.totals).toEqual(detail.totals)
      expect(routedDetail.residual).toEqual(detail.residual)

      const sumClamped = { Spirit: 0, Essence: 0, Matter: 0, Substance: 0 }
      const rawExpMap: Record<
        string,
        { Spirit: number; Essence: number; Matter: number; Substance: number } | undefined
      > = chart.expected_per_planet_esms

      for (const [body, contrib] of Object.entries(detail.perPlanet)) {
        const expBody = rawExpMap[body]
        expect(expBody).toBeDefined()
        for (const axis of ESMS_AXIS_KEYS) {
          expect(contrib.esms[axis]).toBeGreaterThanOrEqual(ESMS_CHANNEL_FLOOR)
          if (expBody) {
            expect(Math.abs(contrib.esms[axis] - expBody[axis])).toBeLessThanOrEqual(1e-12)
          }
          sumClamped[axis] += contrib.esms[axis]
        }
      }

      const axisPairs: ReadonlyArray<
        readonly [
          'Spirit' | 'Essence' | 'Matter' | 'Substance',
          'spirit' | 'essence' | 'matter' | 'substance',
        ]
      > = [
        ['Spirit', 'spirit'],
        ['Essence', 'essence'],
        ['Matter', 'matter'],
        ['Substance', 'substance'],
      ]

      for (const [axis, lower] of axisPairs) {
        expect(detail.totals[axis]).toBeGreaterThanOrEqual(ESMS_CHANNEL_FLOOR)
        expect(Math.abs(detail.totals[axis] - chart.expected[lower])).toBeLessThanOrEqual(1e-12)
        expect(
          Math.abs(detail.rawTotals[axis] - chart.expected_raw_totals[lower])
        ).toBeLessThanOrEqual(1e-12)
        expect(
          Math.abs(detail.residual[axis] - chart.expected_residual[lower])
        ).toBeLessThanOrEqual(1e-12)
        expect(
          Math.abs(detail.aspectModifications[axis] - chart.expected_aspect_modifications[lower])
        ).toBeLessThanOrEqual(1e-12)
        expect(
          Math.abs(sumClamped[axis] + detail.residual[axis] - detail.totals[axis])
        ).toBeLessThanOrEqual(1e-12)
      }

      const elemPositions = detail.ascendantInjected
        ? { ...chart.planetary_positions, Ascendant: { sign: 'aries', degree: 0 } }
        : chart.planetary_positions
      const elem = aggregateZodiacElementalsV2(elemPositions, chart.is_diurnal)
      const elementKeys: ReadonlyArray<'Fire' | 'Water' | 'Earth' | 'Air'> = [
        'Fire',
        'Water',
        'Earth',
        'Air',
      ]
      for (const el of elementKeys) {
        expect(Math.abs(elem[el] - chart.expected_elemental_balance[el])).toBeLessThanOrEqual(1e-12)
      }
    })
  })

  it('verifies v2_chart_26_hard_aspect_floor_reconciliation triggers 1e-6 floor and non-zero residual', () => {
    const floorChart = v2Fixture.charts.find(
      c => c.id === 'v2_chart_26_hard_aspect_floor_reconciliation'
    )
    expect(floorChart).toBeDefined()
    if (!floorChart) return
    expect(floorChart.expected_raw_totals.spirit).toBeLessThan(ESMS_CHANNEL_FLOOR)
    expect(floorChart.expected.spirit).toBe(ESMS_CHANNEL_FLOOR)
    expect(Math.abs(floorChart.expected_residual.spirit)).toBeGreaterThan(1e-5)
  })
})
