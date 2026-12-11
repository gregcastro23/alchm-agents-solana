import { describe, it, expect } from 'vitest'
import {
  computeExtendedPoints,
  lonToSignDeg,
  type ComputeExtendedPointsInput,
} from '@/lib/context-card/extended-points'
import {
  computeTransits,
  synergyLead,
  DEMO_SKY,
  type SkySource,
} from '@/lib/context-card/transit-engine'
import { buildOutput, buildMultiChartOutput, fmtDegree } from '@/lib/context-card/serializers'
import { buildContextCardDataFromChart } from '@/lib/context-card/from-natal-chart'
import { calculateAllPlanets } from '@/lib/enhanced-astronomical-calculator'
import { calculateAlchemicalFromPlanetsDetailedV2, isNewYorkSkyDiurnalLite, type V2PlanetPositions } from '@/lib/physicsV2'
import {
  assignHouse,
  computeAngleAndNodeAspects,
  computeAnnualProfection,
  computeAspectPatterns,
  computeChartRulerDetail,
  computeDispositorSummary,
  computeSect,
  computeStelliums,
  enrichHousesWithRulers,
  formatIsoWithOffset,
} from '@/lib/context-card/chart-analysis'
import { DEMO_CARD_DATA } from '@/lib/context-card/demo-data'
import type { ContextCardData, ExportOptions } from '@/lib/context-card/types'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const norm360 = (x: number) => ((x % 360) + 360) % 360

const ALL_OPTS: ExportOptions = {
  promptHeader: true,
  synopsis: true,
  houses: true,
  aspects: true,
  minorAspects: true,
  transits: true,
  alchm: true,
  annotated: false,
}

// ---------------------------------------------------------------------------
// Extended points
// ---------------------------------------------------------------------------

describe('computeExtendedPoints', () => {
  const base: ComputeExtendedPointsInput = {
    date: new Date(Date.UTC(1990, 5, 1, 14, 17)),
    observerLon: -73.9442,
    ascendantLon: 138,
    sunLon: 71,
    moonLon: 233,
  }

  it('returns Ascendant when provided', () => {
    const pts = computeExtendedPoints(base)
    const asc = pts.find(p => p.body === 'Ascendant')
    expect(asc).toBeDefined()
    expect(asc!.lon).toBe(138)
    expect(asc!.retro).toBe(false)
  })

  it('omits Ascendant when null', () => {
    const pts = computeExtendedPoints({ ...base, ascendantLon: null })
    expect(pts.find(p => p.body === 'Ascendant')).toBeUndefined()
  })

  it('returns Midheaven in 0..360 when observerLon given', () => {
    const pts = computeExtendedPoints(base)
    const mc = pts.find(p => p.body === 'Midheaven')
    expect(mc).toBeDefined()
    expect(mc!.lon).toBeGreaterThanOrEqual(0)
    expect(mc!.lon).toBeLessThan(360)
    expect(mc!.retro).toBe(false)
  })

  it('omits Midheaven when observerLon is undefined', () => {
    const pts = computeExtendedPoints({ ...base, observerLon: undefined })
    expect(pts.find(p => p.body === 'Midheaven')).toBeUndefined()
  })

  it('North and South Node are 180° apart and retrograde', () => {
    const pts = computeExtendedPoints(base)
    const nn = pts.find(p => p.body === 'North Node')!
    const sn = pts.find(p => p.body === 'South Node')!
    expect(nn.retro).toBe(true)
    expect(sn.retro).toBe(true)
    expect(Math.abs(norm360(sn.lon - nn.lon) - 180)).toBeLessThan(1e-6)
  })

  it('North Node for 1990-06-01 is in the Aquarius range (~290-325°)', () => {
    const pts = computeExtendedPoints(base)
    const nn = pts.find(p => p.body === 'North Node')!
    expect(nn.lon).toBeGreaterThan(290)
    expect(nn.lon).toBeLessThan(325)
  })

  it('returns Lilith in 0..360', () => {
    const pts = computeExtendedPoints(base)
    const lil = pts.find(p => p.body === 'Lilith')!
    expect(lil).toBeDefined()
    expect(lil.lon).toBeGreaterThanOrEqual(0)
    expect(lil.lon).toBeLessThan(360)
    expect(lil.retro).toBe(false)
  })

  it('Part of Fortune = Asc + Moon - Sun', () => {
    const pts = computeExtendedPoints(base)
    const pof = pts.find(p => p.body === 'Part of Fortune')!
    expect(pof).toBeDefined()
    const expected = norm360(138 + 233 - 71)
    expect(Math.abs(pof.lon - expected)).toBeLessThan(1e-6)
  })

  it('omits Part of Fortune when any input is null', () => {
    const pts = computeExtendedPoints({ ...base, sunLon: null })
    expect(pts.find(p => p.body === 'Part of Fortune')).toBeUndefined()
  })

  it('all longitudes are in 0..360', () => {
    const pts = computeExtendedPoints(base)
    for (const p of pts) {
      expect(p.lon).toBeGreaterThanOrEqual(0)
      expect(p.lon).toBeLessThan(360)
    }
  })
})

