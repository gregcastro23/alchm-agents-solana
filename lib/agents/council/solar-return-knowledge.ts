import { getRulingPlanet, getSignElement, getSignModality } from '@/lib/astrological-data'
import { PLANETARY_TRAITS } from '@/lib/agents/planetary-traits'
import { detectAspect } from './aspect-dialogue-engine'
import { containsForbiddenTelemetry } from './council-schema'
import { buildLunarState } from './lunar-state'
import { buildPlacementKnowledge, SIGN_KNOWLEDGE } from './placement-knowledge'
import { PLANETARY_VOICES } from './planetary-personas'
import {
  COUNCIL_PLANETS,
  type CanonicalSign,
  type CouncilPlanet,
  type CouncilSpeakerKey,
  type ElementalKey,
  type SolarReturnAspectSummary,
  type SolarReturnCouncilTurn,
  type SolarReturnPlacementContext,
  type SolarReturnPlanetPlacement,
  type SolarReturnTurnRole,
  type YearOverYearTelemetry,
} from './solar-return-types'

export interface SolarEpisodeBeat {
  id: string
  speakerKey: CouncilSpeakerKey
  speakerName: string
  role: SolarReturnTurnRole
  instruction: string
  evidenceIds: string[]
  coverageIds: string[]
  speechAct: 'inaugurate' | 'support' | 'challenge' | 'qualify' | 'reframe' | 'synthesize'
}

export interface PlanetAspectNarrative {
  tightestReturn?: SolarReturnAspectSummary
  tightestCross?: SolarReturnAspectSummary
  returnProse: string
  crossProse: string | null
  highlightBadge?: string
}

export interface SolarReturnPlanetDossier {
  planet: CouncilPlanet
  cycleHorizon: string
  season: string
  yearsAgo: number
  returnSign: CanonicalSign
  referenceSign: CanonicalSign
  signChanged: boolean
  returnThreshold: string
  referenceThreshold: string
  returnDispositor: string
  referenceDispositor: string
  returnDignityTone: string
  referenceDignityTone: string
  motionDelta: string
  returnThemes: string[]
  referenceThemes: string[]
  returnSignMeaning: string
  referenceSignMeaning: string
  returnPractice: string
  referencePractice: string
  planetFunction: string
  voiceTitle: string
  voiceStance: string
  voiceTexture: string
  contests: string
  tensionPartners: CouncilPlanet[]
  affinityPartners: CouncilPlanet[]
  aspectSummary: PlanetAspectNarrative
  returnLunarPhase?: string
  referenceLunarPhase?: string
}

const ELEMENT_LABEL: Record<ElementalKey, string> = {
  fire: 'Fire',
  water: 'Water',
  earth: 'Earth',
  air: 'Air',
}

const ASPECT_SYMBOL: Record<string, string> = {
  Conjunction: '☌',
  Opposition: '☍',
  Trine: '△',
  Square: '□',
  Sextile: '⚹',
}

export function describeDegreeThreshold(degree: number, sign: CanonicalSign): string {
  if (degree < 1.5) return `at the opening threshold of ${sign}`
  if (degree >= 28.5) return `at the culminating final edge of ${sign}`
  if (degree < 10) return `in the opening decan of ${sign}`
  if (degree < 20) return `deep in the heart of ${sign}`
  return `in the closing stretch of ${sign}`
}

export function translateDignityPosture(
  dignity: string,
  planet: CouncilPlanet,
  sign: CanonicalSign
): string {
  const norm = (dignity || 'peregrine').toLowerCase().trim()
  const ruler = getRulingPlanet(sign)
  switch (norm) {
    case 'domicile':
    case 'rulership':
      return `in ${sign}, ${planet} speaks from native ground with unhurried authority`
    case 'exaltation':
      return `in ${sign}, ${planet} holds an elevated vantage with lucid standards`
    case 'detriment':
      return `working against ${sign}’s grain, ${planet} sharpens insight through deliberate translation`
    case 'fall':
      return `stripped of easy comforts in ${sign}, ${planet} brings unadorned psychological candor`
    default:
      return `moving unattached through ${sign}, ${planet} takes its cue from ${ruler} and surrounding aspects`
  }
}

export function describeMotionDelta(
  retRetro: boolean,
  refRetro: boolean,
  planet: CouncilPlanet
): string {
  if (retRetro && !refRetro) {
    return `${planet} turned inward then and moves direct now`
  }
  if (!retRetro && refRetro) {
    return `${planet} pressed forward then and pauses for review now`
  }
  if (retRetro && refRetro) {
    return `${planet} holds steady retrograde inquiry across both skies`
  }
  return `${planet} maintains direct motion across both horizons`
}

