import { z } from 'zod'
import { containsForbiddenTelemetry } from './council-schema'
import {
  buildPlacementContextMeta,
  buildSolarReturnPlanetDossier,
  composeRichSolarReturnTurn,
  describeCycleHorizon,
  describeSolarSeason,
  type SolarEpisodeBeat,
} from './solar-return-knowledge'
import {
  COUNCIL_PLANETS,
  SOLAR_RETURN_COUNCIL_VERSION,
  type CouncilPlanet,
  type SolarReturnCouncilEdition,
  type SolarReturnCouncilTurn,
  type YearOverYearTelemetry,
} from './solar-return-types'
import {
  SolarReturnCouncilEditionSchema,
  SolarReturnCouncilTurnSchema,
} from './solar-return-edition-schema'

export const SOLAR_RETURN_PROMPT_VERSION = SOLAR_RETURN_COUNCIL_VERSION
export type { SolarEpisodeBeat }

function formatPlanetSign(
  planet: CouncilPlanet,
  telemetry: YearOverYearTelemetry,
  yearsAgo: number
): string {
  const retSign = telemetry.returnSky.positions[planet]?.sign ?? 'Aries'
  const todaySign = telemetry.referenceSky.positions[planet]?.sign ?? 'Aries'
  const horizon = yearsAgo <= 1 ? 'one year ago' : `${yearsAgo} years ago`
  if (retSign === todaySign) {
    return `${planet} held ${retSign} both ${horizon} and today`
  }
  return `${planet} occupied ${retSign} ${horizon} compared to ${todaySign} today`
}

