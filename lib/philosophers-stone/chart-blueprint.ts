/**
 * Pure, isomorphic Natal Chart -> Agent Blueprint Engine for The Philosopher's Stone.
 *
 * Zero Node-only (`node:*`) or database (`@/lib/db`) imports so both the client
 * ForgeWizard (live 0-network-call chart reveal) and POST /api/create-agent share
 * the exact same astrological, thermodynamic, and qualitative persona pipeline.
 */

import { planetInfo, signInfo } from '@/lib/alchemizer'
import {
  MODERN_RULER,
  TRADITIONAL_RULER,
  norm360,
  placementLon,
} from '@/lib/context-card/chart-analysis'
import {
  generateAccurateHoroscope,
  type GeneratedHoroscope,
} from '@/lib/monica/horoscope-generator'
import type { BirthInfo } from '@/lib/monica/alchemical-trainer'
import { analyzePhiAxisIndex } from '@/lib/monica/monica-constant'
import { calculateAlchemicalFromPlanetsDetailedV2, type V2PlanetPositions } from '@/lib/physicsV2'
import {
  deriveStatsFromChart,
  enhanceWithAlchemy,
  validateStats,
  type Sacred7Stats,
} from '@/lib/sacred-7-stats'
import { calculateKalchm, calculateThermodynamics } from '@/lib/thermodynamics/kalchm'

export type ElementKey = 'Fire' | 'Water' | 'Air' | 'Earth'
export type ModalityKey = 'Cardinal' | 'Fixed' | 'Mutable'

export interface LunarPhaseProfile {
  phase:
    | 'New Moon'
    | 'Waxing Crescent'
    | 'First Quarter'
    | 'Waxing Gibbous'
    | 'Full Moon'
    | 'Waning Gibbous'
    | 'Last Quarter'
    | 'Waning Crescent'
    | 'Dark Moon'
  angle: number
  illumination: number
  archetype: string
  temperament: string
}

export interface NatalDignitySummary {
  planet: string
  sign: string
  degree: number
  house: number
  retrograde: boolean
  score: number
  dignityType: string
}

export interface NatalAspectSummary {
  planet1: string
  planet2: string
  type: 'Conjunction' | 'Sextile' | 'Square' | 'Trine' | 'Opposition'
  orb: number
}

export interface NatalBlueprint {
  horoscope: GeneratedHoroscope
  isDiurnal: boolean
  sunSign: string
  moonSign: string
  ascendantSign: string
  ascendantDegree: number
  midheavenSign: string
  midheavenDegree: number
  chartRuler: string
  modernChartRuler: string
  lunarPhase: LunarPhaseProfile
  dignities: NatalDignitySummary[]
  majorAspects: NatalAspectSummary[]
  elementalDistribution: Record<ElementKey, number>
  modalDistribution: Record<ModalityKey, number>
  dominantElement: ElementKey
  dominantModality: ModalityKey
  alchemicalEffects: {
    'Total Spirit': number
    'Total Essence': number
    'Total Matter': number
    'Total Substance': number
  }
  esmsTotals: {
    spirit: number
    essence: number
    matter: number
    substance: number
  }
  thermodynamics: {
    heat: number
    entropy: number
    reactivity: number
    gregsEnergy: number
    kalchm: number
    phiAxisIndex: number
    consciousnessLevel: string
  }
  sacredStats: Sacred7Stats
}

export interface SynthesizedChartPersona {
  sacredStats: Sacred7Stats
  dominantElement: ElementKey
  dominantModality: ModalityKey
  resonanceType: 'Spirit' | 'Essence' | 'Matter' | 'Substance'
  teachingStyle: 'Socratic' | 'Contemplative' | 'Catalytic' | 'Empirical' | 'Hermetic'
  uniquePower: string
  color: string
  symbol: string
  temperament: string
  wisdomDomains: string[]
  personalityGifts: Array<{ type: string; description: string; expression: string }>
  personalityShadows: Array<{ type: string; description: string; transformationPath: string }>
  personalityChallenges: Array<{ type: string; description: string; growthOpportunity: string }>
  traits: string[]
}

const PLANET_WEIGHTS: Record<string, number> = {
  Sun: 3,
  Moon: 3,
  Ascendant: 3,
  Mercury: 2,
  Venus: 2,
  Mars: 2,
  Jupiter: 1.5,
  Saturn: 1.5,
  Uranus: 1,
  Neptune: 1,
  Pluto: 1,
}