describe('lonToSignDeg', () => {
  it('0° = Aries 0°', () => {
    const r = lonToSignDeg(0)
    expect(r.sign).toBe('Aries')
    expect(r.deg).toBe(0)
  })

  it('71° = Gemini 11°', () => {
    const r = lonToSignDeg(71)
    expect(r.sign).toBe('Gemini')
    expect(r.deg).toBe(11)
  })

  it('359.9° = Pisces ~29.9°', () => {
    const r = lonToSignDeg(359.9)
    expect(r.sign).toBe('Pisces')
    expect(r.deg).toBeCloseTo(29.9, 1)
  })

  it('wraps negative longitudes', () => {
    const r = lonToSignDeg(-30)
    expect(r.sign).toBe('Pisces')
    expect(r.deg).toBe(0)
  })

  it('wraps 360+ longitudes', () => {
    const r = lonToSignDeg(390)
    expect(r.sign).toBe('Taurus')
    expect(r.deg).toBe(0)
  })
})

// ---------------------------------------------------------------------------
// Transit engine
// ---------------------------------------------------------------------------

describe('computeTransits', () => {
  it('returns aspects sorted by orb (tightest first)', () => {
    const result = computeTransits(DEMO_CARD_DATA.points, DEMO_SKY)
    for (let i = 1; i < result.aspects.length; i++) {
      expect(result.aspects[i].orb).toBeGreaterThanOrEqual(result.aspects[i - 1].orb)
    }
  })

  it('respects the cap parameter', () => {
    const full = computeTransits(DEMO_CARD_DATA.points, DEMO_SKY, 100)
    const capped = computeTransits(DEMO_CARD_DATA.points, DEMO_SKY, 3)
    expect(capped.aspects.length).toBeLessThanOrEqual(3)
    expect(full.aspects.length).toBeGreaterThanOrEqual(capped.aspects.length)
  })

  it('passes through sky meta unchanged', () => {
    const result = computeTransits(DEMO_CARD_DATA.points, DEMO_SKY)
    expect(result.meta).toEqual(DEMO_SKY.meta)
  })

  it('produces valid aspect types', () => {
    const VALID = ['conjunction', 'opposition', 'trine', 'square', 'sextile', 'quincunx']
    const result = computeTransits(DEMO_CARD_DATA.points, DEMO_SKY)
    for (const a of result.aspects) {
      expect(VALID).toContain(a.type)
    }
  })

  it('orbs are non-negative', () => {
    const result = computeTransits(DEMO_CARD_DATA.points, DEMO_SKY)
    for (const a of result.aspects) {
      expect(a.orb).toBeGreaterThanOrEqual(0)
    }
  })

  it('returns empty aspects for empty natal chart', () => {
    const result = computeTransits([], DEMO_SKY)
    expect(result.aspects).toHaveLength(0)
  })

  it('returns empty aspects for empty sky', () => {
    const emptySky: SkySource = { positions: [], meta: DEMO_SKY.meta }
    const result = computeTransits(DEMO_CARD_DATA.points, emptySky)
    expect(result.aspects).toHaveLength(0)
  })

  it('finds a conjunction when two bodies share the same degree', () => {
    const sky: SkySource = {
      positions: [{ planet: 'Mars', sign: 'Gemini', degree: 11.15 }],
      meta: DEMO_SKY.meta,
    }
    const result = computeTransits(DEMO_CARD_DATA.points, sky, 100)
    const hit = result.aspects.find(
      a => a.t === 'Mars' && a.n === 'Sun' && a.type === 'conjunction'
    )
    expect(hit).toBeDefined()
    expect(hit!.orb).toBe(0)
  })
})

describe('synergyLead', () => {
  it('produces a non-empty string with transit data', () => {
    const transits = computeTransits(DEMO_CARD_DATA.points, DEMO_SKY)
    const lead = synergyLead(transits)
    expect(lead.length).toBeGreaterThan(0)
    expect(lead).toContain(DEMO_SKY.meta.moonPhase)
  })

  it('handles zero aspects gracefully', () => {
    const transits = computeTransits([], DEMO_SKY)
    const lead = synergyLead(transits)
    expect(lead.length).toBeGreaterThan(0)
    expect(lead).not.toContain('Tightest contacts')
  })
})

// ---------------------------------------------------------------------------
// Serializers
// ---------------------------------------------------------------------------

describe('fmtDegree', () => {
  it('formats integer degrees', () => {
    expect(fmtDegree(15)).toBe("15°00'")
  })

  it('formats fractional degrees', () => {
    expect(fmtDegree(11.15)).toBe("11°09'")
  })

  it('rounds 60 minutes up to next degree', () => {
    expect(fmtDegree(11.999)).toBe("12°00'")
  })

  it('handles 0°', () => {
    expect(fmtDegree(0)).toBe("0°00'")
  })
})