export function describeSolarSeason(sign: CanonicalSign): string {
  switch (sign) {
    case 'Aries':
    case 'Taurus':
    case 'Gemini':
      return 'vernal emergence'
    case 'Cancer':
    case 'Leo':
    case 'Virgo':
      return 'high summer culmination'
    case 'Libra':
    case 'Scorpio':
    case 'Sagittarius':
      return 'autumnal distillation'
    case 'Capricorn':
    case 'Aquarius':
    case 'Pisces':
      return 'solstice depth and winter gestation'
  }
}

export function describeCycleHorizon(yearsAgo: number, returnYear: number, _refYear: number): string {
  if (yearsAgo <= 1) return `one full tropical year ago in ${returnYear}`
  if (yearsAgo === 7) return `seven years back at the Saturn quarter-turn of ${returnYear}`
  if (yearsAgo === 12) return `twelve years back at the Jovian return of ${returnYear}`
  if (yearsAgo === 19) return `nineteen years back at the Metonic Sun–Moon renewal of ${returnYear}`
  if (yearsAgo === 29) return `twenty-nine years back across a full Saturn return to ${returnYear}`
  return `${yearsAgo} tropical cycles back in ${returnYear}`
}

function formatAspectVerb(aspectName: string): string {
  switch (aspectName) {
    case 'Conjunction':
      return 'joined'
    case 'Opposition':
      return 'opposed'
    case 'Square':
      return 'squared'
    case 'Trine':
      return 'trined'
    case 'Sextile':
      return 'sextiled'
    default:
      return 'angled toward'
  }
}

function formatCrossAspectVerb(aspectName: string): string {
  switch (aspectName) {
    case 'Conjunction':
      return 'lands directly atop'
    case 'Opposition':
      return 'stands directly opposite'
    case 'Square':
      return 'cuts across at right angles to'
    case 'Trine':
      return 'harmonizes cleanly with'
    case 'Sextile':
      return 'signals an opening toward'
    default:
      return 'resonates with'
  }
}

function getReturnAspects(telemetry: YearOverYearTelemetry): SolarReturnAspectSummary[] {
  if (telemetry.returnAspects && telemetry.returnAspects.length > 0) {
    return telemetry.returnAspects
  }
  const found: SolarReturnAspectSummary[] = []
  for (let i = 0; i < COUNCIL_PLANETS.length; i++) {
    for (let j = i + 1; j < COUNCIL_PLANETS.length; j++) {
      const bodyA = COUNCIL_PLANETS[i]
      const bodyB = COUNCIL_PLANETS[j]
      const a = telemetry.returnSky.positions[bodyA]
      const b = telemetry.returnSky.positions[bodyB]
      const hit = detectAspect(a.longitude, b.longitude, a.speed, b.speed)
      if (!hit || !hit.definition.major) continue
      found.push({
        bodyA,
        bodyB,
        aspectName: hit.name,
        quality: hit.quality,
        orb: Number(hit.orb.toFixed(2)),
        phase: hit.phase,
        scope: 'return',
      })
    }
  }
  return found.sort((x, y) => x.orb - y.orb)
}

function getCrossAspects(telemetry: YearOverYearTelemetry): SolarReturnAspectSummary[] {
  if (telemetry.crossEpochAspects && telemetry.crossEpochAspects.length > 0) {
    return telemetry.crossEpochAspects
  }
  const found: SolarReturnAspectSummary[] = []
  for (const bodyA of COUNCIL_PLANETS) {
    for (const bodyB of COUNCIL_PLANETS) {
      if (bodyA === 'Sun' && bodyB === 'Sun') continue
      const a = telemetry.returnSky.positions[bodyA]
      const b = telemetry.referenceSky.positions[bodyB]
      const hit = detectAspect(a.longitude, b.longitude)
      if (!hit || !hit.definition.major || hit.orb > 4.5) continue
      if (bodyA === bodyB && hit.name === 'Conjunction') continue
      found.push({
        bodyA,
        bodyB,
        aspectName: hit.name,
        quality: hit.quality,
        orb: Number(hit.orb.toFixed(2)),
        phase: 'unknown',
        scope: 'cross-epoch',
      })
    }
  }
  return found.sort((x, y) => x.orb - y.orb)
}

