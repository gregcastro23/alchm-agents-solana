/**
 * Node-Backend Mirror (`backend/src/lib/physicsV2/*`) Conformance & Lockstep Suite
 *
 * Ensures the standalone Node-backend physics mirror remains pinned within <= 1e-12
 * against the 27 golden charts in `test/fixtures/esms_conformance_v2.json` and bit-locked
 * (<= 1e-15) against canonical `lib/physicsV2`.
 */

import { describe, expect, it } from 'vitest'
import v2Fixture from '../fixtures/esms_conformance_v2.json'
import {
  aggregateZodiacElementalsV2 as backendAggregateElementalsV2,
  calculateAlchemicalFromPlanetsDetailedV2 as backendCalculateDetailedV2,
  isNewYorkSkyDiurnalLite as backendIsDiurnalLite,
} from '@/backend/src/lib/physicsV2/index'
import {
  aggregateZodiacElementalsV2 as coreAggregateElementalsV2,
  calculateAlchemicalFromPlanetsDetailedV2 as coreCalculateDetailedV2,
  isNewYorkSkyDiurnalLite as coreIsDiurnalLite,
  ESMS_AXIS_KEYS,
  ESMS_CHANNEL_FLOOR,
} from '@/lib/physicsV2'

describe('backend/src/lib/physicsV2 conformance & lib/physicsV2 parity', () => {
  it('matches all 27 golden charts within <= 1e-12 and lib/physicsV2 within <= 1e-15', () => {
    expect(v2Fixture.charts.length).toBe(27)

    for (const chart of v2Fixture.charts) {
      const backendDetail = backendCalculateDetailedV2(chart.planetary_positions, chart.is_diurnal)
      const coreDetail = coreCalculateDetailedV2(chart.planetary_positions, chart.is_diurnal)

      expect(backendDetail.physicsVersion).toBe('esms-v2.0')
      expect(backendDetail.ascendantInjected).toBe(coreDetail.ascendantInjected)

      const axisPairs = [
        ['Spirit', 'spirit'],
        ['Essence', 'essence'],
        ['Matter', 'matter'],
        ['Substance', 'substance'],
      ] as const

      for (const [axis, lower] of axisPairs) {
        expect(backendDetail.totals[axis]).toBeGreaterThanOrEqual(ESMS_CHANNEL_FLOOR)
        expect(Math.abs(backendDetail.totals[axis] - chart.expected[lower])).toBeLessThanOrEqual(
          1e-12
        )
        expect(
          Math.abs(backendDetail.residual[axis] - chart.expected_residual[lower])
        ).toBeLessThanOrEqual(1e-12)
        expect(
          Math.abs(backendDetail.totals[axis] - coreDetail.totals[axis])
        ).toBeLessThanOrEqual(1e-15)
        expect(
          Math.abs(backendDetail.residual[axis] - coreDetail.residual[axis])
        ).toBeLessThanOrEqual(1e-15)
      }

      const expectedPerPlanet = chart.expected_per_planet_esms as Record<
        string,
        Record<(typeof ESMS_AXIS_KEYS)[number], number> | undefined
      >

      for (const [body, contrib] of Object.entries(backendDetail.perPlanet)) {
        const expBody = expectedPerPlanet[body]
        const coreBody = coreDetail.perPlanet[body]
        expect(expBody).toBeDefined()
        expect(coreBody).toBeDefined()
        for (const axis of ESMS_AXIS_KEYS) {
          expect(contrib.esms[axis]).toBeGreaterThanOrEqual(ESMS_CHANNEL_FLOOR)
          if (expBody) {
            expect(Math.abs(contrib.esms[axis] - expBody[axis])).toBeLessThanOrEqual(1e-12)
          }
          if (coreBody) {
            expect(Math.abs(contrib.esms[axis] - coreBody.esms[axis])).toBeLessThanOrEqual(1e-15)
          }
        }
      }

      const elemPositions = backendDetail.ascendantInjected
        ? { ...chart.planetary_positions, Ascendant: { sign: 'aries', degree: 0 } }
        : chart.planetary_positions
      const backendElem = backendAggregateElementalsV2(elemPositions, chart.is_diurnal)
      const coreElem = coreAggregateElementalsV2(elemPositions, chart.is_diurnal)
      for (const el of ['Fire', 'Water', 'Earth', 'Air'] as const) {
        expect(
          Math.abs(backendElem[el] - chart.expected_elemental_balance[el])
        ).toBeLessThanOrEqual(1e-12)
        expect(Math.abs(backendElem[el] - coreElem[el])).toBeLessThanOrEqual(1e-15)
      }
    }
  })

  it('matches UTC-safe New York observer solar sect identically across lib and backend', () => {
    const timestamps = [
      '2026-06-21T16:00:00Z', // Noon EDT (day)
      '2026-06-21T06:00:00Z', // 02:00 EDT (night)
      '2026-12-21T17:00:00Z', // Noon EST (day)
      '2026-12-21T03:00:00Z', // 22:00 EST (night)
    ]
    for (const iso of timestamps) {
      const dt = new Date(iso)
      expect(backendIsDiurnalLite(dt)).toBe(coreIsDiurnalLite(dt))
    }
  })
})