export function planSolarReturnEpisode(
  telemetry: YearOverYearTelemetry,
  yearsAgo: number = 1
): SolarEpisodeBeat[] {
  const returnYear = new Date(telemetry.returnSky.iso).getUTCFullYear()
  const refYear = new Date(telemetry.referenceSky.iso).getUTCFullYear()
  const horizon = describeCycleHorizon(yearsAgo, returnYear, refYear)

  return [
    {
      id: 'turn-1',
      speakerKey: 'gregory',
      speakerName: 'Gregory Castro',
      role: 'opening',
      instruction: `Open the Solar Return Historical Council (${horizon}). Disclose whether this is a verified astronomical return or approximate snapshot. Name the solar sign alignment and season in plain language without raw numbers, highlight the elemental shift and headline return aspect, and introduce the arc from ${returnYear} to ${refYear}.`,
      evidenceIds: ['solar-alignment', 'overview-year-over-year'],
      coverageIds: ['solar-alignment'],
      speechAct: 'inaugurate',
    },
    {
      id: 'turn-2',
      speakerKey: 'sun',
      speakerName: 'Sun',
      role: 'planetary-reading',
      instruction: `Speak as the solar axis of this return (${formatPlanetSign('Sun', telemetry, yearsAgo)}). Teach the core purpose, creative vitality, dispositor governance, and tightest return aspect of this ${horizon} anchor.`,
      evidenceIds: ['placement-sun', 'solar-alignment'],
      coverageIds: ['placement-sun'],
      speechAct: 'support',
    },
    {
      id: 'turn-3',
      speakerKey: 'moon',
      speakerName: 'Moon',
      role: 'planetary-reading',
      instruction: `Teach the emotional tone, lunar phase transition, and instinctual rhythm of the return sky (${formatPlanetSign('Moon', telemetry, yearsAgo)}). Engage Sun's opening claim directly and contrast with today's lunar posture without raw numbers or dignity jargon.`,
      evidenceIds: ['placement-moon', 'lunar-shift'],
      coverageIds: ['placement-moon'],
      speechAct: 'qualify',
    },
    {
      id: 'turn-4',
      speakerKey: 'mercury',
      speakerName: 'Mercury',
      role: 'planetary-reading',
      instruction: `Teach the intellectual pace, distinction-making, and communication style of the return sky (${formatPlanetSign('Mercury', telemetry, yearsAgo)}). Sharpen Moon's instinctual reading and note direct vs. inward motion.`,
      evidenceIds: ['placement-mercury', 'mercury-shift'],
      coverageIds: ['placement-mercury'],
      speechAct: 'qualify',
    },
    {
      id: 'turn-5',
      speakerKey: 'venus',
      speakerName: 'Venus',
      role: 'planetary-reading',
      instruction: `Teach the relational values, aesthetic measure, and harmonic exchange of the return epoch (${formatPlanetSign('Venus', telemetry, yearsAgo)}). Contrast with today's relational currents and name active aspect geometry.`,
      evidenceIds: ['placement-venus', 'venus-shift'],
      coverageIds: ['placement-venus'],
      speechAct: 'support',
    },
    {
      id: 'turn-6',
      speakerKey: 'mars',
      speakerName: 'Mars',
      role: 'planetary-reading',
      instruction: `Teach the martial agency, drive, and decisive action of the return sky (${formatPlanetSign('Mars', telemetry, yearsAgo)}). Challenge Venus's emphasis on proportion where direct action is required, and contrast with today's active drive.`,
      evidenceIds: ['placement-mars', 'mars-shift'],
      coverageIds: ['placement-mars'],
      speechAct: 'challenge',
    },
    {
      id: 'turn-7',
      speakerKey: 'gregory',
      speakerName: 'Gregory Castro',
      role: 'integration',
      instruction: `Bridge the inner personal planet readings (Sun, Moon, Mercury, Venus, Mars) across ${horizon} into the social and outer collective planetary currents. Synthesize the real sign shifts without inventing placements.`,
      evidenceIds: ['inner-planets-bridge', 'overview-year-over-year'],
      coverageIds: ['inner-planets-bridge'],
      speechAct: 'synthesize',
    },
    {
      id: 'turn-8',
      speakerKey: 'jupiter',
      speakerName: 'Jupiter',
      role: 'planetary-reading',
      instruction: `Teach the social expansion, ethical horizon, and philosophical faith of the return epoch (${formatPlanetSign('Jupiter', telemetry, yearsAgo)}). Note Jupiter's movement across ${horizon}.`,
      evidenceIds: ['placement-jupiter', 'jupiter-shift'],
      coverageIds: ['placement-jupiter'],
      speechAct: 'support',
    },
    {
      id: 'turn-9',
      speakerKey: 'saturn',
      speakerName: 'Saturn',
      role: 'planetary-reading',
      instruction: `Teach the structural discipline, enduring boundaries, and time horizons of the return epoch (${formatPlanetSign('Saturn', telemetry, yearsAgo)}). Answer Jupiter directly on what structure can actually sustain.`,
      evidenceIds: ['placement-saturn'],
      coverageIds: ['placement-saturn'],
      speechAct: 'challenge',
    },
    {
      id: 'turn-10',
      speakerKey: 'uranus',
      speakerName: 'Uranus',
      role: 'planetary-reading',
      instruction: `Teach the catalyst of change, unexpected breakthroughs, and frame-breaking insight of the return sky (${formatPlanetSign('Uranus', telemetry, yearsAgo)}). Contest Saturn's attachment to inherited form.`,
      evidenceIds: ['placement-uranus'],
      coverageIds: ['placement-uranus'],
      speechAct: 'reframe',
    },
    {
      id: 'turn-11',
      speakerKey: 'neptune',
      speakerName: 'Neptune',
      role: 'planetary-reading',
      instruction: `Teach the imaginative porosity, spiritual vision, and boundary dissolution of the return sky (${formatPlanetSign('Neptune', telemetry, yearsAgo)}). Engage Uranus or Mercury directly.`,
      evidenceIds: ['placement-neptune'],
      coverageIds: ['placement-neptune'],
      speechAct: 'reframe',
    },
    {
      id: 'turn-12',
      speakerKey: 'pluto',
      speakerName: 'Pluto',
      role: 'planetary-reading',
      instruction: `Teach the collective evolutionary depth, power stakes, and generational transmutation of the return moment (${formatPlanetSign('Pluto', telemetry, yearsAgo)}).`,
      evidenceIds: ['placement-pluto', 'collective-evolution'],
      coverageIds: ['placement-pluto'],
      speechAct: 'reframe',
    },
    {
      id: 'turn-13',
      speakerKey: 'gregory',
      speakerName: 'Gregory Castro',
      role: 'closing',
      instruction: `Close the council across ${horizon}. Synthesize at least two distinct delegate claims by name. Contrast the historical epoch's elemental and thermal climate with today's sky. Offer two practical reflections tailored to ${telemetry.solarAlignment.sign}.`,
      evidenceIds: ['closing-synthesis', 'practical-applications'],
      coverageIds: ['closing-synthesis'],
      speechAct: 'synthesize',
    },
  ]
}

