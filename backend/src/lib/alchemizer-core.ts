import { logger } from '../utils/logger.js'
import {
  aggregateZodiacElementalsV2,
  calculateAlchemicalFromPlanetsDetailedV2,
  isNewYorkSkyDiurnalLite,
  type V2PlanetPositions,
} from './physicsV2/index.js'

// Core constants and engine extracted into a shared module

export const signs: Record<number, string> = {
  0: 'Aries',
  1: 'Taurus',
  2: 'Gemini',
  3: 'Cancer',
  4: 'Leo',
  5: 'Virgo',
  6: 'Libra',
  7: 'Scorpio',
  8: 'Sagittarius',
  9: 'Capricorn',
  10: 'Aquarius',
  11: 'Pisces',
}

export type ElementName = 'Fire' | 'Water' | 'Air' | 'Earth'

export type ElementTotals = Record<ElementName, number>

export interface AlchmInfo {
  [key: string]: any
}

export const planetInfo: Record<string, any> = {
  Sun: {
    'Dignity Effect': { Leo: 1, Aries: 2, Aquarius: -1, Libra: -2 },
    Elements: ['Fire', 'Fire'],
    Alchemy: { Spirit: 1, Essence: 0, Matter: 0, Substance: 0 },
    'Diurnal Element': 'Fire',
    'Nocturnal Element': 'Fire',
  },
  Moon: {
    'Dignity Effect': { Cancer: 1, Taurus: 2, Capricorn: -1, Scorpio: -2 },
    Elements: ['Water', 'Water'],
    Alchemy: { Spirit: 0, Essence: 1, Matter: 1, Substance: 0 },
    'Diurnal Element': 'Water',
    'Nocturnal Element': 'Water',
  },
  Mercury: {
    'Dignity Effect': { Gemini: 1, Virgo: 3, Sagittarius: 1, Pisces: -3 },
    Elements: ['Air', 'Earth'],
    Alchemy: { Spirit: 1, Essence: 0, Matter: 0, Substance: 1 },
    'Diurnal Element': 'Air',
    'Nocturnal Element': 'Earth',
  },
  Venus: {
    'Dignity Effect': { Libra: 1, Taurus: 1, Pisces: 2, Aries: -1, Scorpio: -1, Virgo: -2 },
    Elements: ['Water', 'Earth'],
    Alchemy: { Spirit: 0, Essence: 1, Matter: 1, Substance: 0 },
    'Diurnal Element': 'Water',
    'Nocturnal Element': 'Earth',
  },
  Mars: {
    'Dignity Effect': { Aries: 1, Scorpio: 1, Capricorn: 2, Taurus: -1, Libra: -1, Cancer: -2 },
    Elements: ['Fire', 'Water'],
    Alchemy: { Spirit: 0, Essence: 1, Matter: 1, Substance: 0 },
    'Diurnal Element': 'Fire',
    'Nocturnal Element': 'Water',
  },
  Jupiter: {
    'Dignity Effect': {
      Pisces: 1,
      Sagittarius: 1,
      Cancer: 2,
      Gemini: -1,
      Virgo: -1,
      Capricorn: -2,
    },
    Elements: ['Air', 'Fire'],
    Alchemy: { Spirit: 1, Essence: 1, Matter: 0, Substance: 0 },
    'Diurnal Element': 'Air',
    'Nocturnal Element': 'Fire',
  },
  Saturn: {
    'Dignity Effect': { Aquarius: 1, Capricorn: 1, Libra: 2, Cancer: -1, Leo: -1, Aries: -2 },
    Elements: ['Air', 'Earth'],
    Alchemy: { Spirit: 1, Essence: 0, Matter: 1, Substance: 0 },
    'Diurnal Element': 'Air',
    'Nocturnal Element': 'Earth',
  },
  Uranus: {
    'Dignity Effect': { Aquarius: 1, Scorpio: 2, Taurus: -3 },
    Elements: ['Earth', 'Water'],
    Alchemy: { Spirit: 0, Essence: 0, Matter: 1, Substance: 0 },
    'Diurnal Element': 'Earth',
    'Nocturnal Element': 'Water',
  },
  Neptune: {
    'Dignity Effect': { Pisces: 1, Cancer: 2, Virgo: -1, Capricorn: -2 },
    Elements: ['Water', 'Water'],
    Alchemy: { Spirit: 0, Essence: 1, Matter: 0, Substance: 1 },
    'Diurnal Element': 'Water',
    'Nocturnal Element': 'Water',
  },
  Pluto: {
    'Dignity Effect': { Scorpio: 1, Leo: 2, Taurus: -1, Aquarius: -2 },
    Elements: ['Earth', 'Water'],
    Alchemy: { Spirit: 0, Essence: 1, Matter: 1, Substance: 0 },
    'Diurnal Element': 'Earth',
    'Nocturnal Element': 'Water',
  },
  Ascendant: { 'Diurnal Element': 'Earth', 'Nocturnal Element': 'Earth' },
}

