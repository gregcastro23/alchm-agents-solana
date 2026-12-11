import { describe, expect, it } from 'vitest'
import {
  computeMoverRecord,
  extractExistingEsmsVector,
  extractV2PositionsFromChartJson,
  isAlreadyV2AndAligned,
  parseCliArgs,
  readStoredPhysicsVersion,
  recomputeEsmsV2State,
  resolveBirthSectFromRow,
  summarizeDeltas,
} from '@/scripts/lib/backfillEsmsV2Helpers'

describe('backfillEsmsV2 helpers (--dry-run safety & idempotency)', () => {
  it('defaults strictly to dryRun=true / apply=false', () => {
    expect(parseCliArgs([])).toEqual({
      apply: false,
      dryRun: true,
      limit: null,
      table: null,
    })
    expect(parseCliArgs(['--dry-run', '--limit=25', '--table=historical_agents'])).toEqual({
      apply: false,
      dryRun: true,
      limit: 25,
      table: 'historical_agents',
    })
    expect(parseCliArgs(['--apply']).dryRun).toBe(false)
    expect(parseCliArgs(['--apply']).apply).toBe(true)
  })

  it('extracts canonical V2PlanetPositions from both nested tropical and flat planets objects', () => {
    const flat = extractV2PositionsFromChartJson({
      planets: {
        Sun: { sign: 'Leo', degree: 15.4, exactLongitude: 135.4 },
        Moon: { sign: 'Cancer', degree: 2.3 },
        NorthNode: { sign: 'Pisces', degree: 10 },
      },
    })
    expect(flat?.Sun).toEqual({ sign: 'leo', degree: 15.4, exactLongitude: 135.4 })
    expect(flat?.Moon).toEqual({ sign: 'cancer', degree: 2.3 })
    expect(flat?.NorthNode).toBeUndefined()

    const tropical = extractV2PositionsFromChartJson({
      tropical: {
        CelestialBodies: {
          all: [
            { label: 'Sun', Sign: { label: 'Aries' }, ChartPosition: { Ecliptic: { DecimalDegrees: 5.0 } } },
            { label: 'Venus', Sign: { label: 'Virgo' }, degrees: 21 },
          ],
        },
        Ascendant: { Sign: { label: 'Libra' }, degrees: 12 },
      },
    })
    expect(tropical?.Sun).toEqual({ sign: 'aries', exactLongitude: 5.0 })
    expect(tropical?.Venus).toEqual({ sign: 'virgo', degree: 21 })
    expect(tropical?.Ascendant).toEqual({ sign: 'libra', degree: 12 })
  })

  it('recomputes canonical esms-v2.0 state deterministically and skips aligned v2 rows idempotently', () => {
    const positions = extractV2PositionsFromChartJson({
      planets: {
        Sun: { sign: 'Leo', degree: 15, exactLongitude: 135 },
        Moon: { sign: 'Cancer', degree: 2, exactLongitude: 92 },
        Mercury: { sign: 'Virgo', degree: 1, exactLongitude: 151 },
      },
    })!
    const diurnal = resolveBirthSectFromRow(new Date('1991-06-23T00:00:00Z'), '12:00')
    expect(diurnal).toBe(true)

    const state = recomputeEsmsV2State(positions, diurnal)
    expect(state.physicsVersion).toBe('esms-v2.0')
    expect(state.esms.spirit).toBeGreaterThan(0)
    expect(Number.isFinite(state.kalchm)).toBe(true)

    expect(isAlreadyV2AndAligned('esms-v2.0', state.esms, state.esms)).toBe(true)
    expect(isAlreadyV2AndAligned(null, state.esms, state.esms)).toBe(false)
    expect(
      isAlreadyV2AndAligned(
        'esms-v2.0',
        { ...state.esms, spirit: state.esms.spirit + 0.1 },
        state.esms
      )
    ).toBe(false)
  })

  it('reads version/ESMS from multiple storage shapes and ranks top-5 movers by L1 delta', () => {
    expect(readStoredPhysicsVersion({ preferences: { physicsVersion: 'esms-v2.0' } })).toBe('esms-v2.0')
    expect(
      extractExistingEsmsVector({
        'Alchemy Effects': { 'Total Spirit': 2, 'Total Essence': 3, 'Total Matter': 1, 'Total Substance': 1 },
      })
    ).toEqual({ spirit: 2, essence: 3, matter: 1, substance: 1 })

    const movers = [1, 4, 2, 6, 3, 5].map(idx =>
      computeMoverRecord(
        'historical_agents',
        `id-${idx}`,
        `Agent ${idx}`,
        'v1',
        { spirit: 1, essence: 1, matter: 1, substance: 1 },
        { spirit: 1 + idx, essence: 1, matter: 1, substance: 1 }
      )
    )
    const summary = summarizeDeltas(movers)
    expect(summary.comparableCount).toBe(6)
    expect(summary.top5Movers.map(m => m.id)).toEqual(['id-6', 'id-5', 'id-4', 'id-3', 'id-2'])
    expect(summary.perAxis.spirit.max).toBe(6)
    expect(summary.perAxis.l1.min).toBe(1)
  })
})