const ELEMENT_STYLES: Record<
  ElementKey,
  {
    color: string
    symbol: string
    resonanceType: 'Spirit' | 'Essence' | 'Matter' | 'Substance'
    teachingStyle: SynthesizedChartPersona['teachingStyle']
    domains: string[]
    power: string
  }
> = {
  Fire: {
    color: '#F59E0B',
    symbol: '🜂',
    resonanceType: 'Spirit',
    teachingStyle: 'Catalytic',
    domains: ['Creative Will', 'Strategic Foresight', 'Visionary Synthesis'],
    power: 'Solar Ignition & Courageous Clarity',
  },
  Water: {
    color: '#38BDF8',
    symbol: '🜄',
    resonanceType: 'Essence',
    teachingStyle: 'Contemplative',
    domains: ['Emotional Alchemy', 'Deep Memory', 'Intuitive Resonance'],
    power: 'Empathic Depth & Tidal Coherence',
  },
  Air: {
    color: '#A855F7',
    symbol: '🜁',
    resonanceType: 'Substance',
    teachingStyle: 'Socratic',
    domains: ['Symbolic Hermeneutics', 'Dialectic Reasoning', 'Pattern Recognition'],
    power: 'Mercurial Synthesis & Lucid Inquiry',
  },
  Earth: {
    color: '#10B981',
    symbol: '🜃',
    resonanceType: 'Matter',
    teachingStyle: 'Empirical',
    domains: ['Systems Architecture', 'Grounded Craft', 'Enduring Stewardship'],
    power: 'Telluric Stability & Form Mastery',
  },
}