describe('buildOutput — Markdown', () => {
  const md = buildOutput(DEMO_CARD_DATA, 'md', ALL_OPTS)

  it('starts with the top-level v2 heading', () => {
    expect(md).toContain('# ASTROLOGICAL CONTEXT CARD (v2)')
  })

  it('includes the tightened prompt header', () => {
    expect(md).toContain('## HOW TO USE THIS FILE')
    expect(md).toContain("Synthesize, don't list:")
    expect(md).toContain('Stay strictly grounded:')
  })

  it('includes birth data', () => {
    expect(md).toContain('Self · Council Native')
    expect(md).toContain('Brooklyn, New York, USA')
  })

  it('includes big three with houses and rising degree', () => {
    expect(md).toContain('Sun in Gemini (10th)')
    expect(md).toContain('Moon in Scorpio (4th)')
    expect(md).toContain("Leo Rising (18°00')")
  })

  it('includes placements table', () => {
    expect(md).toContain('| Sun | Gemini |')
    expect(md).toContain('| Saturn | Capricorn |')
  })

  it('includes points table', () => {
    expect(md).toContain('## ANGLES & SENSITIVE POINTS')
    expect(md).toContain('Ascendant')
    expect(md).toContain('North Node')
  })

  it('includes house cusps', () => {
    expect(md).toContain('## HOUSE CUSPS')
  })

  it('includes aspects partitioned by planet-to-planet and angles/nodes', () => {
    expect(md).toContain('## NATAL ASPECTS')
    expect(md).toContain('### Planet-to-Planet')
    expect(md).toContain('### Angles & Nodes')
  })

  it('includes minor aspects when opted in', () => {
    expect(md).toContain('### Minor')
    expect(md).toContain('quincunx')
  })

  it('excludes minor aspects when opted out', () => {
    const noMinor = buildOutput(DEMO_CARD_DATA, 'md', { ...ALL_OPTS, minorAspects: false })
    expect(noMinor).not.toContain('### Minor')
    expect(noMinor).not.toContain('quincunx')
  })

  it('includes alchm layer with thermodynamics', () => {
    expect(md).toContain('## ALCHM LAYER')
    expect(md).toContain('Thermodynamic Metrics:')
    expect(md).toContain('Sacred 7')
    expect(md).toContain('Planetary 12')
  })

  it('includes timing and current sky when data present', () => {
    const dataWithTransits = {
      ...DEMO_CARD_DATA,
      transits: computeTransits(DEMO_CARD_DATA.points, DEMO_SKY, 16, DEMO_CARD_DATA.houses),
    }
    const out = buildOutput(dataWithTransits, 'md', ALL_OPTS)
    expect(out).toContain('## TIMING & CURRENT SKY')
    expect(out).toContain('### Transiting Positions (Natal House Overlay)')
  })

  it('ends with END CONTEXT CARD', () => {
    expect(md).toContain('<!-- END CONTEXT CARD -->')
  })
})

describe('buildOutput — omitted sections', () => {
  it('omits prompt header when opted out', () => {
    const out = buildOutput(DEMO_CARD_DATA, 'md', { ...ALL_OPTS, promptHeader: false })
    expect(out).not.toContain('HOW TO USE THIS FILE')
  })

  it('omits houses when opted out', () => {
    const out = buildOutput(DEMO_CARD_DATA, 'md', { ...ALL_OPTS, houses: false })
    expect(out).not.toContain('HOUSE CUSPS')
  })

  it('omits aspects when opted out', () => {
    const out = buildOutput(DEMO_CARD_DATA, 'md', { ...ALL_OPTS, aspects: false })
    expect(out).not.toContain('## NATAL ASPECTS')
  })

  it('omits alchm when opted out', () => {
    const out = buildOutput(DEMO_CARD_DATA, 'md', { ...ALL_OPTS, alchm: false })
    expect(out).not.toContain('ALCHM LAYER')
  })

  it('omits synopsis when opted out', () => {
    const out = buildOutput(DEMO_CARD_DATA, 'md', { ...ALL_OPTS, synopsis: false })
    expect(out).not.toContain('## SYNOPSIS')
  })

  it('omits transit section when no transit data', () => {
    const noTransits = { ...DEMO_CARD_DATA, transits: undefined }
    const out = buildOutput(noTransits, 'md', ALL_OPTS)
    expect(out).not.toContain('TIMING & CURRENT SKY')
  })
})

describe('buildOutput — TXT format', () => {
  const txt = buildOutput(DEMO_CARD_DATA, 'txt', ALL_OPTS)

  it('starts with a rule line and title', () => {
    expect(txt).toContain('ASTROLOGICAL CONTEXT CARD')
    expect(txt).toContain('====')
  })

  it('includes the subject block', () => {
    expect(txt).toContain('Handle : Self · Council Native')
  })

  it('ends with END CONTEXT CARD', () => {
    expect(txt).toContain('END CONTEXT CARD')
  })
})