export function findPlanetAspectSummary(
  planet: CouncilPlanet,
  telemetry: YearOverYearTelemetry
): PlanetAspectNarrative {
  const returnAspects = getReturnAspects(telemetry)
  const crossAspects = getCrossAspects(telemetry)

  const tightestReturn = returnAspects.find(a => a.bodyA === planet || a.bodyB === planet)
  const tightestCross = crossAspects.find(a => a.bodyA === planet)

  let returnProse = `in that return sky, ${planet} stood without tight major aspect entanglement, carrying its sign tone undiluted`
  let highlightBadge: string | undefined

  if (tightestReturn) {
    const partner = tightestReturn.bodyA === planet ? tightestReturn.bodyB : tightestReturn.bodyA
    const partnerSign = telemetry.returnSky.positions[partner].sign
    const phaseNote =
      tightestReturn.phase === 'exact'
        ? 'at exactitude'
        : tightestReturn.phase === 'applying'
          ? 'applying'
          : tightestReturn.phase === 'separating'
            ? 'separating'
            : ''
    returnProse = `in that sky, ${planet} ${formatAspectVerb(tightestReturn.aspectName)} ${partner} in ${partnerSign}${phaseNote ? ` (${phaseNote})` : ''}`
    const sym = ASPECT_SYMBOL[tightestReturn.aspectName] ?? ''
    highlightBadge = `${sym ? `${sym} ` : ''}${tightestReturn.aspectName} ${partner}`
  }

  let crossProse: string | null = null
  if (tightestCross) {
    const refPartner = tightestCross.bodyB
    const refSign = telemetry.referenceSky.positions[refPartner].sign
    crossProse = `that historical seat ${formatCrossAspectVerb(tightestCross.aspectName)} today’s ${refPartner} in ${refSign}`
  }

  return {
    tightestReturn,
    tightestCross,
    returnProse,
    crossProse,
    highlightBadge,
  }
}

function resolveLunarSummaries(telemetry: YearOverYearTelemetry) {
  const ret =
    telemetry.returnLunar ??
    buildLunarState(
      telemetry.returnSky.positions.Sun.longitude,
      telemetry.returnSky.positions.Moon.longitude,
      telemetry.returnSky.positions.Moon.sign
    )
  const ref =
    telemetry.referenceLunar ??
    buildLunarState(
      telemetry.referenceSky.positions.Sun.longitude,
      telemetry.referenceSky.positions.Moon.longitude,
      telemetry.referenceSky.positions.Moon.sign
    )
  return { ret, ref }
}

function dominantElement(sky: YearOverYearTelemetry['returnSky']): {
  primary: ElementalKey
  secondary: ElementalKey
} {
  const entries: Array<[ElementalKey, number]> = [
    ['fire', sky.elements.percentages.fire],
    ['water', sky.elements.percentages.water],
    ['earth', sky.elements.percentages.earth],
    ['air', sky.elements.percentages.air],
  ]
  entries.sort((a, b) => b[1] - a[1])
  return {
    primary: entries[0][0],
    secondary: entries[1][0],
  }
}

function describeElementShiftProse(telemetry: YearOverYearTelemetry): string {
  const retDom = dominantElement(telemetry.returnSky)
  const refDom = dominantElement(telemetry.referenceSky)
  const retLabel = ELEMENT_LABEL[retDom.primary]
  const refLabel = ELEMENT_LABEL[refDom.primary]
  if (retDom.primary === refDom.primary) {
    return `both skies lean heavily toward ${retLabel}, keeping the underlying elemental temperament continuous while individual rulers pivot`
  }
  return `the return sky leaned into ${retLabel} and ${ELEMENT_LABEL[retDom.secondary]}, whereas today’s sky tilts decisively toward ${refLabel}`
}

function describeThermoShiftProse(telemetry: YearOverYearTelemetry): string {
  const heatDelta = telemetry.thermodynamicDeltas.heat
  const reactDelta = telemetry.thermodynamicDeltas.reactivity
  const parts: string[] = []
  if (heatDelta > 0.08) {
    parts.push('the historical sky burned hotter with catalytic urgency than today’s steadier basin')
  } else if (heatDelta < -0.08) {
    parts.push('today’s sky carries visibly warmer active heat than the cooler contemplative return sky')
  } else {
    parts.push('overall thermal intensity stays comparable across both epochs')
  }
  if (reactDelta > 0.08) {
    parts.push('emotional reactivity ran higher then, pressing for swift adaptation')
  } else if (reactDelta < -0.08) {
    parts.push('present-day reactivity runs sharper now, testing old tolerances')
  }
  return parts.join(', and ')
}