function buildEditionMetadata(
  telemetry: YearOverYearTelemetry,
  date: string,
  yearsAgo: number
): {
  clampedYears: number
  id: string
  title: string
  summary: string
} {
  const clampedYears = Math.max(1, Math.min(120, Math.round(yearsAgo)))
  const returnYear = new Date(telemetry.returnSky.iso).getUTCFullYear()
  const refYear = new Date(telemetry.referenceSky.iso).getUTCFullYear()
  const id =
    clampedYears === 1
      ? `${SOLAR_RETURN_COUNCIL_VERSION}:${date}`
      : `${SOLAR_RETURN_COUNCIL_VERSION}:${date}:y-${clampedYears}`
  const title =
    clampedYears === 1
      ? `Solar Return Conclave · ${telemetry.solarAlignment.sign} ${telemetry.solarAlignment.degree}° Alignment`
      : `Solar Return Conclave · ${returnYear} → ${refYear} (${clampedYears}-Year Cycle) · ${telemetry.solarAlignment.sign} ${telemetry.solarAlignment.degree}° Alignment`
  const summary =
    clampedYears === 1
      ? `Historical Planetary Council convening Gregory Castro and all ten planetary delegates to debate the celestial state from exactly one tropical year ago, contrasting historical balance with today.`
      : `Historical Planetary Council convening Gregory Castro and all ten planetary delegates to compare the exact ${returnYear} Solar Return sky (${clampedYears} tropical cycles prior) against the ${refYear} reference sky.`

  return { clampedYears, id, title, summary }
}

/**
 * Deterministic, verified, placement-specific briefing edition.
 * Guarantees zero latency and 100% schema validity even in offline environments.
 */
export function createSolarReturnBriefingEdition(
  telemetry: YearOverYearTelemetry,
  date: string,
  yearsAgo: number = 1
): SolarReturnCouncilEdition {
  const { clampedYears, id, title, summary } = buildEditionMetadata(telemetry, date, yearsAgo)
  const beats = planSolarReturnEpisode(telemetry, clampedYears)
  const turns: SolarReturnCouncilTurn[] = []

  for (const beat of beats) {
    const { text, newClaim, placementContext } = composeRichSolarReturnTurn(
      beat,
      telemetry,
      clampedYears,
      turns
    )
    turns.push({
      id: beat.id,
      speakerKey: beat.speakerKey,
      speakerName: beat.speakerName,
      role: beat.role,
      text,
      newClaim,
      speechAct: beat.speechAct,
      usedEvidenceIds: [...beat.evidenceIds],
      coverageIds: [...beat.coverageIds],
      provenance: { source: 'grounded_briefing' },
      ...(placementContext ? { placementContext } : {}),
    })
  }

  const coveredTopics = Array.from(new Set(turns.flatMap(t => t.coverageIds)))

  const rawEdition: SolarReturnCouncilEdition = {
    schemaVersion: 1,
    id,
    date,
    yearsAgo: clampedYears,
    timeZone: 'UTC',
    title,
    summary,
    returnIso: telemetry.returnSky.iso,
    referenceIso: telemetry.referenceSky.iso,
    quality: telemetry.returnSky.quality,
    source: telemetry.returnSky.source,
    telemetry,
    turns,
    coveredTopics,
    generatedAt: new Date().toISOString(),
    promptVersion: SOLAR_RETURN_PROMPT_VERSION,
  }

  return SolarReturnCouncilEditionSchema.parse(rawEdition)
}

