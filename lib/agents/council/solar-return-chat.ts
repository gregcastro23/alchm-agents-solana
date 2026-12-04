import { randomUUID } from 'node:crypto'
import { generateObject, type LanguageModel } from 'ai'
import { z } from 'zod'
import { gatewayGoogle, gatewayGroq, isGatewayEnabled } from '@/lib/models/gateway'
import { GATEWAY_MODELS, GEMINI, GROQ } from '@/lib/models/registry'
import { containsForbiddenTelemetry } from './council-schema'
import {
  buildPlacementContextMeta,
  buildSolarReturnPlanetDossier,
  describeCycleHorizon,
  findPlanetAspectSummary,
} from './solar-return-knowledge'
import { PLANETARY_VOICES } from './planetary-personas'
import {
  COUNCIL_PLANETS,
  type CouncilPlanet,
  type CouncilSpeakerKey,
  type SolarReturnCouncilTurn,
  type YearOverYearTelemetry,
} from './solar-return-types'

const CHAT_TURN_SCHEMA = z.object({
  text: z.string().min(80).max(1600),
  newClaim: z.string().min(15).max(350),
})

export interface RecentSolarChatTurn {
  id: string
  speakerKey: CouncilSpeakerKey
  speakerName: string
  text: string
  newClaim: string
  speechAct: string
}

const KEYWORD_PLANET_ROUTES: Array<{ planet: CouncilPlanet; pattern: RegExp }> = [
  {
    planet: 'Moon',
    pattern:
      /\b(moon|lunar|feel|feeling|emotion|home|family|mood|rest|sleep|memory|instinct|comfort)\b/i,
  },
  {
    planet: 'Mercury',
    pattern:
      /\b(mercury|think|thought|speak|speech|write|writing|message|decision|decide|learn|study|clarity|plan)\b/i,
  },
  {
    planet: 'Venus',
    pattern:
      /\b(venus|love|relationship|partner|money|value|values|worth|art|beauty|attract|harmony|exchange)\b/i,
  },
  {
    planet: 'Mars',
    pattern:
      /\b(mars|act|action|drive|energy|conflict|anger|courage|push|fight|ambition|initiative|move|bold)\b/i,
  },
  {
    planet: 'Jupiter',
    pattern:
      /\b(jupiter|grow|growth|expand|expansion|luck|faith|travel|horizon|vision|abundance|opportunity)\b/i,
  },
  {
    planet: 'Saturn',
    pattern:
      /\b(saturn|work|career|discipline|limit|boundary|structure|commit|responsibility|time|endure|build)\b/i,
  },
  {
    planet: 'Uranus',
    pattern:
      /\b(uranus|change|break|breakthrough|freedom|rebel|sudden|disrupt|innovate|experiment|independent)\b/i,
  },
  {
    planet: 'Neptune',
    pattern:
      /\b(neptune|dream|intuition|spirit|mystic|imagination|compassion|fog|illusion|dissolve|artistic)\b/i,
  },
  {
    planet: 'Pluto',
    pattern:
      /\b(pluto|transform|power|shadow|control|deep|rebirth|end|release|crisis|intense)\b/i,
  },
  {
    planet: 'Sun',
    pattern: /\b(sun|solar|purpose|identity|vitality|ego|center|centre|calling|shine|year)\b/i,
  },
]

export function inferLeadDelegate(
  question: string,
  telemetry: YearOverYearTelemetry,
  targetDelegate?: CouncilSpeakerKey
): CouncilPlanet {
  if (targetDelegate && targetDelegate !== 'gregory') {
    const matched = COUNCIL_PLANETS.find(p => p.toLowerCase() === targetDelegate)
    if (matched) return matched
  }

  for (const route of KEYWORD_PLANET_ROUTES) {
    if (route.pattern.test(question)) {
      return route.planet
    }
  }

  const shiftedFast = telemetry.shiftedRulers.find(r => r.shifted)
  if (shiftedFast) return shiftedFast.planet
  return 'Moon'
}