export function buildSolarReturnPlanetDossier(
  planet: CouncilPlanet,
  telemetry: YearOverYearTelemetry,
  yearsAgo: number = 1
): SolarReturnPlanetDossier {
  const retPos = telemetry.returnSky.positions[planet]
  const refPos = telemetry.referenceSky.positions[planet]
  const returnYear = new Date(telemetry.returnSky.iso).getUTCFullYear()
  const refYear = new Date(telemetry.referenceSky.iso).getUTCFullYear()

  const retKnowledge = buildPlacementKnowledge({
    planet,
    sign: retPos.sign,
    dignity: (retPos.dignity || 'peregrine').toLowerCase(),
    retrograde: retPos.retrograde,
    speed: retPos.speed,
    degree: retPos.degree,
  })
  const refKnowledge = buildPlacementKnowledge({
    planet,
    sign: refPos.sign,
    dignity: (refPos.dignity || 'peregrine').toLowerCase(),
    retrograde: refPos.retrograde,
    speed: refPos.speed,
    degree: refPos.degree,
  })

  const voice = PLANETARY_VOICES[planet]
  const aspectSummary = findPlanetAspectSummary(planet, telemetry)
  const lunar = planet === 'Moon' || planet === 'Sun' ? resolveLunarSummaries(telemetry) : undefined

  return {
    planet,
    cycleHorizon: describeCycleHorizon(yearsAgo, returnYear, refYear),
    season: describeSolarSeason(telemetry.solarAlignment.sign),
    yearsAgo,
    returnSign: retPos.sign,
    referenceSign: refPos.sign,
    signChanged: retPos.sign !== refPos.sign,
    returnThreshold: describeDegreeThreshold(retPos.degree, retPos.sign),
    referenceThreshold: describeDegreeThreshold(refPos.degree, refPos.sign),
    returnDispositor: getRulingPlanet(retPos.sign),
    referenceDispositor: getRulingPlanet(refPos.sign),
    returnDignityTone: translateDignityPosture(retPos.dignity, planet, retPos.sign),
    referenceDignityTone: translateDignityPosture(refPos.dignity, planet, refPos.sign),
    motionDelta: describeMotionDelta(retPos.retrograde, refPos.retrograde, planet),
    returnThemes: retKnowledge.signThemes.slice(0, 3),
    referenceThemes: refKnowledge.signThemes.slice(0, 3),
    returnSignMeaning: SIGN_KNOWLEDGE[retPos.sign]?.meaning ?? retKnowledge.signMeaning,
    referenceSignMeaning: SIGN_KNOWLEDGE[refPos.sign]?.meaning ?? refKnowledge.signMeaning,
    returnPractice: retKnowledge.practice.split('; then ')[0],
    referencePractice: refKnowledge.practice.split('; then ')[0],
    planetFunction: retKnowledge.planetMeaning,
    voiceTitle: voice.title,
    voiceStance: voice.stance,
    voiceTexture: voice.texture,
    contests: voice.contests,
    tensionPartners: voice.tensionWith,
    affinityPartners: voice.affinityWith,
    aspectSummary,
    returnLunarPhase: lunar?.ret.phase,
    referenceLunarPhase: lunar?.ref.phase,
  }
}

export function buildPlacementContextMeta(
  planet: CouncilPlanet,
  telemetry: YearOverYearTelemetry
): SolarReturnPlacementContext {
  const retPos = telemetry.returnSky.positions[planet]
  const refPos = telemetry.referenceSky.positions[planet]
  const aspect = findPlanetAspectSummary(planet, telemetry)
  const lunar = planet === 'Moon' ? resolveLunarSummaries(telemetry) : undefined

  return {
    returnSign: retPos.sign,
    referenceSign: refPos.sign,
    returnRetrograde: retPos.retrograde,
    referenceRetrograde: refPos.retrograde,
    returnDignity: retPos.dignity,
    referenceDignity: refPos.dignity,
    highlightAspect: aspect.highlightBadge,
    lunarPhase: lunar ? `${lunar.ret.phase} → ${lunar.ref.phase}` : undefined,
  }
}

function sanitizeBriefingText(text: string): string {
  // Strip any accidental telemetry patterns defensively if upstream strings ever change
  return text.replace(/(\d+(?:\.\d+)?)\s*°/g, '$1').replace(/(\d+(?:\.\d+)?)\s*%/g, '$1')
}