export const signInfo: Record<string, any> = {
  Aries: {
    Element: 'Fire',
    Start: { Day: 21, Month: 3, Year: 2022 },
    End: { Day: 19, Month: 4, Year: 2022 },
    'Major Tarot Card': 'The Emperor',
    'Minor Tarot Cards': {
      '1st Decan': '2 of Wands',
      '2nd Decan': '3 of Wands',
      '3rd Decan': '4 of Wands',
    },
    'Decan Effects': { '1st Decan': ['Mars'], '2nd Decan': ['Sun'], '3rd Decan': ['Venus'] },
    'Degree Effects': {
      Mercury: [15, 21],
      Venus: [7, 14],
      Mars: [22, 26],
      Jupiter: [1, 6],
      Saturn: [27, 30],
    },
    Ruler: 'Mars',
    Modality: 'Cardinal',
  },
  Taurus: {
    Element: 'Earth',
    Start: { Day: 20, Month: 4, Year: 2022 },
    End: { Day: 20, Month: 5, Year: 2022 },
    'Major Tarot Card': 'The Heirophant',
    'Minor Tarot Cards': {
      '1st Decan': '5 of Pentacles',
      '2nd Decan': '6 of Pentacles',
      '3rd Decan': '7 of Pentacles',
    },
    'Decan Effects': { '1st Decan': ['Mercury'], '2nd Decan': ['Moon'], '3rd Decan': ['Saturn'] },
    'Degree Effects': {
      Mercury: [9, 15],
      Venus: [1, 8],
      Mars: [27, 30],
      Jupiter: [16, 22],
      Saturn: [23, 26],
    },
    Ruler: 'Venus',
    Modality: 'Fixed',
  },
  Gemini: {
    Element: 'Air',
    Start: { Day: 21, Month: 5, Year: 2022 },
    End: { Day: 20, Month: 6, Year: 2022 },
    'Major Tarot Card': 'The Lovers',
    'Minor Tarot Cards': {
      '1st Decan': '8 of Swords',
      '2nd Decan': '9 of Swords',
      '3rd Decan': '10 of Swords',
    },
    'Decan Effects': {
      '1st Decan': ['Jupiter'],
      '2nd Decan': ['Mars'],
      '3rd Decan': ['Uranus', 'Sun'],
    },
    'Degree Effects': {
      Mercury: [1, 7],
      Venus: [15, 20],
      Mars: [26, 30],
      Jupiter: [8, 14],
      Saturn: [22, 25],
    },
    Ruler: 'Mercury',
    Modality: 'Mutable',
  },
  Cancer: {
    Element: 'Water',
    Start: { Day: 21, Month: 6, Year: 2022 },
    End: { Day: 22, Month: 7, Year: 2022 },
    'Major Tarot Card': 'The Chariot',
    'Minor Tarot Cards': {
      '1st Decan': '2 of Cups',
      '2nd Decan': '3 of Cups',
      '3rd Decan': '4 of Cups',
    },
    'Decan Effects': {
      '1st Decan': ['Venus'],
      '2nd Decan': ['Mercury', 'Pluto'],
      '3rd Decan': ['Neptune', 'Moon'],
    },
    'Degree Effects': {
      Mercury: [14, 20],
      Venus: [21, 27],
      Mars: [1, 6],
      Jupiter: [7, 13],
      Saturn: [28, 30],
    },
    Ruler: 'Moon',
    Modality: 'Cardinal',
  },
  Leo: {
    Element: 'Fire',
    Start: { Day: 23, Month: 7, Year: 2022 },
    End: { Day: 22, Month: 8, Year: 2022 },
    'Major Tarot Card': 'Strength',
    'Minor Tarot Cards': {
      '1st Decan': '5 of Wands',
      '2nd Decan': '6 of Wands',
      '3rd Decan': '7 of Wands',
    },
    'Decan Effects': { '1st Decan': ['Saturn'], '2nd Decan': ['Jupiter'], '3rd Decan': ['Mars'] },
    'Degree Effects': {
      Mercury: [7, 13],
      Venus: [14, 19],
      Mars: [26, 30],
      Jupiter: [20, 25],
      Saturn: [1, 6],
    },
    Ruler: 'Sun',
    Modality: 'Fixed',
  },
  Virgo: {
    Element: 'Earth',
    Start: { Day: 23, Month: 7, Year: 2022 },
    End: { Day: 22, Month: 8, Year: 2022 },
    'Major Tarot Card': 'The Hermit',
    'Minor Tarot Cards': {
      '1st Decan': '8 of Pentacles',
      '2nd Decan': '9 of Pentacles',
      '3rd Decan': '10 of Pentacles',
    },
    'Decan Effects': {
      '1st Decan': ['Mars', 'Sun'],
      '2nd Decan': ['Venus'],
      '3rd Decan': ['Mercury'],
    },
    'Degree Effects': {
      Mercury: [1, 7],
      Venus: [8, 13],
      Mars: [25, 30],
      Jupiter: [14, 18],
      Saturn: [19, 24],
    },
    Ruler: 'Mercury',
    Modality: 'Mutable',
  },
  Libra: {
    Element: 'Air',
    Start: { Day: 23, Month: 9, Year: 2022 },
    End: { Day: 22, Month: 10, Year: 2022 },
    'Major Tarot Card': 'Justice',
    'Minor Tarot Cards': {
      '1st Decan': '2 of Swords',
      '2nd Decan': '3 of Swords',
      '3rd Decan': '4 of Swords',
    },
    'Decan Effects': {
      '1st Decan': ['Moon'],
      '2nd Decan': ['Saturn', 'Uranus'],
      '3rd Decan': ['Jupiter'],
    },
    'Degree Effects': {
      Mercury: [20, 24],
      Venus: [7, 11],
      Mars: [],
      Jupiter: [12, 19],
      Saturn: [1, 6],
    },
    Ruler: 'Venus',
    Modality: 'Cardinal',
  },
  Scorpio: {
    Element: 'Water',
    Start: { Day: 23, Month: 10, Year: 2022 },
    End: { Day: 21, Month: 11, Year: 2022 },
    'Major Tarot Card': 'Death',
    'Minor Tarot Cards': {
      '1st Decan': '5 of Cups',
      '2nd Decan': '6 of Cups',
      '3rd Decan': '7 of Cups',
    },
    'Decan Effects': {
      '1st Decan': ['Pluto'],
      '2nd Decan': ['Neptune', 'Sun'],
      '3rd Decan': ['Venus'],
    },
    'Degree Effects': {
      Mercury: [22, 27],
      Venus: [15, 21],
      Mars: [1, 6],
      Jupiter: [7, 14],
      Saturn: [28, 30],
    },
    Ruler: 'Mars',
    Modality: 'Fixed',
  },
  Sagittarius: {
    Element: 'Fire',
    Start: { Day: 22, Month: 11, Year: 2022 },
    End: { Day: 21, Month: 12, Year: 2022 },
    'Major Tarot Card': 'Temperance',
    'Minor Tarot Cards': {
      '1st Decan': '8 of Wands',
      '2nd Decan': '9 of Wands',
      '3rd Decan': '10 of Wands',
    },
    'Decan Effects': { '1st Decan': ['Mercury'], '2nd Decan': ['Moon'], '3rd Decan': ['Saturn'] },
    'Degree Effects': {
      Mercury: [15, 20],
      Venus: [9, 14],
      Mars: [],
      Jupiter: [1, 8],
      Saturn: [21, 25],
    },
    Ruler: 'Jupiter',
    Modality: 'Mutable',
  },
  Capricorn: {
    Element: 'Earth',
    Start: { Day: 22, Month: 12, Year: 2022 },
    End: { Day: 19, Month: 1, Year: 2022 },
    'Major Tarot Card': 'The Devil',
    'Minor Tarot Cards': {
      '1st Decan': '2 of Pentacles',
      '2nd Decan': '3 of Pentacles',
      '3rd Decan': '4 of Pentacles',
    },
    'Decan Effects': { '1st Decan': ['Jupiter'], '2nd Decan': [], '3rd Decan': ['Sun'] },
    'Degree Effects': {
      Mercury: [7, 12],
      Venus: [1, 6],
      Mars: [],
      Jupiter: [13, 19],
      Saturn: [26, 30],
    },
    Ruler: 'Saturn',
    Modality: 'Cardinal',
  },
  Aquarius: {
    Element: 'Air',
    Start: { Day: 20, Month: 1, Year: 2022 },
    End: { Day: 18, Month: 2, Year: 2022 },
    'Major Tarot Card': 'The Star',
    'Minor Tarot Cards': {
      '1st Decan': '5 of Swords',
      '2nd Decan': '6 of Swords',
      '3rd Decan': '7 of Swords',
    },
    'Decan Effects': { '1st Decan': ['Uranus'], '2nd Decan': ['Mercury'], '3rd Decan': ['Moon'] },
    'Degree Effects': {
      Mercury: [],
      Venus: [13, 20],
      Mars: [26, 30],
      Jupiter: [21, 25],
      Saturn: [1, 6],
    },
    Ruler: 'Saturn',
    Modality: 'Fixed',
  },
  Pisces: {
    Element: 'Water',
    Start: { Day: 19, Month: 2, Year: 2022 },
    End: { Day: 20, Month: 3, Year: 2022 },
    'Major Tarot Card': 'The Moon',
    'Minor Tarot Cards': {
      '1st Decan': '8 of Cups',
      '2nd Decan': '9 of Cups',
      '3rd Decan': '10 of Cups',
    },
    'Decan Effects': {
      '1st Decan': ['Saturn', 'Neptune', 'Venus'],
      '2nd Decan': ['Jupiter'],
      '3rd Decan': ['Pisces', 'Mars'],
    },
    'Degree Effects': {
      Mercury: [15, 20],
      Venus: [1, 8],
      Mars: [21, 26],
      Jupiter: [9, 14],
      Saturn: [27, 30],
    },
    Ruler: 'Jupiter',
    Modality: 'Mutable',
  },
}