export function pickCounterpartDelegate(
  leadPlanet: CouncilPlanet,
  telemetry: YearOverYearTelemetry
): CouncilPlanet {
  const aspectSummary = findPlanetAspectSummary(leadPlanet, telemetry)
  if (aspectSummary.tightestReturn) {
    const partner =
      aspectSummary.tightestReturn.bodyA === leadPlanet
        ? aspectSummary.tightestReturn.bodyB
        : aspectSummary.tightestReturn.bodyA
    if (partner !== leadPlanet) return partner
  }
  if (aspectSummary.tightestCross && aspectSummary.tightestCross.bodyB !== leadPlanet) {
    return aspectSummary.tightestCross.bodyB
  }

  const tensionPartner = PLANETARY_VOICES[leadPlanet].tensionWith[0]
  if (tensionPartner && tensionPartner !== leadPlanet) return tensionPartner

  return leadPlanet === 'Saturn' ? 'Jupiter' : 'Saturn'
}

interface FreeChainLink {
  model: LanguageModel
  modelFamily: 'fast' | 'substantive'
}

function buildFreeChatChain(): FreeChainLink[] {
  const links: FreeChainLink[] = []
  if (isGatewayEnabled || process.env.GROQ_API_KEY) {
    const id = isGatewayEnabled ? GATEWAY_MODELS.LLAMA_70B : GROQ.LLAMA_70B
    links.push({
      model: gatewayGroq(id) as unknown as LanguageModel,
      modelFamily: 'fast',
    })
  }
  if (isGatewayEnabled || process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    const id = isGatewayEnabled ? GATEWAY_MODELS.GEMINI_25_FLASH : GEMINI.FLASH_20
    links.push({
      model: gatewayGoogle(id) as unknown as LanguageModel,
      modelFamily: 'substantive',
    })
  }
  return links
}

async function generateChatObjectWithFreeChain(
  systemPrompt: string,
  prompt: string,
  timeoutMs: number
): Promise<{
  object: z.infer<typeof CHAT_TURN_SCHEMA> | null
  modelFamily?: 'fast' | 'substantive'
  latencyMs: number
}> {
  const started = Date.now()
  const links = buildFreeChatChain()
  if (links.length === 0 || timeoutMs <= 500) {
    return { object: null, latencyMs: Date.now() - started }
  }

  for (const link of links) {
    const remaining = timeoutMs - (Date.now() - started)
    if (remaining <= 500) break
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), Math.min(8_000, remaining))
    try {
      const result = await generateObject({
        model: link.model,
        schema: CHAT_TURN_SCHEMA,
        system: systemPrompt,
        prompt,
        maxOutputTokens: 520,
        maxRetries: 0,
        abortSignal: controller.signal,
      })
      const candidate = result.object
      if (
        candidate &&
        !containsForbiddenTelemetry(candidate.text) &&
        !containsForbiddenTelemetry(candidate.newClaim)
      ) {
        return {
          object: candidate,
          modelFamily: link.modelFamily,
          latencyMs: Date.now() - started,
        }
      }
    } catch {
      // Try next link in free chain
    } finally {
      clearTimeout(timer)
    }
  }

  return { object: null, latencyMs: Date.now() - started }
}

function composeFallbackLeadReply(
  planet: CouncilPlanet,
  question: string,
  telemetry: YearOverYearTelemetry,
  yearsAgo: number
): { text: string; newClaim: string } {
  const d = buildSolarReturnPlanetDossier(planet, telemetry, yearsAgo)
  const topicHint = question.trim().replace(/\?+$/, '')
  const shiftSentence = d.signChanged
    ? `Looking at "${topicHint}", remember that across ${d.cycleHorizon} I moved from ${d.returnSign} (${d.returnSignMeaning}) into today’s ${d.referenceSign} (${d.referenceSignMeaning}).`
    : `Regarding "${topicHint}", I hold continuous ground in ${d.returnSign} across ${d.cycleHorizon}, keeping ${d.returnSignMeaning} at the center of the table.`
  const lunarLine =
    planet === 'Moon' && d.returnLunarPhase && d.referenceLunarPhase
      ? ` The shift from a ${d.returnLunarPhase} return tide to today’s ${d.referenceLunarPhase} rhythm alters how quickly feelings surface.`
      : ''
  const crossLine = d.aspectSummary.crossProse
    ? ` Across the two charts, ${d.aspectSummary.crossProse}.`
    : ''

  const text = `${shiftSentence} Seated ${d.returnThreshold}, ${d.returnDignityTone}.${lunarLine} In the return sky, ${d.aspectSummary.returnProse}.${crossLine} ${d.motionDelta}. Rather than forcing an overnight verdict, ${d.referencePractice}.`
  const newClaim = `${planet} shifting between ${d.returnSign} and ${d.referenceSign} turns ${d.returnThemes[0]} into a concrete present-day practice.`
  return { text, newClaim }
}