describe('buildOutput — JSON format', () => {
  it('produces valid JSON', () => {
    const raw = buildOutput(DEMO_CARD_DATA, 'json', ALL_OPTS)
    const parsed = JSON.parse(raw)
    expect(parsed).toBeDefined()
  })

  it('includes _meta with v2 schema version', () => {
    const parsed = JSON.parse(buildOutput(DEMO_CARD_DATA, 'json', ALL_OPTS))
    expect(parsed._meta.schema).toBe('alchm.context-card/v2')
  })

  it('includes big_three in subject', () => {
    const parsed = JSON.parse(buildOutput(DEMO_CARD_DATA, 'json', ALL_OPTS))
    expect(parsed.subject.big_three).toEqual({ sun: 'Gemini', moon: 'Scorpio', rising: 'Leo' })
  })

  it('includes Sacred 7 in alchm when present', () => {
    const parsed = JSON.parse(buildOutput(DEMO_CARD_DATA, 'json', ALL_OPTS))
    expect(parsed.alchm.sacred7).toBeDefined()
    expect(parsed.alchm.sacred7.power).toBe(62)
  })

  it('omits Sacred 7 when empty', () => {
    const emptyStats: ContextCardData = {
      ...DEMO_CARD_DATA,
      alchm: { ...DEMO_CARD_DATA.alchm, sacred7: {} },
    }
    const parsed = JSON.parse(buildOutput(emptyStats, 'json', ALL_OPTS))
    expect(parsed.alchm.sacred7).toBeUndefined()
  })

  it('includes how_to_use before subject when promptHeader is on', () => {
    const raw = buildOutput(DEMO_CARD_DATA, 'json', ALL_OPTS)
    const howIdx = raw.indexOf('"how_to_use"')
    const subjIdx = raw.indexOf('"subject"')
    expect(howIdx).toBeLessThan(subjIdx)
  })

  it('omits how_to_use when promptHeader is off', () => {
    const parsed = JSON.parse(
      buildOutput(DEMO_CARD_DATA, 'json', { ...ALL_OPTS, promptHeader: false })
    )
    expect(parsed.how_to_use).toBeUndefined()
  })
})

describe('buildOutput — empty data guards', () => {
  const lean: ContextCardData = {
    ...DEMO_CARD_DATA,
    points: DEMO_CARD_DATA.points.filter(p => p.kind === 'planet'),
    houses: [],
    aspects: [],
    synopsis: [],
    alchm: { ...DEMO_CARD_DATA.alchm, sacred7: {}, planetary12: {} },
    transits: undefined,
  }

  it('MD skips ANGLES & SENSITIVE POINTS when no points exist', () => {
    const out = buildOutput(lean, 'md', ALL_OPTS)
    expect(out).not.toContain('## ANGLES & SENSITIVE POINTS')
  })

  it('MD skips HOUSE CUSPS when no houses exist', () => {
    const out = buildOutput(lean, 'md', ALL_OPTS)
    expect(out).not.toContain('## HOUSE CUSPS')
  })

  it('MD skips NATAL ASPECTS when list is empty', () => {
    const out = buildOutput(lean, 'md', ALL_OPTS)
    expect(out).not.toContain('## NATAL ASPECTS')
  })

  it('MD skips Sacred 7 / Planetary 12 when empty', () => {
    const out = buildOutput(lean, 'md', ALL_OPTS)
    expect(out).not.toContain('### Sacred 7')
    expect(out).not.toContain('### Planetary 12')
  })

  it('JSON omits points key when no points exist', () => {
    const parsed = JSON.parse(buildOutput(lean, 'json', ALL_OPTS))
    expect(parsed.points).toBeUndefined()
  })

  it('JSON omits aspects key when empty', () => {
    const parsed = JSON.parse(buildOutput(lean, 'json', ALL_OPTS))
    expect(parsed.aspects).toBeUndefined()
  })
})

// ---------------------------------------------------------------------------
// Weighted cost distribution (inline since the function is not exported)
// ---------------------------------------------------------------------------

describe('weightedAmounts (inline reimplementation)', () => {
  type TokenType = 'spirit' | 'essence' | 'matter' | 'substance'
  const TOKEN_TYPES: TokenType[] = ['spirit', 'essence', 'matter', 'substance']

  function weightedAmounts(
    balances: Partial<Record<TokenType, unknown>> | null,
    total = 12
  ): Record<TokenType, number> {
    const bals = TOKEN_TYPES.map(t => Math.max(0, Number(balances?.[t]) || 0))
    const sum = bals.reduce((a, b) => a + b, 0)
    if (sum <= 0) {
      const even = total / 4
      return { spirit: even, essence: even, matter: even, substance: even }
    }
    const raw = bals.map(b => (total * b) / sum)
    const result = raw.map(Math.floor)
    let remainder = total - result.reduce((a, b) => a + b, 0)
    const byFrac = raw
      .map((r, i) => ({ i, frac: r - Math.floor(r) }))
      .sort((a, b) => b.frac - a.frac)
    for (let k = 0; k < byFrac.length && remainder > 0; k++) {
      result[byFrac[k].i] += 1
      remainder -= 1
    }
    return { spirit: result[0], essence: result[1], matter: result[2], substance: result[3] }
  }

  it('sums to total for balanced wallet', () => {
    const w = weightedAmounts({ spirit: 10, essence: 10, matter: 10, substance: 10 })
    expect(w.spirit + w.essence + w.matter + w.substance).toBe(12)
  })

  it('sums to total for skewed wallet', () => {
    const w = weightedAmounts({ spirit: 100, essence: 3, matter: 0, substance: 7 })
    expect(w.spirit + w.essence + w.matter + w.substance).toBe(12)
  })

  it('takes more from abundant tokens', () => {
    const w = weightedAmounts({ spirit: 100, essence: 1, matter: 1, substance: 1 })
    expect(w.spirit).toBeGreaterThan(w.essence)
    expect(w.spirit).toBeGreaterThan(w.matter)
  })

  it('even split when balances are null', () => {
    const w = weightedAmounts(null)
    expect(w).toEqual({ spirit: 3, essence: 3, matter: 3, substance: 3 })
  })

  it('even split when all balances are zero', () => {
    const w = weightedAmounts({ spirit: 0, essence: 0, matter: 0, substance: 0 })
    expect(w).toEqual({ spirit: 3, essence: 3, matter: 3, substance: 3 })
  })

  it('handles non-integer balances', () => {
    const w = weightedAmounts({ spirit: 5.5, essence: 3.3, matter: 2.2, substance: 1.1 })
    expect(w.spirit + w.essence + w.matter + w.substance).toBe(12)
  })

  it('all amounts are non-negative integers', () => {
    const w = weightedAmounts({ spirit: 50, essence: 0, matter: 0, substance: 50 })
    for (const v of Object.values(w)) {
      expect(v).toBeGreaterThanOrEqual(0)
      expect(Number.isInteger(v)).toBe(true)
    }
  })
})