export function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1)
}

export function createElementObject(): ElementTotals {
  return { Fire: 0, Water: 0, Air: 0, Earth: 0 }
}

export function combineElementObjects(a: ElementTotals, b: ElementTotals): ElementTotals {
  return {
    Fire: a.Fire + b.Fire,
    Water: a.Water + b.Water,
    Air: a.Air + b.Air,
    Earth: a.Earth + b.Earth,
  }
}

export function getElementRanking(
  elementTotals: ElementTotals,
  rank: number = 1
): Record<number, ElementName | ''> {
  const elementRankings: Array<{ name: ElementName; value: number }> = [
    { name: 'Fire', value: elementTotals.Fire },
    { name: 'Water', value: elementTotals.Water },
    { name: 'Air', value: elementTotals.Air },
    { name: 'Earth', value: elementTotals.Earth },
  ]
  elementRankings.sort((x, y) => y.value - x.value)
  const dict: Record<number, ElementName | ''> = { 1: '', 2: '', 3: '', 4: '' }
  elementRankings.forEach((entry, idx) => {
    dict[idx + 1] = entry.name
  })
  return dict
}

export function getAbsoluteElementValue(elementTotals: ElementTotals): number {
  return elementTotals.Fire + elementTotals.Water + elementTotals.Air + elementTotals.Earth
}