export function composeRichSolarReturnTurn(
  beat: SolarEpisodeBeat,
  telemetry: YearOverYearTelemetry,
  yearsAgo: number = 1,
  priorTurns: SolarReturnCouncilTurn[] = []
): {
  text: string
  newClaim: string
  placementContext?: SolarReturnPlacementContext
} {
  const returnYear = new Date(telemetry.returnSky.iso).getUTCFullYear()
  const refYear = new Date(telemetry.referenceSky.iso).getUTCFullYear()
  const cycleHorizon = describeCycleHorizon(yearsAgo, returnYear, refYear)
  const solarSign = telemetry.solarAlignment.sign
  const season = describeSolarSeason(solarSign)
  const qualityLabel =
    telemetry.returnSky.quality === 'verified'
      ? 'verified astronomical return calculation'
      : 'approximate return snapshot'

  if (beat.role === 'opening') {
    const returnAspects = getReturnAspects(telemetry)
    const headline = returnAspects[0]
    const aspectLead = headline
      ? `The return sky opens around a pivotal ${headline.aspectName.toLowerCase()} linking ${headline.bodyA} in ${telemetry.returnSky.positions[headline.bodyA].sign} with ${headline.bodyB} in ${telemetry.returnSky.positions[headline.bodyB].sign}.`
      : 'Each delegate holds an unusually distinct corner of the zodiac.'
    const lunar = resolveLunarSummaries(telemetry)
    const elementShift = describeElementShiftProse(telemetry)
    const text = `Welcome to the Solar Return Conclave. Grounded in a ${qualityLabel}, we gather at the exact ${solarSign} coordinate of ${season} from ${cycleHorizon}. Under a ${lunar.ret.phase} Moon in ${lunar.ret.sign}, ${elementShift}. ${aspectLead} Listen as all ten planetary delegates weigh what endured from that historical station and what demands fresh courage in ${refYear}.`
    const newClaim = `The ${solarSign} solar return from ${cycleHorizon} sets a measurable contrast between ${ELEMENT_LABEL[dominantElement(telemetry.returnSky).primary]} memory and ${ELEMENT_LABEL[dominantElement(telemetry.referenceSky).primary]} momentum.`
    return { text: sanitizeBriefingText(text), newClaim: sanitizeBriefingText(newClaim) }
  }

  if (beat.role === 'integration') {
    const shifted = telemetry.shiftedRulers.filter(r => r.shifted)
    const shiftSummary =
      shifted.length > 0
        ? shifted
            .slice(0, 3)
            .map(s => `${s.planet} moving from ${s.fromSign} into ${s.toSign}`)
            .join(', ')
        : 'our inner rulers holding remarkably parallel signs across both epochs'
    const moonTurn = priorTurns.find(t => t.speakerKey === 'moon')
    const marsTurn = priorTurns.find(t => t.speakerKey === 'mars')
    const bridgeNote =
      moonTurn && marsTurn
        ? `Moon anchored the emotional ledger while Mars pressed the practical edge of action.`
        : `Personal instinct, language, value, and drive have all laid their testimony on the table.`
    const text = `We pause at the midpoint of the circle to bind the personal voices together. Looking across ${cycleHorizon}, ${shiftSummary} reveals how daily temperament rearranged itself while the Sun returned to ${solarSign}. ${bridgeNote} Now we turn outward to Jupiter, Saturn, Uranus, Neptune, and Pluto—the architects of time horizon, boundary, disruption, and deep renewal.`
    const newClaim = `Inner planetary transitions across ${cycleHorizon} reshape how daily habit receives the slower outer-planet tide.`
    return { text: sanitizeBriefingText(text), newClaim: sanitizeBriefingText(newClaim) }
  }

  if (beat.role === 'closing') {
    const firstDelegate = priorTurns.find(t => t.speakerKey === 'moon') ?? priorTurns[1]
    const secondDelegate =
      priorTurns.find(t => t.speakerKey === 'saturn') ??
      priorTurns.find(t => t.speakerKey === 'mars') ??
      priorTurns[priorTurns.length - 1]
    const thermo = describeThermoShiftProse(telemetry)
    const elShift = describeElementShiftProse(telemetry)
    const solarKnowledge = buildPlacementKnowledge({ planet: 'Sun', sign: solarSign })
    const synthNames =
      firstDelegate && secondDelegate
        ? `${firstDelegate.speakerName} reminded us that ${firstDelegate.newClaim.replace(/\.$/, '').toLowerCase()}, while ${secondDelegate.speakerName} countered that ${secondDelegate.newClaim.replace(/\.$/, '').toLowerCase()}`
        : `our ten delegates traced the arc from ${returnYear} into ${refYear}`

    const text = `Closing this ${solarSign} Solar Return Conclave: ${synthNames}. Across the span from ${cycleHorizon} to today, ${elShift}, and ${thermo}. First, revisit the commitments born during that ${season} chapter and keep only what still bears living fruit—${solarKnowledge.signThemes[0]} without empty repetition. Second, turn today’s live sky into concrete craft: ${solarKnowledge.practice}.`
    const newClaim = `Honoring the arc from ${returnYear} to ${refYear} turns ${solarSign} reflection into deliberate present-day choice.`
    return { text: sanitizeBriefingText(text), newClaim: sanitizeBriefingText(newClaim) }
  }

  // Planetary Reading — bespoke per-planet rhetorical voice!
  const planet =
    COUNCIL_PLANETS.find(p => p.toLowerCase() === beat.speakerKey) ?? ('Sun' as CouncilPlanet)
  const d = buildSolarReturnPlanetDossier(planet, telemetry, yearsAgo)
  const placementContext = buildPlacementContextMeta(planet, telemetry)
  const prevTurn = priorTurns[priorTurns.length - 1]

  let text = ''
  let newClaim = ''

  switch (planet) {
    case 'Sun': {
      const signNote = d.returnSignMeaning
      const asp = d.aspectSummary.tightestReturn
        ? ` In that sky, I ${d.aspectSummary.returnProse}, testing whether clarity would stay centered or scatter.`
        : ''
      text = `I hold the axis of this return ${d.returnThreshold}. In ${d.returnSign}, ${d.planetFunction} center on ${signNote}, governed by ${d.returnDispositor}’s stewardship.${asp} ${d.returnDignityTone}. Across ${d.cycleHorizon}, the question is simple: what core conviction survived the full orbit intact, and where are you ready to ${d.referencePractice}?`
      newClaim = `Solar purpose in ${d.returnSign} anchors ${d.returnThemes[0]} across the ${d.cycleHorizon} arc.`
      break
    }

    case 'Moon': {
      const phaseShift =
        d.returnLunarPhase === d.referenceLunarPhase
          ? `Both then and now I carry the ${d.returnLunarPhase} tide, keeping the same lunar rhythm alive beneath changing skies.`
          : `Then I moved as a ${d.returnLunarPhase} in ${d.returnSign}; today I answer as a ${d.referenceLunarPhase} in ${d.referenceSign}.`
      const signContrast = d.signChanged
        ? `What felt rooted in ${d.returnSignMeaning} during ${returnYear} now seeks expression through ${d.referenceSignMeaning}.`
        : `Remaining anchored in ${d.returnSign}, I deepen the memory of ${d.returnSignMeaning} without shifting emotional dialect.`
      const crossNote = d.aspectSummary.crossProse ? ` Notably, ${d.aspectSummary.crossProse}.` : ''
      text = `Sun names the focal conviction, yet the body keeps a quieter ledger. ${phaseShift} In ${d.returnSign}, seated ${d.returnThreshold}, my tides ran through ${d.returnThemes.join(', ')}; ${d.aspectSummary.returnProse}.${crossNote} ${signContrast} Before declaring the cycle settled, ${d.referencePractice}.`
      newClaim = `${d.returnLunarPhase ?? 'Return'} Moon in ${d.returnSign} contrasts ${d.returnThemes[0]} against today’s ${d.referenceSign} emotional climate.`
      break
    }

    case 'Mercury': {
      const shiftLine = d.signChanged
        ? `In ${returnYear}, my reasoning moved through ${d.returnSign} under ${d.returnDispositor}’s grammar; today in ${d.referenceSign}, I translate those earlier notes through ${d.referenceDispositor}’s lens.`
        : `Holding steady in ${d.returnSign} across both skies, I refuse to let our vocabulary grow sloppy.`
      const replyToMoon =
        prevTurn?.speakerKey === 'moon'
          ? `Moon speaks rightly of interior weather, yet unexamined feeling quickly blurs into assumption.`
          : `Let us sharpen the terms before we romanticize the cycle.`
      text = `${replyToMoon} Seated ${d.returnThreshold}, ${shiftLine} ${d.motionDelta}. Moreover, ${d.aspectSummary.returnProse}, which shaped how distinctions were framed and misread. Where ${d.returnSign} prized ${d.returnThemes[0]} and ${d.returnThemes[1]}, today asks you to ${d.referencePractice}.`
      newClaim = `Mercury shifting from ${d.returnSign} to ${d.referenceSign} refines ${d.returnThemes[0]} into clearer current-day speech.`
      break
    }

    case 'Venus': {
      const valueContrast = d.signChanged
        ? `In that historical return I weighed devotion through ${d.returnSign}—valuing ${d.returnSignMeaning}—whereas today in ${d.referenceSign} I measure reciprocity by ${d.referenceSignMeaning}.`
        : `Stationed in ${d.returnSign} across both dates, my measure of beauty and fair exchange remains uncompromising.`
      text = `Precision alone is cold if we forget what makes an exchange worth keeping. Seated ${d.returnThreshold}, ${d.returnDignityTone}. ${valueContrast} ${d.aspectSummary.returnProse.charAt(0).toUpperCase() + d.aspectSummary.returnProse.slice(1)}, revealing what cost too much to maintain by force. ${d.motionDelta}. Practice this now: ${d.referencePractice}.`
      newClaim = `Venus in ${d.returnSign} tests whether past relational values survive today’s ${d.referenceSign} terms of exchange.`
      break
    }

    case 'Mars': {
      const challengeVenus =
        prevTurn?.speakerKey === 'venus'
          ? `Venus asks what harmony costs; I ask what hesitation costs when the moment to cut clean has already arrived.`
          : `Deliberation past clarity turns into avoidance.`
      const driveArc = d.signChanged
        ? `During ${returnYear}, I acted from ${d.returnSign} (${d.returnThemes[0]} and ${d.returnThemes[1]}); today in ${d.referenceSign}, that kinetic edge pivots toward ${d.referenceSignMeaning}.`
        : `Holding ground in ${d.returnSign} in both charts, I double down on direct, unsentimental execution.`
      const crossLine = d.aspectSummary.crossProse ? ` Across time, ${d.aspectSummary.crossProse}.` : ''
      text = `${challengeVenus} Positioned ${d.returnThreshold}, ${driveArc} ${d.motionDelta}. In that return sky, ${d.aspectSummary.returnProse}.${crossLine} Stop circling the draft and ${d.referencePractice}.`
      newClaim = `Mars converts ${d.returnSign} strategy into ${d.referenceSign} execution rather than endless deliberation.`
      break
    }

    case 'Jupiter': {
      const jovianNote =
        yearsAgo === 12
          ? `Because twelve years mark my complete orbital return, this sky mirrors my own grand cycle returning to its starting gate.`
          : `Across ${d.cycleHorizon}, my mandate is to widen the horizon beyond narrow defensive math.`
      const signArc = d.signChanged
        ? `From ${d.returnSign}’s emphasis on ${d.returnSignMeaning}, my trajectory has expanded into ${d.referenceSign}’s call for ${d.referenceSignMeaning}.`
        : `Remaining stationed in ${d.returnSign}, I amplify ${d.returnSignMeaning} across a wider ethical canvas.`
      text = `${jovianNote} Seated ${d.returnThreshold}, ${d.returnDignityTone}. ${signArc} ${d.aspectSummary.returnProse.charAt(0).toUpperCase() + d.aspectSummary.returnProse.slice(1)}, reminding the council that generosity without direction scatters while faith paired with craft multiplies. ${d.motionDelta}; let your next step ${d.referencePractice}.`
      newClaim = `Jupiter expands ${d.returnSign} conviction toward ${d.referenceSign} scope across ${d.cycleHorizon}.`
      break
    }

    case 'Saturn': {
      const saturnCycleNote =
        yearsAgo === 29
          ? `At twenty-nine years, we stand squarely inside a full Saturn return—every fragile shortcut has been audited by time.`
          : yearsAgo === 7
            ? `Seven years marks a critical structural quarter-turn, testing what was built with sound timber.`
            : `Jupiter widens the room; I check whether the load-bearing beams can hold the roof.`
      const structArc = d.signChanged
        ? `In ${returnYear}, discipline took the shape of ${d.returnSign} (${d.returnThemes[0]}); today in ${d.referenceSign}, durability requires ${d.referenceSignMeaning}.`
        : `Holding the same ${d.returnSign} bastion across both skies, I remind you that time rewards patient repetition over spectacle.`
      text = `${saturnCycleNote} Seated ${d.returnThreshold}, ${d.returnDignityTone}. ${structArc} In the return chart, ${d.aspectSummary.returnProse}, exposing any promise made without backing. ${d.motionDelta}. Before adding another ambition, ${d.referencePractice}.`
      newClaim = `Saturn audits ${d.returnSign} commitments against today’s ${d.referenceSign} structural reality.`
      break
    }

    case 'Uranus': {
      const replySaturn =
        prevTurn?.speakerKey === 'saturn'
          ? `Saturn guards the scaffolding, yet structures built only for yesterday’s climate crack when the current changes.`
          : `Every stable pattern hides an unexamined premise waiting for voltage.`
      const signArc = d.signChanged
        ? `Back in ${returnYear}, disruption struck through ${d.returnSign}’s terrain of ${d.returnSignMeaning}; today in ${d.referenceSign}, awakening shifts toward ${d.referenceSignMeaning}.`
        : `Still stationed in ${d.returnSign} (${d.returnThemes.join(', ')}), I keep applying steady electrical pressure to stagnant routines.`
      text = `${replySaturn} Positioned ${d.returnThreshold}, ${signArc} ${d.aspectSummary.returnProse.charAt(0).toUpperCase() + d.aspectSummary.returnProse.slice(1)}. ${d.motionDelta}. Do not wait for external upheaval to force your hand: ${d.referencePractice}.`
      newClaim = `Uranus breaks stagnant ${d.returnSign} assumptions open to align with ${d.referenceSign} experimentation.`
      break
    }

    case 'Neptune': {
      const signArc = d.signChanged
        ? `In ${returnYear}, the collective dream dissolved hard edges through ${d.returnSign}; today in ${d.referenceSign}, imagination seeks form through ${d.referenceSignMeaning}.`
        : `Anchored continuously in ${d.returnSign}, my oceanic current erodes rigid certainty until compassion and discernment learn to coexist.`
      const crossLine = d.aspectSummary.crossProse ? ` Across the years, ${d.aspectSummary.crossProse}.` : ''
      text = `Where Uranus splits the frame with lightning, I ask what remains when the frame itself dissolves into water. Seated ${d.returnThreshold}, ${d.returnDignityTone}. ${signArc} In that earlier sky, ${d.aspectSummary.returnProse}.${crossLine} ${d.motionDelta}. Honor intuition without losing shore: ${d.referencePractice}.`
      newClaim = `Neptune in ${d.returnSign} dissolves brittle boundaries so ${d.referenceSign} intuition finds grounded form.`
      break
    }

    case 'Pluto': {
      const signArc = d.signChanged
        ? `Between ${returnYear} in ${d.returnSign} and ${refYear} in ${d.referenceSign}, generational power migrated from ${d.returnSignMeaning} into ${d.referenceSignMeaning}.`
        : `Still holding ${d.returnSign} across both charts, I work beneath surface chatter on ${d.returnThemes[0]} and ${d.returnThemes[1]}.`
      const crossLine = d.aspectSummary.crossProse ? ` Even now, ${d.aspectSummary.crossProse}.` : ''
      text = `Beneath Neptune’s mist lies the bedrock truth the room keeps circling. Seated ${d.returnThreshold}, ${signArc} ${d.aspectSummary.returnProse.charAt(0).toUpperCase() + d.aspectSummary.returnProse.slice(1)}, stripping away whatever only survived on inertia.${crossLine} ${d.motionDelta}. Reclaim agency directly: ${d.referencePractice}.`
      newClaim = `Pluto transmutes ${d.returnSign} power attachments into ${d.referenceSign} structural renewal.`
      break
    }
  }

  // Safety guard: ensure generated text and newClaim never violate telemetry patterns
  const cleanText = sanitizeBriefingText(text)
  const cleanClaim = sanitizeBriefingText(newClaim)
  if (containsForbiddenTelemetry(cleanText) || containsForbiddenTelemetry(cleanClaim)) {
    const safeFallback = `${planet} spoke from ${d.returnSign} during ${d.cycleHorizon}, emphasizing ${d.returnThemes.join(', ')} in contrast with today’s ${d.referenceSign} posture. ${d.motionDelta}. A grounded reflection is to ${d.referencePractice}.`
    return {
      text: safeFallback,
      newClaim: `${planet} in ${d.returnSign} shifts toward ${d.referenceSign} across ${d.cycleHorizon}.`,
      placementContext,
    }
  }

  return {
    text: cleanText,
    newClaim: cleanClaim,
    placementContext,
  }
}