describe('buildMultiChartOutput', () => {
  const DEFAULT_OPTS: ExportOptions = {
    promptHeader: true,
    synopsis: true,
    houses: true,
    aspects: true,
    minorAspects: true,
    transits: true,
    alchm: true,
    annotated: true,
  }

  it('builds combined markdown report for multiple chart profiles', () => {
    const chart1 = DEMO_CARD_DATA
    const chart2 = {
      ...DEMO_CARD_DATA,
      birth: { ...DEMO_CARD_DATA.birth, handle: 'Partner Chart' },
    }
    const output = buildMultiChartOutput([chart1, chart2], 'md', DEFAULT_OPTS)
    expect(output).toContain('# MULTI-CHART ASTROLOGICAL CONTEXT ATTACHMENT')
    expect(output).toContain('## INCLUDED CHARTS (2)')
    expect(output).toContain('# CHART 1: SELF · COUNCIL NATIVE')
    expect(output).toContain('# CHART 2: PARTNER CHART')
    expect(output).toContain('# MULTI-CHART SYNASTRY & COMPARATIVE ANALYSIS')
    expect(output).toContain('## SYNASTRY INTER-ASPECTS: SELF · COUNCIL NATIVE ✕ PARTNER CHART')
    expect(output).toContain('## COMBINED GROUP ELEMENTAL & MODALITY COMPOSITION')
  })

  it('builds combined JSON report for multiple chart profiles', () => {
    const chart1 = DEMO_CARD_DATA
    const chart2 = {
      ...DEMO_CARD_DATA,
      birth: { ...DEMO_CARD_DATA.birth, handle: 'Partner Chart' },
    }
    const output = buildMultiChartOutput([chart1, chart2], 'json', DEFAULT_OPTS)
    const json = JSON.parse(output)
    expect(json._meta.chartCount).toBe(2)
    expect(json.charts).toHaveLength(2)
  })
})

// ---------------------------------------------------------------------------
// Context Card v2 — Bug Fixes & High-Signal Astrological Layers
// ---------------------------------------------------------------------------