const ZODIAC_SIGN_NAMES = [
  'Aries',
  'Taurus',
  'Gemini',
  'Cancer',
  'Leo',
  'Virgo',
  'Libra',
  'Scorpio',
  'Sagittarius',
  'Capricorn',
  'Aquarius',
  'Pisces',
] as const

const ASPECT_GROUP_KEYS: Record<string, string> = {
  conjunction: 'All Conjunctions',
  trine: 'All Trines',
  square: 'All Squares',
  opposition: 'All Oppositions',
}

function resolveBirthSect(birth_info: any): boolean {
  if (typeof birth_info?.diurnal === 'boolean') return birth_info.diurnal
  if (typeof birth_info?.isDiurnal === 'boolean') return birth_info.isDiurnal

  if (typeof birth_info?.year === 'number' && typeof birth_info?.month === 'number') {
    const dt = new Date(
      Date.UTC(
        birth_info.year,
        birth_info.month - 1,
        birth_info.day ?? 1,
        birth_info.hour ?? 12,
        birth_info.minute ?? 0,
        0
      )
    )
    if (!Number.isNaN(dt.getTime())) return isNewYorkSkyDiurnalLite(dt)
  }

  if (typeof birth_info?.birthDate === 'string' && birth_info.birthDate.trim()) {
    const time =
      typeof birth_info?.birthTime === 'string' && birth_info.birthTime.trim()
        ? birth_info.birthTime.trim()
        : '12:00'
    const normalizedTime = time.length === 5 ? `${time}:00` : time
    const dt = new Date(`${birth_info.birthDate.trim()}T${normalizedTime}Z`)
    if (!Number.isNaN(dt.getTime())) return isNewYorkSkyDiurnalLite(dt)
  }

  return isNewYorkSkyDiurnalLite(new Date())
}