function composeFallbackCounterpartReply(
  counterpart: CouncilPlanet,
  leadPlanet: CouncilPlanet,
  leadClaim: string,
  telemetry: YearOverYearTelemetry,
  yearsAgo: number
): { text: string; newClaim: string } {
  const d = buildSolarReturnPlanetDossier(counterpart, telemetry, yearsAgo)
  const isTension = PLANETARY_VOICES[counterpart].tensionWith.includes(leadPlanet)
  const opener = isTension
    ? `I answer ${leadPlanet} directly, because ${d.contests.toLowerCase()}`
    : `Building on ${leadPlanet}’s observation, I view the same ${d.cycleHorizon} arc through ${d.planetFunction}.`
  const seatShift = d.signChanged
    ? `My own passage from ${d.returnSign} into ${d.referenceSign} shifts the stakes from ${d.returnThemes[0]} toward ${d.referenceThemes[0]}.`
    : `Holding ${d.returnSign} in both skies, I keep pressing on ${d.returnThemes[0]} and ${d.returnThemes[1]}.`
  const text = `${opener} Seated ${d.returnThreshold}, ${seatShift} Notice that ${d.aspectSummary.returnProse}, which complicates any easy answer to "${leadClaim.slice(0, 100)}". ${d.motionDelta}. Ground the next step when you ${d.referencePractice}.`
  const newClaim = `${counterpart} in ${d.returnSign} reframes ${leadPlanet}’s reading through ${d.referenceSign} ${d.referenceThemes[0]}.`
  return { text, newClaim }
}

function composeFallbackGregoryReply(
  question: string,
  leadPlanet: CouncilPlanet,
  leadClaim: string,
  counterpart: CouncilPlanet,
  counterpartClaim: string,
  telemetry: YearOverYearTelemetry,
  yearsAgo: number
): { text: string; newClaim: string } {
  const returnYear = new Date(telemetry.returnSky.iso).getUTCFullYear()
  const refYear = new Date(telemetry.referenceSky.iso).getUTCFullYear()
  const horizon = describeCycleHorizon(yearsAgo, returnYear, refYear)
  const solarSign = telemetry.solarAlignment.sign
  const text = `Stepping back to hold both testimonies together for your question: ${leadPlanet} underscored that ${leadClaim.replace(/\.$/, '').toLowerCase()}, while ${counterpart} countered that ${counterpartClaim.replace(/\.$/, '').toLowerCase()}. Across ${horizon}, this ${solarSign} alignment asks you neither to repeat ${returnYear} out of habit nor to discard what it taught you. Take one reversible action this week in ${refYear} that tests both viewpoints against lived experience rather than waiting for certainty.`
  const newClaim = `Holding ${leadPlanet} and ${counterpart} in dialogue across ${horizon} turns your ${solarSign} question into a deliberate next step.`
  return { text, newClaim }
}