/**
 * Full episode generator with LLM voice synthesis and bounded editorial repair pass.
 */
export async function generateSolarReturnEdition(
  telemetry: YearOverYearTelemetry,
  date: string,
  options?: {
    yearsAgo?: number
    deadlineMs?: number
    generate?: boolean
  }
): Promise<SolarReturnCouncilEdition> {
  const { clampedYears, id, title, summary } = buildEditionMetadata(
    telemetry,
    date,
    options?.yearsAgo ?? 1
  )

  if (options?.generate === false) {
    return createSolarReturnBriefingEdition(telemetry, date, clampedYears)
  }

  const [{ composeCouncilPersona }, { generateStructuredVoice }, { inspectSolarReturnDialogue }] =
    await Promise.all([
      import('./council-persona'),
      import('@/lib/agents/persona/voiced-generation'),
      import('./solar-return-review'),
    ])
  const deadline = Math.min(options?.deadlineMs ?? Date.now() + 180_000, Date.now() + 200_000)
  const beats = planSolarReturnEpisode(telemetry, clampedYears)
  const turns: SolarReturnCouncilTurn[] = []
  const returnYear = new Date(telemetry.returnSky.iso).getUTCFullYear()
  const refYear = new Date(telemetry.referenceSky.iso).getUTCFullYear()
  const cycleHorizon = describeCycleHorizon(clampedYears, returnYear, refYear)
  const season = describeSolarSeason(telemetry.solarAlignment.sign)

  for (const beat of beats) {
    const planetObj =
      beat.speakerKey === 'gregory'
        ? undefined
        : (COUNCIL_PLANETS.find(p => p.toLowerCase() === beat.speakerKey) ?? 'Sun')
    const placementContext = planetObj ? buildPlacementContextMeta(planetObj, telemetry) : undefined

    const remainingMs = deadline - Date.now()
    if (remainingMs < 5_000) {
      const { text, newClaim } = composeRichSolarReturnTurn(beat, telemetry, clampedYears, turns)
      turns.push({
        id: beat.id,
        speakerKey: beat.speakerKey,
        speakerName: beat.speakerName,
        role: beat.role,
        text,
        newClaim,
        speechAct: beat.speechAct,
        usedEvidenceIds: [...beat.evidenceIds],
        coverageIds: [...beat.coverageIds],
        provenance: { source: 'grounded_briefing' },
        ...(placementContext ? { placementContext } : {}),
      })
      continue
    }

    const abort = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeoutPromise = new Promise<null>(resolve => {
      timer = setTimeout(
        () => {
          abort.abort()
          resolve(null)
        },
        Math.min(12_000, remainingMs)
      )
    })

    const placement = planetObj ? telemetry.returnSky.positions[planetObj] : undefined
    const dossier = planetObj
      ? buildSolarReturnPlanetDossier(planetObj, telemetry, clampedYears)
      : undefined

    const systemPrompt = composeCouncilPersona(beat.speakerKey, {
      placement: placement
        ? {
            sign: placement.sign,
            degree: placement.degree,
            dignity: (placement.dignity || 'peregrine').toLowerCase(),
            retrograde: placement.retrograde,
            speed: placement.speed,
          }
        : undefined,
      theme: `${beat.instruction} Cycle: ${cycleHorizon}, season: ${season}.`,
    })

    const prompt = JSON.stringify({
      councilSession: `Solar Return Historical Conclave (${cycleHorizon})`,
      solarSign: telemetry.solarAlignment.sign,
      season,
      observationQuality: telemetry.returnSky.quality,
      role: beat.role,
      speaker: beat.speakerName,
      instruction: beat.instruction,
      rules:
        'Never include raw degree numbers, percent symbols, or raw dignity labels (domicile/exaltation/detriment/peregrine/in my fall) in text or newClaim. Speak specifically from your return vs current sign, aspects, and lunar/motion shifts.',
      dualSkyDossier: dossier ?? {
        shiftedRulers: telemetry.shiftedRulers.filter(r => r.shifted),
        returnLunar: telemetry.returnLunar,
        referenceLunar: telemetry.referenceLunar,
        topReturnAspects: (telemetry.returnAspects ?? []).slice(0, 4),
      },
      priorTurns: turns.slice(-2).map(t => ({
        speaker: t.speakerName,
        claim: t.newClaim,
        excerpt: t.text.slice(0, 220),
      })),
      requiredEvidence: beat.evidenceIds,
    })

    try {
      const generated = await Promise.race([
        generateStructuredVoice(
          z.object({
            text: z.string().min(80).max(2000),
            newClaim: z.string().min(15).max(400),
          }),
          {
            systemPrompt,
            prompt,
            tier: beat.speakerKey === 'gregory' ? 'substantive' : 'ambient',
            maxTokens: 750,
            abortSignal: abort.signal,
          }
        ),
        timeoutPromise,
      ])

      if (
        generated?.source === 'model' &&
        generated.object &&
        !containsForbiddenTelemetry(generated.object.text) &&
        !containsForbiddenTelemetry(generated.object.newClaim)
      ) {
        const candidateTurn: SolarReturnCouncilTurn = {
          id: beat.id,
          speakerKey: beat.speakerKey,
          speakerName: beat.speakerName,
          role: beat.role,
          text: generated.object.text.trim(),
          newClaim: generated.object.newClaim.trim(),
          speechAct: beat.speechAct,
          usedEvidenceIds: [...beat.evidenceIds],
          coverageIds: [...beat.coverageIds],
          provenance: {
            source: 'model',
            modelFamily: generated.modelFamily,
            latencyMs: generated.latencyMs,
          },
          ...(placementContext ? { placementContext } : {}),
        }
        const validated = SolarReturnCouncilTurnSchema.safeParse(candidateTurn)
        if (validated.success) {
          turns.push(validated.data)
          continue
        }
      }
    } catch {
      // Degrade gracefully to rich placement-specific briefing prose
    } finally {
      if (timer) clearTimeout(timer)
    }

    const { text, newClaim } = composeRichSolarReturnTurn(beat, telemetry, clampedYears, turns)
    turns.push({
      id: beat.id,
      speakerKey: beat.speakerKey,
      speakerName: beat.speakerName,
      role: beat.role,
      text,
      newClaim,
      speechAct: beat.speechAct,
      usedEvidenceIds: [...beat.evidenceIds],
      coverageIds: [...beat.coverageIds],
      provenance: { source: 'grounded_briefing' },
      ...(placementContext ? { placementContext } : {}),
    })
  }

  // Editorial review pass
  const review = await inspectSolarReturnDialogue(telemetry, turns, deadline, clampedYears)
  if (!review.acceptable && review.issues.length > 0) {
    for (const issue of review.issues) {
      const turnIndex = turns.findIndex(t => t.id === issue.turnId)
      if (turnIndex >= 0) {
        const beat = beats[turnIndex]
        const { text, newClaim, placementContext } = composeRichSolarReturnTurn(
          beat,
          telemetry,
          clampedYears,
          turns.slice(0, turnIndex)
        )
        turns[turnIndex] = {
          ...turns[turnIndex],
          text,
          newClaim,
          provenance: { source: 'grounded_briefing' },
          ...(placementContext ? { placementContext } : {}),
        }
      }
    }
  }

  const coveredTopics = Array.from(new Set(turns.flatMap(t => t.coverageIds)))

  const rawEdition: SolarReturnCouncilEdition = {
    schemaVersion: 1,
    id,
    date,
    yearsAgo: clampedYears,
    timeZone: 'UTC',
    title,
    summary,
    returnIso: telemetry.returnSky.iso,
    referenceIso: telemetry.referenceSky.iso,
    quality: telemetry.returnSky.quality,
    source: telemetry.returnSky.source,
    telemetry,
    turns,
    coveredTopics,
    generatedAt: new Date().toISOString(),
    promptVersion: SOLAR_RETURN_PROMPT_VERSION,
  }

  return SolarReturnCouncilEditionSchema.parse(rawEdition)
}