function resolveDecanLabel(degree: number): string {
  if (degree < 10) return '1st Decan'
  if (degree < 20) return '2nd Decan'
  return '3rd Decan'
}

function extractEntryDegree(entry: any, fallbackDecimal?: number): number {
  const formatted = entry?.ChartPosition?.Ecliptic?.ArcDegreesFormatted30
  if (typeof formatted === 'string') {
    const parsed = Number(formatted.split('°')[0])
    if (Number.isFinite(parsed)) return parsed
  }
  if (typeof entry?.degree === 'number' && Number.isFinite(entry.degree)) {
    return ((entry.degree % 30) + 30) % 30
  }
  if (typeof fallbackDecimal === 'number' && Number.isFinite(fallbackDecimal)) {
    return ((fallbackDecimal % 30) + 30) % 30
  }
  return 0
}

function signDegreeFromLongitude(longitude: number): { sign: string; degree: number } {
  const norm = ((longitude % 360) + 360) % 360
  const idx = Math.floor(norm / 30) % 12
  return { sign: ZODIAC_SIGN_NAMES[idx], degree: norm % 30 }
}

function denominatorOrOne(denom: number): number {
  return Math.abs(denom) >= 1e-12 ? denom : 1.0
}

/**
 * Full esms-v2.0 alchemize implementation built over physicsV2.
 */