describe('Context Card v2 — Bug Fixes & High-Signal Layers', () => {
  const equalCuspsFromVirgo059 = Array.from({ length: 12 }, (_, i) => (150.9833 + i * 30) % 360)

  const GREG_CHART: ContextCardData = {
    birth: {
      handle: 'GREG',
      date: 'June 23, 1991',
      time: '10:24',
      tz: 'EDT (UTC-4)',
      utc: '14:24 UTC',
      isoTimestamp: '1991-06-23T10:24:00-04:00',
      place: 'New York, NY',
      lat: '40.6782°N',
      lon: '73.9442°W',
      zodiac: 'Tropical',
      houseSystem: 'Equal House',
      ephemeris: 'VSOP87 / High-Precision Astronomical Ephemeris',
      bigThree: { sun: 'Cancer', moon: 'Scorpio', rising: 'Virgo' },
    },
    points: [
      {
        body: 'Sun',
        kind: 'planet',
        sign: 'Cancer',
        deg: 1.63,
        house: 11,
        retro: false,
        dignity: 'peregrine',
      },
      {
        body: 'Moon',
        kind: 'planet',
        sign: 'Scorpio',
        deg: 23.03,
        house: 3,
        retro: false,
        dignity: 'fall',
      },
      {
        body: 'Mercury',
        kind: 'planet',
        sign: 'Cancer',
        deg: 9.38,
        house: 11,
        retro: false,
        dignity: 'peregrine',
      },
      {
        body: 'Venus',
        kind: 'planet',
        sign: 'Leo',
        deg: 16.62,
        house: 12,
        retro: false,
        dignity: 'peregrine',
      },
      {
        body: 'Mars',
        kind: 'planet',
        sign: 'Leo',
        deg: 16.67,
        house: 12,
        retro: false,
        dignity: 'peregrine',
      },
      {
        body: 'Jupiter',
        kind: 'planet',
        sign: 'Leo',
        deg: 12.93,
        house: 12,
        retro: false,
        dignity: 'peregrine',
      },
      {
        body: 'Saturn',
        kind: 'planet',
        sign: 'Aquarius',
        deg: 5.68,
        house: 6,
        retro: true,
        dignity: 'domicile',
      },
      {
        body: 'Uranus',
        kind: 'planet',
        sign: 'Capricorn',
        deg: 12.27,
        house: 5,
        retro: true,
        dignity: 'peregrine',
      },
      {
        body: 'Neptune',
        kind: 'planet',
        sign: 'Capricorn',
        deg: 15.77,
        house: 5,
        retro: true,
        dignity: 'fall',
      },
      {
        body: 'Pluto',
        kind: 'planet',
        sign: 'Scorpio',
        deg: 17.88,
        house: 3,
        retro: true,
        dignity: 'domicile',
      },
      { body: 'Ascendant', kind: 'point', sign: 'Virgo', deg: 0.98, house: 1, retro: false },
      { body: 'Midheaven', kind: 'point', sign: 'Taurus', deg: 25.63, house: 9, retro: false },
      { body: 'North Node', kind: 'point', sign: 'Capricorn', deg: 19.93, house: 5, retro: true },
      { body: 'South Node', kind: 'point', sign: 'Cancer', deg: 19.93, house: 11, retro: true },
      { body: 'Lilith', kind: 'point', sign: 'Capricorn', deg: 6.45, house: 5, retro: false },
      {
        body: 'Part of Fortune',
        kind: 'point',
        sign: 'Capricorn',
        deg: 22.38,
        house: 5,
        retro: false,
      },
    ],
    houses: [
      { house: 1, sign: 'Virgo', deg: 0.98, ruler: 'Mercury' },
      { house: 2, sign: 'Libra', deg: 0.98, ruler: 'Venus' },
      { house: 3, sign: 'Scorpio', deg: 0.98, ruler: 'Pluto' },
      { house: 4, sign: 'Sagittarius', deg: 0.98, ruler: 'Jupiter' },
      { house: 5, sign: 'Capricorn', deg: 0.98, ruler: 'Saturn' },
      { house: 6, sign: 'Aquarius', deg: 0.98, ruler: 'Uranus' },
      { house: 7, sign: 'Pisces', deg: 0.98, ruler: 'Neptune' },
      { house: 8, sign: 'Aries', deg: 0.98, ruler: 'Mars' },
      { house: 9, sign: 'Taurus', deg: 0.98, ruler: 'Venus' },
      { house: 10, sign: 'Gemini', deg: 0.98, ruler: 'Mercury' },
      { house: 11, sign: 'Cancer', deg: 0.98, ruler: 'Moon' },
      { house: 12, sign: 'Leo', deg: 0.98, ruler: 'Sun' },
    ],
    aspects: [
      {
        a: 'Venus',
        b: 'Mars',
        type: 'conjunction',
        orb: 0.1,
        applying: true,
        klass: 'major',
        category: 'planet',
      },
      {
        a: 'Mars',
        b: 'Pluto',
        type: 'square',
        orb: 1.2,
        applying: true,
        klass: 'major',
        category: 'planet',
      },
      {
        a: 'Venus',
        b: 'Pluto',
        type: 'square',
        orb: 1.3,
        applying: true,
        klass: 'major',
        category: 'planet',
      },
      {
        a: 'Neptune',
        b: 'Pluto',
        type: 'sextile',
        orb: 2.1,
        applying: true,
        klass: 'major',
        category: 'planet',
      },
      {
        a: 'Mercury',
        b: 'Uranus',
        type: 'opposition',
        orb: 2.9,
        applying: false,
        klass: 'major',
        category: 'planet',
      },
      {
        a: 'Uranus',
        b: 'Neptune',
        type: 'conjunction',
        orb: 3.5,
        applying: false,
        klass: 'major',
        category: 'planet',
      },
      {
        a: 'Venus',
        b: 'Jupiter',
        type: 'conjunction',
        orb: 3.7,
        applying: true,
        klass: 'major',
        category: 'planet',
      },
      {
        a: 'Mars',
        b: 'Jupiter',
        type: 'conjunction',
        orb: 3.7,
        applying: true,
        klass: 'major',
        category: 'planet',
      },
      {
        a: 'Jupiter',
        b: 'Pluto',
        type: 'square',
        orb: 5.0,
        applying: true,
        klass: 'major',
        category: 'planet',
      },
      {
        a: 'Moon',
        b: 'Pluto',
        type: 'conjunction',
        orb: 5.1,
        applying: true,
        klass: 'major',
        category: 'planet',
      },
      {
        a: 'Moon',
        b: 'Venus',
        type: 'square',
        orb: 6.4,
        applying: true,
        klass: 'major',
        category: 'planet',
      },
      {
        a: 'Moon',
        b: 'Mars',
        type: 'square',
        orb: 6.4,
        applying: true,
        klass: 'major',
        category: 'planet',
      },
      {
        a: 'Mercury',
        b: 'Neptune',
        type: 'opposition',
        orb: 6.4,
        applying: false,
        klass: 'major',
        category: 'planet',
      },
      {
        a: 'Jupiter',
        b: 'Saturn',
        type: 'opposition',
        orb: 7.3,
        applying: true,
        klass: 'major',
        category: 'planet',
      },
      {
        a: 'Sun',
        b: 'Mercury',
        type: 'conjunction',
        orb: 7.7,
        applying: true,
        klass: 'major',
        category: 'planet',
      },
    ],
    synthesis: {
      dominantElement: 'Water',
      secondaryElement: 'Fire',
      dominantModality: 'Fixed',
      chartShape: 'Bowl / Locomotive',
      shapeNote: 'Planetary energy concentrated for targeted expression',
      hemisphere: 'Eastern / Upper',
      chartRuler: 'Mercury',
      elementTally: { Fire: 3, Earth: 2, Air: 1, Water: 4 },
      modalityTally: { Cardinal: 4, Fixed: 6, Mutable: 0 },
      signature: 'Water-Fixed Core',
    },
    alchm: {
      elemental: { Fire: 3, Earth: 2, Air: 1, Water: 4 },
      esms: { spirit: 3.3, essence: 7.7, matter: 5.4, substance: 2.2 },
      kalchm: 0.31,
      monica: 1.54,
      thermodynamics: { heat: 0.08, entropy: 0.14, reactivity: 2.75, energy: -0.31, aNumber: 18.6 },
      sacred7: {},
      planetary12: {},
      note: 'Test fixture',
    },
    synopsis: [],
  }

  it('assignHouse enforces Ascendant in House 1 even with floating-point jitter below cusp 1', () => {
    expect(assignHouse(150.9833 - 1e-13, equalCuspsFromVirgo059, 'Ascendant')).toBe(1)
    expect(assignHouse(150.9833 - 1e-10, equalCuspsFromVirgo059)).toBe(1)
    expect(
      assignHouse(
        359.9,
        [359.9, 29.9, 59.9, 89.9, 119.9, 149.9, 179.9, 209.9, 239.9, 269.9, 299.9, 329.9]
      )
    ).toBe(1)
    expect(assignHouse(10, [350, 20, 50, 80, 110, 140, 170, 200, 230, 260, 290, 320])).toBe(1)
  })

  it('formatIsoWithOffset always includes full 4-digit year and offset', () => {
    const dt = new Date(Date.UTC(2026, 11, 4, 2, 33, 0))
    expect(formatIsoWithOffset(dt, -300)).toBe('2026-12-03T21:33:00-05:00')
    expect(formatIsoWithOffset(new Date(Date.UTC(1991, 5, 23, 14, 24, 0)), -240)).toBe(
      '1991-06-23T10:24:00-04:00'
    )
  })

  it('computeSect distinguishes diurnal vs nocturnal charts', () => {
    const daySect = computeSect(91.63, 150.98, 11)
    expect(daySect.type).toBe('Diurnal')
    expect(daySect.beneficOfSect).toBe('Jupiter')
    expect(daySect.constructiveMalefic).toBe('Saturn')

    const nightSect = computeSect(200, 150.98, 2)
    expect(nightSect.type).toBe('Nocturnal')
    expect(nightSect.beneficOfSect).toBe('Venus')
    expect(nightSect.constructiveMalefic).toBe('Mars')
  })

  it('computes enriched house rulers, chart ruler detail, and dispositor chains', () => {
    const planets = GREG_CHART.points.filter(p => p.kind === 'planet')
    const enriched = enrichHousesWithRulers(GREG_CHART.houses, planets)
    expect(enriched[2].traditionalRuler).toBe('Mars')
    expect(enriched[2].rulerPlacement).toBe('Scorpio · 3rd (Rx) / Leo · 12th')
    expect(enriched[4].rulerPlacement).toBe('Aquarius · 6th (Rx)')

    const rulerDetail = computeChartRulerDetail(enriched, planets, 'Virgo')
    expect(rulerDetail).toBe('Mercury (rules 1st & 10th) → Cancer, 11th House')

    const disp = computeDispositorSummary(planets)
    expect(disp.highlight).toBe(
      'Saturn (Aquarius) and Pluto (Scorpio) are in domicile; Sun/Mercury (Cancer) → Moon (Scorpio) → Pluto (Scorpio)'
    )
  })

  it('computeAngleAndNodeAspects surfaces key angle and node signatures', () => {
    const planets = GREG_CHART.points.filter(p => p.kind === 'planet')
    const points = GREG_CHART.points.filter(p => p.kind === 'point')
    const hits = computeAngleAndNodeAspects(planets, points)
    const pairs = hits.map(h => `${h.a} ${h.type} ${h.b}`)
    expect(pairs).toContain('Sun sextile Ascendant')
    expect(pairs).toContain('Pluto sextile North Node')
    expect(pairs).toContain('Moon opposition Midheaven')
    expect(pairs).toContain('Moon sextile North Node')
    expect(pairs).toContain('Neptune conjunction North Node')
  })

  it('computeStelliums and computeAspectPatterns identify stelliums and Fixed Square engine', () => {
    const planets = GREG_CHART.points.filter(p => p.kind === 'planet')
    const points = GREG_CHART.points.filter(p => p.kind === 'point')
    const stelliums = computeStelliums(planets, points)
    expect(stelliums.some(s => s.label === '12th House Leo')).toBe(true)
    expect(stelliums.some(s => s.label === '5th House Capricorn')).toBe(true)

    const patterns = computeAspectPatterns(planets, GREG_CHART.aspects)
    expect(patterns[0]).toContain('Fixed Square')
    expect(patterns[0]).toContain('Moon–Pluto')
    expect(patterns[0]).toContain('Venus–Mars–Jupiter')
    expect(patterns[0]).toContain('Jupiter (12th) ☍ Saturn (Aquarius, 6th)')
  })

  it('computeAnnualProfection handles post-birthday and pre-birthday dates accurately', () => {
    const planets = GREG_CHART.points.filter(p => p.kind === 'planet')
    const dec = computeAnnualProfection(
      GREG_CHART.birth,
      '2026-12-03T21:33:00-05:00',
      GREG_CHART.houses,
      planets
    )
    expect(dec?.age).toBe(35)
    expect(dec?.house).toBe(12)
    expect(dec?.sign).toBe('Leo')
    expect(dec?.timeLord).toBe('Sun')
    expect(dec?.summary).toContain('Age 35 → **12th House (Leo)** · **Time Lord: Sun**')

    const junePre = computeAnnualProfection(
      GREG_CHART.birth,
      '2026-06-22T12:00:00-04:00',
      GREG_CHART.houses,
      planets
    )
    expect(junePre?.age).toBe(34)
    expect(junePre?.house).toBe(11)
    expect(junePre?.sign).toBe('Cancer')
    expect(junePre?.timeLord).toBe('Moon')
  })

  it('computeTransits returns transiting planet positions with natal houses', () => {
    const transits = computeTransits(GREG_CHART.points, DEMO_SKY, 16, GREG_CHART.houses)
    expect(transits.positions).toHaveLength(10)
    for (const pos of transits.positions || []) {
      expect(pos.natalHouse).toBeGreaterThanOrEqual(1)
      expect(pos.natalHouse).toBeLessThanOrEqual(12)
    }
  })

  it('strips boilerplate cookbook bullets even if annotated: true is passed', () => {
    const gregWithTransits: ContextCardData = {
      ...GREG_CHART,
      transits: computeTransits(
        GREG_CHART.points,
        {
          ...DEMO_SKY,
          meta: {
            ...DEMO_SKY.meta,
            when: 'December 3, 2026 at 9:33 PM',
            isoTimestamp: '2026-12-03T21:33:00-05:00',
            location: 'New York, NY',
          },
        },
        16,
        GREG_CHART.houses
      ),
    }
    const md = buildOutput(gregWithTransits, 'md', { ...ALL_OPTS, annotated: true })
    expect(md).not.toContain('expressed through')
    expect(md).not.toContain('the unconscious, retreat and the hidden')
    expect(md).toContain('Tropical · Equal House (1st cusp = Ascendant')
    expect(md).toContain('**Sect:** Diurnal')
    expect(md).toContain('**Chart Ruler:** Mercury (rules 1st & 10th) → Cancer, 11th House')
    expect(md).toContain(
      '**Annual Profection:** Age 35 → **12th House (Leo)** · **Time Lord: Sun**'
    )
    expect(md).toContain('2026-12-03T21:33:00-05:00')
  })

  it('derives ESMS via canonical esms-v2.0 when stored chart lacks precomputed ESMS scores', async () => {
    const chartDate = new Date(Date.UTC(1991, 5, 23, 16, 0, 0))
    const card = await buildContextCardDataFromChart({
      id: 'test-v2-chart',
      chartName: 'V2 Conformance Check',
      birthDate: chartDate.toISOString(),
      birthTime: '12:00',
      birthLocation: { name: 'New York, NY', lat: 40.7128, lon: -74.006 },
    } as any)

    const { planets, ascendant } = calculateAllPlanets({
      year: 1991,
      month: 6,
      day: 23,
      hour: 16,
      minute: 0,
      latitude: 40.7128,
      longitude: -74.006,
    })
    const v2Pos: V2PlanetPositions = {}
    for (const [name, p] of Object.entries(planets)) {
      v2Pos[name] = {
        sign: String(p.sign).toLowerCase(),
        degree: p.signDegree,
        exactLongitude: p.longitude,
        longitudeSpeed: p.speed,
      }
    }
    if (ascendant) {
      v2Pos.Ascendant = {
        sign: String(ascendant.sign).toLowerCase(),
        degree: ascendant.longitude % 30,
        exactLongitude: ascendant.longitude,
      }
    }
    const detail = calculateAlchemicalFromPlanetsDetailedV2(
      v2Pos,
      isNewYorkSkyDiurnalLite(chartDate)
    )
    const r2 = (n: number) => Math.round(n * 100) / 100

    expect(card.alchm.esms.spirit).toBeCloseTo(r2(detail.totals.Spirit), 2)
    expect(card.alchm.esms.essence).toBeCloseTo(r2(detail.totals.Essence), 2)
    expect(card.alchm.esms.matter).toBeCloseTo(r2(detail.totals.Matter), 2)
    expect(card.alchm.esms.substance).toBeCloseTo(r2(detail.totals.Substance), 2)
  })
})