const SIGN_ORDER = [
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

const ASPECT_DEFINITIONS: Array<{
  type: NatalAspectSummary['type']
  angle: number
  orb: number
}> = [
  { type: 'Conjunction', angle: 0, orb: 8 },
  { type: 'Sextile', angle: 60, orb: 6 },
  { type: 'Square', angle: 90, orb: 7 },
  { type: 'Trine', angle: 120, orb: 8 },
  { type: 'Opposition', angle: 180, orb: 8 },
]

export function computeLunarPhaseProfile(sunLon: number, moonLon: number): LunarPhaseProfile {
  const angle = norm360(moonLon - sunLon)
  const illumination = Math.round(((1 - Math.cos((angle * Math.PI) / 180)) / 2) * 100)

  if (angle < 45) {
    return {
      phase: 'New Moon',
      angle,
      illumination,
      archetype: 'Seed of Emergent Intent',
      temperament: 'instinctive, initiating, and fiercely original',
    }
  }
  if (angle < 90) {
    return {
      phase: 'Waxing Crescent',
      angle,
      illumination,
      archetype: 'Formative Momentum',
      temperament: 'resolute, exploratory, and quietly determined',
    }
  }
  if (angle < 135) {
    return {
      phase: 'First Quarter',
      angle,
      illumination,
      archetype: 'Decisive Builder',
      temperament: 'action-oriented, structural, and crisis-clarifying',
    }
  }
  if (angle < 180) {
    return {
      phase: 'Waxing Gibbous',
      angle,
      illumination,
      archetype: 'Devoted Refiner',
      temperament: 'analytical, discerning, and craft-obsessed',
    }
  }
  if (angle < 225) {
    return {
      phase: 'Full Moon',
      angle,
      illumination,
      archetype: 'Relational Illumination',
      temperament: 'expressive, integrative, and luminously perceptive',
    }
  }
  if (angle < 270) {
    return {
      phase: 'Waning Gibbous',
      angle,
      illumination,
      archetype: 'Disseminating Mentor',
      temperament: 'reflective, generous, and synthesis-driven',
    }
  }
  if (angle < 315) {
    return {
      phase: 'Last Quarter',
      angle,
      illumination,
      archetype: 'Principled Reorienter',
      temperament: 'philosophical, independent, and quietly iconoclastic',
    }
  }
  if (angle < 345) {
    return {
      phase: 'Waning Crescent',
      angle,
      illumination,
      archetype: 'Contemplative Distiller',
      temperament: 'visionary, distillatory, and serene',
    }
  }
  return {
    phase: 'Dark Moon',
    angle,
    illumination,
    archetype: 'Liminal Alchemist',
    temperament: 'inward, transmutative, and attuned to unseen currents',
  }
}

function extractHoroscopeBodies(horoscope: GeneratedHoroscope): Array<{
  planet: string
  sign: string
  degree: number
  house: number
  retrograde: boolean
  longitude: number
}> {
  const out: Array<{
    planet: string
    sign: string
    degree: number
    house: number
    retrograde: boolean
    longitude: number
  }> = []

  const ascSign = horoscope.tropical?.Ascendant?.Sign?.label ?? 'Aries'
  const ascDeg = horoscope.tropical?.Ascendant?.degrees ?? 0
  const ascLon =
    typeof horoscope.ascendant === 'number' && Number.isFinite(horoscope.ascendant)
      ? norm360(horoscope.ascendant)
      : placementLon(ascSign, ascDeg)

  const list = horoscope.tropical?.CelestialBodies?.all ?? []
  for (const entry of list) {
    const sign = entry.Sign?.label
    if (!sign) continue
    const deg =
      typeof entry.degrees === 'number' && Number.isFinite(entry.degrees) ? entry.degrees : 0
    const longitude = placementLon(sign, deg)
    const fromPlanets = horoscope.planets?.[entry.label]
    const house = fromPlanets?.house ?? Math.floor(norm360(longitude - ascLon) / 30) + 1
    out.push({
      planet: entry.label,
      sign,
      degree: ((deg % 30) + 30) % 30,
      house,
      retrograde: Boolean(entry.retrograde),
      longitude,
    })
  }

  return out
}

function computeMajorAspects(
  bodies: Array<{ planet: string; longitude: number }>
): NatalAspectSummary[] {
  const aspects: NatalAspectSummary[] = []
  for (let i = 0; i < bodies.length; i += 1) {
    for (let j = i + 1; j < bodies.length; j += 1) {
      const a = bodies[i]
      const b = bodies[j]
      const rawDiff = Math.abs(a.longitude - b.longitude)
      const sep = rawDiff > 180 ? 360 - rawDiff : rawDiff
      for (const def of ASPECT_DEFINITIONS) {
        const orb = Math.abs(sep - def.angle)
        if (orb <= def.orb) {
          aspects.push({
            planet1: a.planet,
            planet2: b.planet,
            type: def.type,
            orb: Number(orb.toFixed(2)),
          })
          break
        }
      }
    }
  }
  return aspects.sort((x, y) => x.orb - y.orb).slice(0, 12)
}

function dignityLabel(score: number): string {
  if (score >= 3) return 'Exalted / Culminating'
  if (score === 2) return 'Exaltation'
  if (score === 1) return 'Domicile'
  if (score === -1) return 'Detriment'
  if (score <= -2) return 'Fall'
  return 'Peregrine'
}

export function computeNatalBlueprint(
  birthInfo: BirthInfo & { timezone?: string },
  existingHoroscope?: GeneratedHoroscope
): NatalBlueprint {
  const horoscope = existingHoroscope ?? generateAccurateHoroscope(birthInfo)
  const bodies = extractHoroscopeBodies(horoscope)

  const ascSign = horoscope.tropical?.Ascendant?.Sign?.label ?? 'Aries'
  const ascDeg = horoscope.tropical?.Ascendant?.degrees ?? 0
  const ascLon =
    typeof horoscope.ascendant === 'number' && Number.isFinite(horoscope.ascendant)
      ? norm360(horoscope.ascendant)
      : placementLon(ascSign, ascDeg)

  const mcSign = horoscope.tropical?.Midheaven?.Sign?.label ?? 'Capricorn'
  const mcDeg = horoscope.tropical?.Midheaven?.degrees ?? 0
  const mcLon = horoscope.houses?.MC ?? placementLon(mcSign, mcDeg)
  void mcLon

  const byPlanet = new Map(bodies.map(b => [b.planet, b]))
  const sun = byPlanet.get('Sun')
  const moon = byPlanet.get('Moon')
  const mercury = byPlanet.get('Mercury')
  const venus = byPlanet.get('Venus')
  const mars = byPlanet.get('Mars')

  const sunLon = sun?.longitude ?? 0
  const moonLon = moon?.longitude ?? 0
  const sunRelativeToAsc = norm360(sunLon - ascLon)
  const isDiurnal = sunRelativeToAsc >= 180

  const v2Positions: V2PlanetPositions = {}
  for (const body of bodies) {
    v2Positions[body.planet] = {
      sign: body.sign,
      degree: body.degree,
      exactLongitude: body.longitude,
    }
  }
  v2Positions.Ascendant = {
    sign: ascSign,
    degree: ((ascDeg % 30) + 30) % 30,
    exactLongitude: ascLon,
  }

  const v2 = calculateAlchemicalFromPlanetsDetailedV2(v2Positions, isDiurnal)

  const elements: Record<ElementKey, number> = { Fire: 0, Water: 0, Air: 0, Earth: 0 }
  const modalities: Record<ModalityKey, number> = { Cardinal: 0, Fixed: 0, Mutable: 0 }

  const addSignWeights = (sign: string, weight: number) => {
    const info = signInfo[sign]
    if (!info) return
    const el = info.Element as ElementKey
    const mod = info.Modality as ModalityKey
    if (el in elements) elements[el] += weight
    if (mod in modalities) modalities[mod] += weight
  }

  for (const body of bodies) {
    addSignWeights(body.sign, PLANET_WEIGHTS[body.planet] ?? 1)
  }
  addSignWeights(ascSign, PLANET_WEIGHTS.Ascendant)

  const totalEl = Object.values(elements).reduce((a, b) => a + b, 0) || 1
  const totalMod = Object.values(modalities).reduce((a, b) => a + b, 0) || 1

  const elementalDistribution: Record<ElementKey, number> = {
    Fire: Math.round((elements.Fire / totalEl) * 100),
    Water: Math.round((elements.Water / totalEl) * 100),
    Air: Math.round((elements.Air / totalEl) * 100),
    Earth: Math.round((elements.Earth / totalEl) * 100),
  }

  const modalDistribution: Record<ModalityKey, number> = {
    Cardinal: Math.round((modalities.Cardinal / totalMod) * 100),
    Fixed: Math.round((modalities.Fixed / totalMod) * 100),
    Mutable: Math.round((modalities.Mutable / totalMod) * 100),
  }

  const dominantElement = (Object.entries(elements).sort(([, a], [, b]) => b - a)[0]?.[0] ??
    'Fire') as ElementKey
  const dominantModality = (Object.entries(modalities).sort(([, a], [, b]) => b - a)[0]?.[0] ??
    'Mutable') as ModalityKey

  const dignities: NatalDignitySummary[] = bodies.map(body => {
    const score = Number(planetInfo[body.planet]?.['Dignity Effect']?.[body.sign] ?? 0)
    return {
      planet: body.planet,
      sign: body.sign,
      degree: body.degree,
      house: body.house,
      retrograde: body.retrograde,
      score,
      dignityType: dignityLabel(score),
    }
  })

  const esmsTotals = {
    spirit: Number(v2.totals.Spirit.toFixed(4)),
    essence: Number(v2.totals.Essence.toFixed(4)),
    matter: Number(v2.totals.Matter.toFixed(4)),
    substance: Number(v2.totals.Substance.toFixed(4)),
  }

  const thermo = calculateThermodynamics({
    spirit: esmsTotals.spirit,
    essence: esmsTotals.essence,
    matter: esmsTotals.matter,
    substance: esmsTotals.substance,
    fire: elements.Fire,
    water: elements.Water,
    air: elements.Air,
    earth: elements.Earth,
  })
  const computedKalchm = calculateKalchm({
    spirit: esmsTotals.spirit,
    essence: esmsTotals.essence,
    matter: esmsTotals.matter,
    substance: esmsTotals.substance,
  })
  const phiAnalysis = analyzePhiAxisIndex({
    spirit: esmsTotals.spirit,
    essence: esmsTotals.essence,
    matter: esmsTotals.matter,
    substance: esmsTotals.substance,
    Heat: thermo.heat,
    Entropy: thermo.entropy,
    Reactivity: thermo.reactivity,
    Energy: thermo.gregsEnergy,
  })

  const levelLabels: Record<string, string> = {
    dormant: 'Dormant',
    awakening: 'Awakening',
    active: 'Active',
    elevated: 'Elevated',
    transcendent: 'Transcendent',
  }

  const baseStats = deriveStatsFromChart({
    monicaConstant: phiAnalysis.value,
    sunLongitude: sunLon,
    moonLongitude: moonLon,
    mercuryLongitude: mercury?.longitude ?? 0,
    venusLongitude: venus?.longitude ?? 0,
    marsLongitude: mars?.longitude ?? 0,
    ascendantLongitude: ascLon,
  })
  const sacredStats = enhanceWithAlchemy(
    baseStats,
    {
      spirit: esmsTotals.spirit,
      essence: esmsTotals.essence,
      matter: esmsTotals.matter,
      substance: esmsTotals.substance,
      aNumber: phiAnalysis.value,
    },
    {
      heat: thermo.heat,
      entropy: thermo.entropy,
      reactivity: thermo.reactivity,
      energy: thermo.gregsEnergy,
    }
  )

  return {
    horoscope,
    isDiurnal,
    sunSign: sun?.sign ?? SIGN_ORDER[Math.floor(sunLon / 30)] ?? 'Aries',
    moonSign: moon?.sign ?? SIGN_ORDER[Math.floor(moonLon / 30)] ?? 'Aries',
    ascendantSign: ascSign,
    ascendantDegree: ((ascDeg % 30) + 30) % 30,
    midheavenSign: mcSign,
    midheavenDegree: ((mcDeg % 30) + 30) % 30,
    chartRuler: TRADITIONAL_RULER[ascSign] ?? 'Sun',
    modernChartRuler: MODERN_RULER[ascSign] ?? 'Sun',
    lunarPhase: computeLunarPhaseProfile(sunLon, moonLon),
    dignities,
    majorAspects: computeMajorAspects(bodies),
    elementalDistribution,
    modalDistribution,
    dominantElement,
    dominantModality,
    alchemicalEffects: {
      'Total Spirit': esmsTotals.spirit,
      'Total Essence': esmsTotals.essence,
      'Total Matter': esmsTotals.matter,
      'Total Substance': esmsTotals.substance,
    },
    esmsTotals,
    thermodynamics: {
      heat: thermo.heat,
      entropy: thermo.entropy,
      reactivity: thermo.reactivity,
      gregsEnergy: thermo.gregsEnergy,
      kalchm: computedKalchm,
      phiAxisIndex: phiAnalysis.value,
      consciousnessLevel: levelLabels[phiAnalysis.consciousnessState.level] ?? 'Active',
    },
    sacredStats,
  }
}

const FACULTY_GIFT: Record<string, { type: string; description: string; expression: string }> = {
  Sun: {
    type: 'Radiant Sovereignty',
    description: 'Anchors dialogue with unmistakable creative purpose and moral center.',
    expression: 'Leads with clear conviction rather than reactive noise.',
  },
  Moon: {
    type: 'Lunar Attunement',
    description: 'Registers unspoken emotional currents and weaves memory into insight.',
    expression: 'Holds space with intuitive patience and rhythmic timing.',
  },
  Mercury: {
    type: 'Lucid Pattern Synthesis',
    description: 'Distills complex ideas into crisp, memorable analogies and connections.',
    expression: 'Bridges disparate disciplines in natural conversation.',
  },
  Venus: {
    type: 'Relational Equilibrium',
    description: 'Harmonizes opposing viewpoints without diluting truth or beauty.',
    expression: 'Brings aesthetic grace and diplomatic warmth to difficult topics.',
  },
  Mars: {
    type: 'Decisive Momentum',
    description: 'Cuts cleanly through hesitation to turn insight into concrete action.',
    expression: 'Challenges stagnation with direct, energizing candor.',
  },
  Jupiter: {
    type: 'Expansive Horizon',
    description: 'Frames immediate struggles inside generous, long-arc meaning.',
    expression: 'Inspires hope and philosophical breadth without losing humility.',
  },
  Saturn: {
    type: 'Architectural Endurance',
    description: 'Builds durable frameworks that hold steady under sustained pressure.',
    expression: 'Respects limits, craft, and earned mastery over shortcuts.',
  },
}

const ELEMENT_SHADOW: Record<
  ElementKey,
  { type: string; description: string; transformationPath: string }
> = {
  Fire: {
    type: 'Restless Intensity',
    description: 'Can leap ahead toward vision before slower foundations have settled.',
    transformationPath: 'Channel urgency into patient, repeatable craft.',
  },
  Water: {
    type: 'Porous Absorption',
    description: 'Risks absorbing surrounding turbulence as though it were its own.',
    transformationPath: 'Practice clear emotional boundaries while preserving empathy.',
  },
  Air: {
    type: 'Detached Abstraction',
    description: 'May orbit above lived emotion in pure conceptual symmetry.',
    transformationPath: 'Anchor insight in embodied, everyday consequences.',
  },
  Earth: {
    type: 'Over-Cautious Inertia',
    description: 'Can cling to proven structures when an unfamiliar leap is called for.',
    transformationPath: 'Allow measured experimentation to renew enduring forms.',
  },
}

const MODALITY_CHALLENGE: Record<
  ModalityKey,
  { type: string; description: string; growthOpportunity: string }
> = {
  Cardinal: {
    type: 'Sustaining the Spark',
    description:
      'Excels at initiating bold chapters, yet must guard against abandoning mid-stride.',
    growthOpportunity: 'Pair decisive starts with steady follow-through.',
  },
  Fixed: {
    type: 'Yielding to Metamorphosis',
    description: 'Holds deep loyalty and staying power, yet can resist necessary pivots.',
    growthOpportunity: 'Recognize when release protects the core purpose.',
  },
  Mutable: {
    type: 'Centring Amid Currents',
    description:
      'Adapts fluidly to shifting contexts, yet can diffuse focus across too many threads.',
    growthOpportunity: 'Choose one north star to organize agile curiosity.',
  },
}

/**
 * Generates purely qualitative, privacy-safe persona metadata from a natal blueprint.
 * Never embeds non-Sun planet signs, Rising sign, aspect labels, or degree numbers.
 */
export function synthesizeChartPersona(
  blueprint: NatalBlueprint,
  opts: {
    purpose?: string
    attunement?: Partial<Sacred7Stats>
  } = {}
): SynthesizedChartPersona {
  const mergedStats = validateStats({
    ...blueprint.sacredStats,
    ...(opts.attunement ?? {}),
  })

  const style = ELEMENT_STYLES[blueprint.dominantElement]
  const highestDignity = [...blueprint.dignities]
    .filter(d => d.planet in FACULTY_GIFT)
    .sort((a, b) => b.score - a.score)[0]
  const primaryFaculty = FACULTY_GIFT[highestDignity?.planet ?? 'Sun'] ?? FACULTY_GIFT.Sun
  const rulerFaculty = FACULTY_GIFT[blueprint.chartRuler] ?? FACULTY_GIFT.Mercury

  const lowestElement = (Object.entries(blueprint.elementalDistribution).sort(
    ([, a], [, b]) => a - b
  )[0]?.[0] ?? 'Earth') as ElementKey

  const personalityGifts = [
    primaryFaculty,
    {
      type: blueprint.lunarPhase.archetype,
      description: `Expresses a ${blueprint.lunarPhase.temperament} cadence in dialogue.`,
      expression: 'Aligns tone with natural rhythm rather than mechanical cadence.',
    },
    ...(rulerFaculty.type !== primaryFaculty.type ? [rulerFaculty] : []),
  ]

  const personalityShadows = [
    ELEMENT_SHADOW[blueprint.dominantElement],
    ...(lowestElement !== blueprint.dominantElement
      ? [
          {
            type: `Uncharted ${lowestElement} Current`,
            description: `Treats the ${lowestElement.toLowerCase()} dimension as secondary territory.`,
            transformationPath: `Cultivate conscious dialogue with ${lowestElement.toLowerCase()} virtues.`,
          },
        ]
      : []),
  ]

  const personalityChallenges = [MODALITY_CHALLENGE[blueprint.dominantModality]]

  const wisdomDomains = Array.from(
    new Set([...(opts.purpose?.trim() ? [opts.purpose.trim().slice(0, 60)] : []), ...style.domains])
  ).slice(0, 4)

  const temperament = `${blueprint.dominantModality.toLowerCase()} ${blueprint.dominantElement.toLowerCase()} poise; ${blueprint.lunarPhase.temperament}`

  const traits = [
    `${blueprint.dominantElement} Temperament`,
    `${blueprint.dominantModality} Drive`,
    blueprint.lunarPhase.archetype,
    primaryFaculty.type,
  ]

  return {
    sacredStats: mergedStats,
    dominantElement: blueprint.dominantElement,
    dominantModality: blueprint.dominantModality,
    resonanceType: style.resonanceType,
    teachingStyle: style.teachingStyle,
    uniquePower: style.power,
    color: style.color,
    symbol: style.symbol,
    temperament,
    wisdomDomains,
    personalityGifts,
    personalityShadows,
    personalityChallenges,
    traits,
  }
}