export function alchemize(birth_info: any, horoscope_dict: any): AlchmInfo {
  const horoscope = horoscope_dict?.tropical ?? horoscope_dict
  const celestialBodies = horoscope?.CelestialBodies
  const isDiurnal = resolveBirthSect(birth_info)

  const alchmInfo: any = {
    physicsVersion: 'esms-v2.0',
    esmsResidual: { Spirit: 0, Essence: 0, Matter: 0, Substance: 0 },
    'Sun Sign': '',
    'Major Arcana': { Sun: '', Ascendant: '' },
    'Minor Arcana': { Decan: '', Cusp: 'None' },
    'Alchemy Effects': {
      'Total Spirit': 0,
      'Total Essence': 0,
      'Total Day Essence': 0,
      'Total Matter': 0,
      'Total Substance': 0,
      'Total Night Essence': 0,
      'A #': 0,
    },
    'Chart Ruler': '',
    'Total Dignity Effect': createElementObject(),
    'Total Decan Effect': createElementObject(),
    'Total Degree Effect': createElementObject(),
    'Total Aspect Effect': createElementObject(),
    'Total Elemental Effect': createElementObject(),
    'Total Effect Value': createElementObject(),
    'Dominant Element': '',
    'Total Chart Absolute Effect': 0,
    Heat: 0,
    Entropy: 0,
    Reactivity: 0,
    Energy: 0,
    '# Cardinal': 0,
    '# Fixed': 0,
    '# Mutable': 0,
    '% Cardinal': 0,
    '% Fixed': 0,
    '% Mutable': 0,
    'Dominant Modality': '',
    'All Conjunctions': [],
    'All Trines': [],
    'All Squares': [],
    'All Oppositions': [],
    Stelliums: [],
    Signs: {
      Aries: {},
      Taurus: {},
      Gemini: {},
      Cancer: {},
      Leo: {},
      Virgo: {},
      Libra: {},
      Scorpio: {},
      Sagittarius: {},
      Capricorn: {},
      Aquarius: {},
      Pisces: {},
    },
    Planets: {
      Sun: {},
      Moon: {},
      Mercury: {},
      Venus: {},
      Mars: {},
      Jupiter: {},
      Saturn: {},
      Uranus: {},
      Neptune: {},
      Pluto: {},
      Ascendant: {},
    },
  }

  const ascEntry = horoscope?.Ascendant
  const risingLon = ascEntry?.ChartPosition?.Ecliptic?.DecimalDegrees
  const risingSign =
    ascEntry?.Sign?.label ??
    (typeof risingLon === 'number' ? signDegreeFromLongitude(risingLon).sign : undefined)
  if (risingSign && signInfo[risingSign]) {
    alchmInfo['Major Arcana']['Ascendant'] = signInfo[risingSign]['Major Tarot Card']
  }

  const v2Positions: V2PlanetPositions = {}
  const bodyOrder = [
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

  let modalityCounted = 0
  for (let i = 0; i < bodyOrder.length; i++) {
    const planet = bodyOrder[i]
    const entry =
      planet === 'Ascendant'
        ? ascEntry
        : celestialBodies?.all?.[i] ?? celestialBodies?.[planet.toLowerCase()]
    if (!entry) continue

    const decimalLon =
      entry?.ChartPosition?.Ecliptic?.DecimalDegrees ??
      (typeof entry?.exactLongitude === 'number' ? entry.exactLongitude : undefined) ??
      (typeof entry?.longitude === 'number' ? entry.longitude : undefined)
    const fallbackSignDeg =
      typeof decimalLon === 'number' && Number.isFinite(decimalLon)
        ? signDegreeFromLongitude(decimalLon)
        : undefined
    const sign: string | undefined =
      entry?.Sign?.label ?? entry?.sign ?? fallbackSignDeg?.sign
    if (!sign || !signInfo[sign]) continue

    const degree = extractEntryDegree(entry, decimalLon)
    const speed =
      typeof entry?.longitudeSpeed === 'number'
        ? entry.longitudeSpeed
        : typeof entry?.speed === 'number'
          ? entry.speed
          : undefined
    const distance =
      typeof entry?.distance === 'number'
        ? entry.distance
        : typeof entry?.distanceAu === 'number'
          ? entry.distanceAu
          : undefined

    v2Positions[planet] = {
      sign: sign.toLowerCase(),
      degree,
      ...(typeof decimalLon === 'number' && Number.isFinite(decimalLon)
        ? { exactLongitude: decimalLon }
        : {}),
      ...(typeof speed === 'number' && Number.isFinite(speed) ? { longitudeSpeed: speed } : {}),
      ...(typeof distance === 'number' && Number.isFinite(distance) ? { distance } : {}),
    }

    const modality = signInfo[sign]['Modality']
    alchmInfo['Planets'][planet]['Sign'] = sign
    alchmInfo['Planets'][planet]['Sign Modality'] = modality
    alchmInfo['Planets'][planet]['Degree'] = degree
    alchmInfo['Planets'][planet]['Total Effect'] = createElementObject()
    alchmInfo[`# ${modality}`] += 1
    modalityCounted += 1

    if (planet === 'Sun') {
      alchmInfo['Sun Sign'] = sign
      alchmInfo['Major Arcana']['Sun'] = signInfo[sign]['Major Tarot Card']
      alchmInfo['Chart Ruler'] = signInfo[sign]['Ruler']
      const decanString = resolveDecanLabel(degree)
      alchmInfo['Minor Arcana']['Decan'] = signInfo[sign]['Minor Tarot Cards'][decanString]
      if (degree < 1 || degree > 29) {
        const signIndex = Object.values(signs).indexOf(sign)
        if (signIndex >= 0) {
          if (degree < 1) {
            const prevSign = signs[(signIndex + 11) % 12]
            alchmInfo['Minor Arcana']['Cusp'] = signInfo[prevSign]['Minor Tarot Cards']['3rd Decan']
          } else {
            const nextSign = signs[(signIndex + 1) % 12]
            alchmInfo['Minor Arcana']['Cusp'] = signInfo[nextSign]['Minor Tarot Cards']['1st Decan']
          }
        }
      }
    }

    if (planet !== 'Ascendant') {
      if (entry?.House?.label) {
        alchmInfo['Planets'][planet]['House'] = entry.House.label
      }
      alchmInfo['Planets'][planet]['Decan'] = resolveDecanLabel(degree)
    }
  }

  const detail = calculateAlchemicalFromPlanetsDetailedV2(v2Positions, isDiurnal)
  const elementals = aggregateZodiacElementalsV2(v2Positions, isDiurnal)

  alchmInfo.esmsResidual = { ...detail.residual }

  for (const [planet, contribution] of Object.entries(detail.perPlanet)) {
    if (!alchmInfo['Planets'][planet]) {
      alchmInfo['Planets'][planet] = {}
    }
    alchmInfo['Planets'][planet]['Total Effect Multiplier'] = contribution.dignityMultiplier
    alchmInfo['Planets'][planet]['Dignity Type'] = contribution.dignityType
    alchmInfo['Planets'][planet]['Dignity Folds'] = contribution.dignityFolds
    alchmInfo['Planets'][planet]['Alchemy Effects'] = {
      Spirit: contribution.esms.Spirit,
      Essence: contribution.esms.Essence,
      Matter: contribution.esms.Matter,
      Substance: contribution.esms.Substance,
      layer12: contribution.layer12Esms,
      aspectShare: contribution.aspectShareEsms,
    }
  }

  for (const aspect of detail.aspects) {
    const groupKey = ASPECT_GROUP_KEYS[String(aspect.type).toLowerCase()]
    if (groupKey && Array.isArray(alchmInfo[groupKey])) {
      alchmInfo[groupKey].push({
        Planets: [aspect.planet1, aspect.planet2],
        delta: aspect.delta,
        orb: aspect.orb,
        phase: aspect.kinematicState,
      })
    }
  }

  alchmInfo['Alchemy Effects']['Total Spirit'] = detail.totals.Spirit
  alchmInfo['Alchemy Effects']['Total Essence'] = detail.totals.Essence
  alchmInfo['Alchemy Effects']['Total Matter'] = detail.totals.Matter
  alchmInfo['Alchemy Effects']['Total Substance'] = detail.totals.Substance
  alchmInfo['Alchemy Effects']['Total Day Essence'] = isDiurnal ? detail.totals.Essence : 0
  alchmInfo['Alchemy Effects']['Total Night Essence'] = isDiurnal ? 0 : detail.totals.Essence
  alchmInfo['Alchemy Effects']['A #'] =
    detail.totals.Spirit + detail.totals.Essence + detail.totals.Matter + detail.totals.Substance

  alchmInfo['Total Effect Value'] = {
    Fire: elementals.Fire,
    Water: elementals.Water,
    Air: elementals.Air,
    Earth: elementals.Earth,
  }
  alchmInfo['Total Elemental Effect'] = { ...alchmInfo['Total Effect Value'] }
  alchmInfo['Dominant Element'] = getElementRanking(alchmInfo['Total Effect Value'])[1]
  alchmInfo['Total Chart Absolute Effect'] = getAbsoluteElementValue(alchmInfo['Total Effect Value'])

  const divisor = modalityCounted > 0 ? modalityCounted : 11
  alchmInfo['% Cardinal'] = alchmInfo['# Cardinal'] / divisor
  alchmInfo['% Fixed'] = alchmInfo['# Fixed'] / divisor
  alchmInfo['% Mutable'] = alchmInfo['# Mutable'] / divisor
  if (
    alchmInfo['% Cardinal'] >= alchmInfo['% Fixed'] &&
    alchmInfo['% Cardinal'] >= alchmInfo['% Mutable']
  ) {
    alchmInfo['Dominant Modality'] = 'Cardinal'
  } else if (
    alchmInfo['% Fixed'] >= alchmInfo['% Cardinal'] &&
    alchmInfo['% Fixed'] >= alchmInfo['% Mutable']
  ) {
    alchmInfo['Dominant Modality'] = 'Fixed'
  } else {
    alchmInfo['Dominant Modality'] = 'Mutable'
  }

  const { Fire: fire, Water: water, Air: air, Earth: earth } = alchmInfo['Total Effect Value']
  const { Spirit: spirit, Essence: essence, Matter: matter, Substance: substance } = detail.totals

  alchmInfo['Heat'] =
    (spirit ** 2 + fire ** 2) /
    denominatorOrOne((substance + essence + matter + water + air + earth) ** 2)
  alchmInfo['Entropy'] =
    (spirit ** 2 + substance ** 2 + fire ** 2 + air ** 2) /
    denominatorOrOne((essence + matter + earth + water) ** 2)
  alchmInfo['Reactivity'] =
    (spirit ** 2 + substance ** 2 + essence ** 2 + fire ** 2 + air ** 2 + water ** 2) /
    denominatorOrOne((matter + earth) ** 2)
  alchmInfo['Energy'] = alchmInfo['Heat'] - alchmInfo['Reactivity'] * alchmInfo['Entropy']

  return alchmInfo
}

export default {
  alchemize,
  signs,
  signInfo,
  planetInfo,
  createElementObject,
  combineElementObjects,
  getElementRanking,
  getAbsoluteElementValue,
  capitalize,
}