export async function answerSolarReturnQuestion(params: {
  telemetry: YearOverYearTelemetry
  yearsAgo: number
  question: string
  targetDelegate?: CouncilSpeakerKey
  recentTurns?: RecentSolarChatTurn[]
  deadlineMs?: number
}): Promise<SolarReturnCouncilTurn[]> {
  const { telemetry, yearsAgo, question, targetDelegate, recentTurns = [] } = params
  const deadline = params.deadlineMs ?? Date.now() + 30_000
  const questionId = randomUUID()
  const returnYear = new Date(telemetry.returnSky.iso).getUTCFullYear()
  const refYear = new Date(telemetry.referenceSky.iso).getUTCFullYear()
  const horizon = describeCycleHorizon(yearsAgo, returnYear, refYear)

  const leadPlanet = inferLeadDelegate(question, telemetry, targetDelegate)
  const counterpartPlanet = pickCounterpartDelegate(leadPlanet, telemetry)
  const hasFreeProvider = buildFreeChatChain().length > 0
  const composePersona = hasFreeProvider
    ? (await import('./council-persona')).composeCouncilPersona
    : null

  const resultTurns: SolarReturnCouncilTurn[] = []

  // Turn 0: Lead Planet
  {
    const key = leadPlanet.toLowerCase() as CouncilSpeakerKey
    const dossier = buildSolarReturnPlanetDossier(leadPlanet, telemetry, yearsAgo)
    const placementContext = buildPlacementContextMeta(leadPlanet, telemetry)
    const retPos = telemetry.returnSky.positions[leadPlanet]
    let gen: Awaited<ReturnType<typeof generateChatObjectWithFreeChain>> = {
      object: null,
      latencyMs: 0,
    }
    if (composePersona) {
      const systemPrompt = composePersona(key, {
        placement: {
          sign: retPos.sign,
          degree: retPos.degree,
          dignity: (retPos.dignity || 'peregrine').toLowerCase(),
          retrograde: retPos.retrograde,
          speed: retPos.speed,
        },
        theme: question,
      })
      const prompt = JSON.stringify({
        role: 'lead-responder',
        cycleHorizon: horizon,
        solarSign: telemetry.solarAlignment.sign,
        userQuestion: question,
        dualSkyDossier: dossier,
        recentConversation: recentTurns.slice(-3).map(t => ({ speaker: t.speakerName, claim: t.newClaim })),
        instruction:
          'Answer the seeker question directly from your return-sky and current-sky placements, aspects, and motion. Never output raw degrees, percent signs, or raw dignity terms.',
      })
      const remaining = Math.max(0, deadline - Date.now() - 8_000)
      gen = await generateChatObjectWithFreeChain(systemPrompt, prompt, remaining)
    }
    const fallback = composeFallbackLeadReply(leadPlanet, question, telemetry, yearsAgo)
    resultTurns.push({
      id: `${questionId}:0`,
      speakerKey: key,
      speakerName: leadPlanet,
      role: 'planetary-reading',
      text: gen.object?.text.trim() || fallback.text,
      newClaim: gen.object?.newClaim.trim() || fallback.newClaim,
      speechAct: 'support',
      usedEvidenceIds: [`placement-${key}`, 'solar-alignment'],
      coverageIds: [`placement-${key}`],
      provenance: gen.object
        ? { source: 'model', modelFamily: gen.modelFamily, latencyMs: gen.latencyMs }
        : { source: 'grounded_briefing' },
      placementContext,
    })
  }

  // Turn 1: Counterpart / Aspect Planet
  {
    const key = counterpartPlanet.toLowerCase() as CouncilSpeakerKey
    const dossier = buildSolarReturnPlanetDossier(counterpartPlanet, telemetry, yearsAgo)
    const placementContext = buildPlacementContextMeta(counterpartPlanet, telemetry)
    const retPos = telemetry.returnSky.positions[counterpartPlanet]
    const leadTurn = resultTurns[0]
    let gen: Awaited<ReturnType<typeof generateChatObjectWithFreeChain>> = {
      object: null,
      latencyMs: 0,
    }
    if (composePersona) {
      const systemPrompt = composePersona(key, {
        placement: {
          sign: retPos.sign,
          degree: retPos.degree,
          dignity: (retPos.dignity || 'peregrine').toLowerCase(),
          retrograde: retPos.retrograde,
          speed: retPos.speed,
        },
        theme: `${question} ${leadTurn.newClaim}`,
      })
      const prompt = JSON.stringify({
        role: 'aspect-counterpart',
        cycleHorizon: horizon,
        userQuestion: question,
        respondingTo: {
          speaker: leadTurn.speakerName,
          claim: leadTurn.newClaim,
          excerpt: leadTurn.text.slice(0, 260),
        },
        dualSkyDossier: dossier,
        instruction: `Respond directly to ${leadTurn.speakerName} by name regarding the seeker's question, contrasting or qualifying their claim from your own return-to-current placement. No raw degrees, percent signs, or raw dignity terms.`,
      })
      const remaining = Math.max(0, deadline - Date.now() - 4_000)
      gen = await generateChatObjectWithFreeChain(systemPrompt, prompt, remaining)
    }
    const fallback = composeFallbackCounterpartReply(
      counterpartPlanet,
      leadPlanet,
      leadTurn.newClaim,
      telemetry,
      yearsAgo
    )
    resultTurns.push({
      id: `${questionId}:1`,
      speakerKey: key,
      speakerName: counterpartPlanet,
      role: 'planetary-reading',
      text: gen.object?.text.trim() || fallback.text,
      newClaim: gen.object?.newClaim.trim() || fallback.newClaim,
      speechAct: PLANETARY_VOICES[counterpartPlanet].tensionWith.includes(leadPlanet)
        ? 'challenge'
        : 'qualify',
      usedEvidenceIds: [`placement-${key}`, `placement-${leadTurn.speakerKey}`],
      coverageIds: [`placement-${key}`],
      targetTurnId: leadTurn.id,
      provenance: gen.object
        ? { source: 'model', modelFamily: gen.modelFamily, latencyMs: gen.latencyMs }
        : { source: 'grounded_briefing' },
      placementContext,
    })
  }

  // Turn 2: Gregory Host Synthesis
  {
    const leadTurn = resultTurns[0]
    const counterTurn = resultTurns[1]
    let gen: Awaited<ReturnType<typeof generateChatObjectWithFreeChain>> = {
      object: null,
      latencyMs: 0,
    }
    if (composePersona) {
      const systemPrompt = composePersona('gregory', {
        theme: `${question} ${leadTurn.newClaim} ${counterTurn.newClaim}`,
      })
      const prompt = JSON.stringify({
        role: 'closing',
        cycleHorizon: horizon,
        solarSign: telemetry.solarAlignment.sign,
        userQuestion: question,
        delegateExchange: [
          { speaker: leadTurn.speakerName, claim: leadTurn.newClaim },
          { speaker: counterTurn.speakerName, claim: counterTurn.newClaim },
        ],
        shiftedRulers: telemetry.shiftedRulers.filter(r => r.shifted),
        instruction:
          'Synthesize both planetary delegates by name in plain human terms, honor the seeker question, and offer one concrete grounded choice. Never include raw degrees, percent signs, or raw dignity jargon.',
      })
      const remaining = Math.max(0, deadline - Date.now())
      gen = await generateChatObjectWithFreeChain(systemPrompt, prompt, remaining)
    }
    const fallback = composeFallbackGregoryReply(
      question,
      leadPlanet,
      leadTurn.newClaim,
      counterpartPlanet,
      counterTurn.newClaim,
      telemetry,
      yearsAgo
    )
    resultTurns.push({
      id: `${questionId}:2`,
      speakerKey: 'gregory',
      speakerName: 'Gregory Castro',
      role: 'closing',
      text: gen.object?.text.trim() || fallback.text,
      newClaim: gen.object?.newClaim.trim() || fallback.newClaim,
      speechAct: 'synthesize',
      usedEvidenceIds: ['closing-synthesis', `placement-${leadTurn.speakerKey}`],
      coverageIds: ['closing-synthesis'],
      targetTurnId: counterTurn.id,
      provenance: gen.object
        ? { source: 'model', modelFamily: gen.modelFamily, latencyMs: gen.latencyMs }
        : { source: 'grounded_briefing' },
    })
  }

  return resultTurns
}
