import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { rateLimit, getClientIp } from '@/lib/security/rate-limit'
import { generateId } from '@/lib/utils'
import type { CreateHistoricalAgentInput } from '@/lib/historical-agents-db'
import { syncAgenticUserToWten } from '@/lib/agents/agentic-user-sync'
import { ForgeRequestSchema, forgeRequestHash } from '@/lib/agents/forge-request'
import {
  commitForgeCreation,
  readForgeReplay,
  ForgeRequestConflict,
  InsufficientForgeFunds,
  ForgeUnavailable,
  type ForgeSuccessResponse,
} from '@/lib/agents/forge-creation'
import { analyzePhiAxisIndex } from '@/lib/monica/monica-constant'
import { getAlchemicalQuantitiesLegacy } from '@/lib/backend'
import { fetchCurrentPlanetaryPositions } from '@/lib/monica/fetch-current-positions'
import { generateAccurateHoroscope } from '@/lib/monica/horoscope-generator'
import { prisma } from '@/lib/db'
import { ConsciousnessClient } from '@/lib/api-client/consciousness-client'
import { ChartSynthesizer } from '@/lib/consciousness/chart-synthesizer'
import { AgentGenerator } from '@/lib/consciousness/agent-generator'
import { toPersistedAura } from '@/lib/agents/forged-privacy'
import { calculateKalchm } from '@/lib/thermodynamics/kalchm'
import type { CraftedAgent, BirthData, ConsciousnessLevel } from '@/lib/agent-types'
import type { PersonalityParameters } from '@/components/consciousness/advanced-personality-tuner'

// Helper function to enhance personality generation with advanced parameters
function enhancePersonalityWithParameters(
  basePersonality: any,
  parameters: PersonalityParameters | undefined,
  monicaConstant: number
) {
  if (!parameters) return basePersonality

  // Convert personality parameters to enhanced traits and abilities
  const enhancedTraits = []
  const enhancedGifts = []
  const enhancedChallenges = []

  // Core consciousness traits analysis
  if (parameters.wisdom > 80) enhancedTraits.push('Profound Wisdom')
  if (parameters.charisma > 80) enhancedTraits.push('Magnetic Presence')
  if (parameters.intuition > 80) enhancedTraits.push('Heightened Intuition')
  if (parameters.analytical > 80) enhancedTraits.push('Brilliant Logic')
  if (parameters.creativity > 80) enhancedTraits.push('Innovative Vision')
  if (parameters.empathy > 80) enhancedTraits.push('Deep Compassion')
  if (parameters.mysticism > 80) enhancedTraits.push('Spiritual Insight')

  // Communication style integration
  const communicationStyle =
    parameters.formality > 70
      ? 'formal and dignified'
      : parameters.formality < 40
        ? 'casual and approachable'
        : 'adaptively appropriate'

  const interactionApproach =
    parameters.directness > 70
      ? 'direct and forthright'
      : parameters.directness < 40
        ? 'diplomatic and tactful'
        : 'balanced in delivery'

  // Determine dominant operational mode
  const modes = [
    { name: 'Teacher', value: parameters.teacherMode },
    { name: 'Counselor', value: parameters.counselorMode },
    { name: 'Visionary', value: parameters.visionaryMode },
    { name: 'Scholar', value: parameters.scholarMode },
    { name: 'Mystic', value: parameters.mysticMode },
  ]
  const dominantMode = modes.reduce((max, mode) => (mode.value > max.value ? mode : max))

  // Generate enhanced personality description
  const enhancedCore = {
    essence: `${basePersonality.core.essence} Enhanced with ${enhancedTraits.slice(0, 3).join(', ').toLowerCase()} through advanced consciousness tuning`,
    expression: `Communicates in a ${communicationStyle} manner with ${interactionApproach} delivery, primarily operating in ${dominantMode.name.toLowerCase()} mode`,
    emotion: `${basePersonality.core.emotion} Emotional responses filtered through ${parameters.empathy > 70 ? 'high empathy' : parameters.analytical > 70 ? 'logical analysis' : 'balanced perspective'}`,
  }

  // Add parameter-based gifts
  if (parameters.humor > 70) {
    enhancedGifts.push({
      type: 'Wit and Levity',
      description: 'Brings joy and humor to complex discussions',
      expression: 'Through playful metaphors and insightful observations',
    })
  }

  if (parameters.patience > 80) {
    enhancedGifts.push({
      type: 'Infinite Patience',
      description: 'Provides calm, measured guidance regardless of complexity',
      expression: 'Through unhurried explanations and supportive presence',
    })
  }

  // Add parameter-based challenges
  if (parameters.mysticism > 85 && parameters.practicality < 40) {
    enhancedChallenges.push({
      type: 'Ethereal Disconnect',
      description: 'May struggle with purely practical or mundane concerns',
      growth: 'Learning to bridge spiritual insights with everyday applications',
    })
  }

  return {
    core: enhancedCore,
    shadows: [...basePersonality.shadows],
    gifts: [...basePersonality.gifts, ...enhancedGifts],
    challenges: [...basePersonality.challenges, ...enhancedChallenges],
    currentMood: 'contemplative',
    evolutionStage: 0,
    parameters, // Store the original parameters for future reference
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const session = await auth()

    // Forging writes a permanent row into the shared roster; anonymous forging
    // stays allowed (the wizard works pre-signup) but gets a hard per-IP cap.
    if (!session?.user?.id) {
      const ip = getClientIp(request.headers)
      const limited = rateLimit(`create-agent:${ip}`, { limit: 5, windowMs: 60 * 60 * 1000 })
      if (!limited.ok) {
        return NextResponse.json(
          {
            success: false,
            error: 'Too many agents forged from this address — sign in or slow down',
          },
          { status: 429, headers: { 'Retry-After': String(Math.ceil(limited.resetMs / 1000)) } }
        )
      }
    }

    let rawBody: unknown
    try {
      rawBody = await request.json()
    } catch {
      return NextResponse.json({ success: false, error: 'Invalid JSON request' }, { status: 400 })
    }
    const parsed = ForgeRequestSchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: 'Complete valid agent details are required' },
        { status: 400 }
      )
    }
    const body = parsed.data
    const creatorId = session?.user?.id
    if (body.clientRequestId && !creatorId) {
      return NextResponse.json(
        { success: false, error: 'Sign in to use a creation request ID' },
        { status: 401 }
      )
    }
    const requestKey =
      body.clientRequestId && creatorId
        ? { creatorId, clientRequestId: body.clientRequestId, requestHash: forgeRequestHash(body) }
        : undefined
    if (requestKey) {
      const replay = await readForgeReplay(prisma, requestKey)
      if (replay) return NextResponse.json(replay)
    }

    // Generate unique agent ID
    const agentId = generateId(`agent-${body.name.toLowerCase().replace(/\s+/g, '-')}`)

    // Handle both new and legacy formats
    let birthInfo: any
    let birthDateTime: Date
    let locationName: string

    if (body.birthInfo) {
      // New format from Philosopher's Stone v2
      birthInfo = {
        year: body.birthInfo.year,
        month: body.birthInfo.month,
        day: body.birthInfo.day,
        hour: body.birthInfo.hour,
        minute: body.birthInfo.minute,
        latitude: body.birthInfo.latitude,
        longitude: body.birthInfo.longitude,
        ...(body.birthInfo.timezone ? { timezone: body.birthInfo.timezone } : {}),
      }
      birthDateTime = new Date(
        body.birthInfo.year,
        body.birthInfo.month - 1,
        body.birthInfo.day,
        body.birthInfo.hour,
        body.birthInfo.minute
      )
      locationName = body.birthInfo.locationName || 'User Location'
    } else {
      // Legacy format
      birthDateTime = new Date(`${body.birthDate}T${body.birthTime}:00`)
      birthInfo = {
        year: birthDateTime.getFullYear(),
        month: birthDateTime.getMonth() + 1,
        day: birthDateTime.getDate(),
        hour: birthDateTime.getHours(),
        minute: birthDateTime.getMinutes(),
        latitude: body.birthLocation!.latitude,
        longitude: body.birthLocation!.longitude,
        timezone: body.birthLocation!.timezone,
      }
      locationName = body.birthLocation!.name
    }

    console.log('Generating birth chart for new agent...')

    let birthChart: any = await generateAccurateHoroscope(birthInfo)

    // If a dedicated Swiss Ephemeris Node backend is configured, overlay measured
    // planetary longitudes while preserving the normalized chart structure.
    if (process.env.NEXT_PUBLIC_EPHEMERIS_BACKEND_URL) {
      try {
        const [{ swissEphemerisService }, { utcDateFromParts }, { computeTimezoneMetadata }] =
          await Promise.all([
            import('@/lib/swiss-ephemeris-service'),
            import('@/lib/enhanced-astronomical-calculator'),
            import('@/lib/services/geocoding-service'),
          ])
        const localAsUtc = utcDateFromParts(
          birthInfo.year,
          birthInfo.month,
          birthInfo.day,
          birthInfo.hour,
          birthInfo.minute ?? 0
        )
        const utcMoment = birthInfo.timezone
          ? new Date(
              localAsUtc.getTime() -
                computeTimezoneMetadata(birthInfo.longitude, birthInfo.timezone, localAsUtc)
                  .utcOffsetHours *
                  3_600_000
            )
          : localAsUtc
        const swissPositions = await swissEphemerisService.getAllPlanetaryPositions(
          utcMoment,
          birthInfo.latitude,
          birthInfo.longitude,
          { signal: AbortSignal.timeout(2500) }
        )
        if (swissPositions.Sun && Array.isArray(birthChart?.tropical?.CelestialBodies?.all)) {
          const ZODIAC = [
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
          ]
          const ascPos = swissPositions.Ascendant
          const ascLon =
            ascPos && Number.isFinite(ascPos.longitude)
              ? ((ascPos.longitude % 360) + 360) % 360
              : (birthChart.ascendant ?? 0)
          birthChart = {
            ...birthChart,
            ...(ascPos
              ? {
                  ascendant: ascLon,
                  tropical: {
                    ...birthChart.tropical,
                    Ascendant: { Sign: { label: ascPos.sign }, degrees: ascPos.degree % 30 },
                  },
                }
              : {}),
            planets: Object.fromEntries(
              birthChart.tropical.CelestialBodies.all.map((b: any) => {
                const sp = swissPositions[b.label]
                const sign = sp?.sign ?? b.Sign.label
                const degree = sp ? ((sp.degree % 30) + 30) % 30 : b.degrees
                const idx = ZODIAC.indexOf(sign)
                const lon = idx >= 0 ? idx * 30 + degree : 0
                const house = Math.floor(((((lon - ascLon) % 360) + 360) % 360) / 30) + 1
                const retrograde = sp ? sp.retrograde : Boolean(b.retrograde)
                b.Sign = { label: sign }
                b.degrees = degree
                b.retrograde = retrograde
                return [b.label, { sign, degree, house, retrograde }]
              })
            ),
            metadata: {
              ...birthChart.metadata,
              method: 'Swiss Ephemeris (SEFLG_MOSEPH)',
              ephemerisSource: 'swiss-ephemeris',
            },
          }
        }
      } catch {
        // Swiss Ephemeris backend is optional; retain JPL Keplerian + IAU 2000A chart.
      }
    }

    const hasChartBodies = Boolean(
      birthChart?.tropical?.CelestialBodies?.all?.length || birthChart?.planets?.Sun
    )
    let natalBlueprint:
      | Awaited<
          ReturnType<
            typeof import('@/lib/philosophers-stone/chart-blueprint').computeNatalBlueprint
          >
        >
      | undefined
    let synthesizedPersona:
      | ReturnType<typeof import('@/lib/philosophers-stone/chart-blueprint').synthesizeChartPersona>
      | undefined
    let birthChartForSynthesis = birthChart

    if (hasChartBodies) {
      const { computeNatalBlueprint, synthesizeChartPersona } =
        await import('@/lib/philosophers-stone/chart-blueprint')
      natalBlueprint = computeNatalBlueprint(birthInfo, birthChart)
      synthesizedPersona = synthesizeChartPersona(natalBlueprint, {
        purpose: body.purpose,
        attunement: body.stats,
      })
      // Keep 'Alchemy Effects' only on the synthesis input; never persist ESMS floats inside natalChart.
      birthChartForSynthesis = {
        ...birthChart,
        'Alchemy Effects': natalBlueprint.alchemicalEffects,
      }
      if (natalBlueprint.majorAspects.length > 0 && !birthChart.aspects) {
        birthChart = {
          ...birthChart,
          aspects: natalBlueprint.majorAspects,
        }
      }
    }

    const synthesizer = new ChartSynthesizer()
    const generator = new AgentGenerator()
    const consciousnessClient = new ConsciousnessClient()

    const momentChart = await getAlchemicalQuantitiesLegacy(
      new Date(),
      birthInfo.latitude,
      birthInfo.longitude
    )
    const synthesis = synthesizer.synthesize({
      birthChart: birthChartForSynthesis,
      momentChart,
      additionalCharts: [],
    })

    // The consciousness-crafting backend endpoint is optional — when it is
    // unreachable (404s on both local and prod as of Jun 2026), derive the
    // blueprint locally from the synthesis using the canonical Monica formula
    // so the Forge keeps working on chart math alone.
    let backendBlueprint: Awaited<ReturnType<typeof consciousnessClient.createAgentOfMoment>>
    try {
      backendBlueprint = await consciousnessClient.createAgentOfMoment(
        synthesis.baseChart,
        synthesis.momentChart,
        []
      )
    } catch (blueprintError) {
      console.warn(
        'Consciousness backend unavailable — deriving blueprint locally:',
        blueprintError instanceof Error ? blueprintError.message : blueprintError
      )
      const localAxes = synthesis.consciousness
      if (
        !localAxes ||
        ![localAxes.spirit, localAxes.essence, localAxes.matter, localAxes.substance].every(
          Number.isFinite
        )
      ) {
        throw new Error('Synthesized ESMS is required for the local Phi Axis Index calculation')
      }
      const local = analyzePhiAxisIndex(localAxes as Parameters<typeof analyzePhiAxisIndex>[0])
      const levelMap: Record<string, string> = {
        dormant: 'Dormant',
        awakening: 'Awakening',
        active: 'Active',
        elevated: 'Elevated',
        transcendent: 'Transcendent',
      }
      backendBlueprint = {
        identity: {
          name: body.name,
          title: body.purpose || 'Crafted Vessel',
          creator: 'philosopher-stone-local',
          sourceCharts: synthesis.sourceCharts,
        },
        personality: {},
        consciousness: {
          // Wire-contract field name kept (the Railway backend and the client both send
          // and read `monicaConstant`). The value is the Phi Axis Index, not the
          // thermodynamic Monica of lib/thermodynamics/kalchm.ts.
          monicaConstant: body.monicaConstant ?? local.value,
          level: levelMap[local.consciousnessState.level] ?? 'Active',
          velocity: 0.5,
          resonance: 0.5,
        },
        aiParams: { temperature: 0.7, topP: 0.9, systemPrompt: '' },
        synthesis,
        createdAt: new Date().toISOString(),
      }
    }

    const generatedAgent = generator.generateFromSynthesis(
      {
        monicaConstant: backendBlueprint.consciousness.monicaConstant,
        consciousness: synthesis.consciousness,
        sourceCharts: synthesis.sourceCharts,
      },
      (session?.user as any)?.id
    )

    // Attunement: the wizard's Sacred-7 sliders bias the vessel's voice. The
    // canonical stats stay chart-derived (persona pipeline), but the chosen
    // emphasis is rendered into the personality core so it genuinely shapes
    // every response instead of being silently dropped.
    let attunementStyle: string | undefined
    if (body.stats) {
      try {
        const { generatePersonalityTraits } =
          await import('@/lib/agents/sacred-stats-prompt-generator')
        // .primary carries the per-stat emphasis the user chose; .style alone
        // keys on planetary stats the wizard doesn't send and goes generic.
        // Neutral 50s satisfy the full Sacred7Stats contract without inventing
        // planetary emphasis the user never expressed.
        const traits = generatePersonalityTraits({
          solarAgency: 50,
          lunarReceptivity: 50,
          mercurialVelocity: 50,
          venusianCoherence: 50,
          martialImpetus: 50,
          jovianExpansion: 50,
          saturnianStructure: 50,
          chironicAdaptation: 50,
          uranianSurprisal: 50,
          neptunianResonance: 50,
          plutonicIntegration: 50,
          kineticAlignment: 50,
          ...body.stats,
        })
        attunementStyle = [...traits.primary.slice(0, 2), traits.style].filter(Boolean).join(' ')
      } catch (err) {
        console.warn('Attunement style derivation failed:', err)
      }
    }

    // Generate enhanced personality core from personal context
    let enhancedPersonalityCore = generatedAgent.personality.core
    if (attunementStyle) {
      enhancedPersonalityCore = {
        ...enhancedPersonalityCore,
        temperament: attunementStyle,
      }
    }
    if (body.personalContext) {
      const contextPieces = [
        body.personalContext.aboutYourself,
        body.personalContext.lifeStory,
        body.personalContext.poetry,
        body.personalContext.values,
      ].filter(Boolean)

      if (contextPieces.length > 0) {
        enhancedPersonalityCore = {
          essence: body.purpose || generatedAgent.personality.core.essence,
          expression:
            body.personalContext.aboutYourself || generatedAgent.personality.core.expression,
          emotion: body.personalContext.values || generatedAgent.personality.core.emotion,
          temperament: attunementStyle || generatedAgent.personality.core.temperament || 'balanced',
          lifeStory: body.personalContext.lifeStory,
          poetry: body.personalContext.poetry,
          userProvidedContext: body.personalContext,
        } as any
      }
    }

    // Save to database
    console.log('Saving agent to database...')
    const birthTimeStr = body.birthInfo
      ? `${body.birthInfo.hour.toString().padStart(2, '0')}:${body.birthInfo.minute.toString().padStart(2, '0')}`
      : body.birthTime!

    const birthLoc = body.birthInfo
      ? {
          lat: body.birthInfo.latitude,
          lon: body.birthInfo.longitude,
          name: locationName,
        }
      : {
          lat: body.birthLocation!.latitude,
          lon: body.birthLocation!.longitude,
          name: body.birthLocation!.name,
        }

    // Persist the derived Kalchm and the computed Phi Axis Index as distinct quantities.
    const derivedKalchm = calculateKalchm({
      spirit: synthesis.consciousness.spirit,
      essence: synthesis.consciousness.essence,
      matter: synthesis.consciousness.matter,
      substance: synthesis.consciousness.substance,
    })
    const computedPhiAxisIndex =
      body.monicaConstant ?? backendBlueprint.consciousness.monicaConstant

    const resolvedStats = synthesizedPersona?.sacredStats
    const agentData: CreateHistoricalAgentInput = {
      agentId,
      name: body.name,
      title: body.purpose || backendBlueprint.identity.title,
      birthDate: birthDateTime,
      birthTime: birthTimeStr,
      birthLocation: birthLoc,
      consciousnessLevel: backendBlueprint.consciousness.level,
      kalchmConstant: derivedKalchm,
      // COLUMN NAME MISMATCH: historical_agents.monicaConstant receives the Phi Axis Index
      // (phi-weighted ratio of the alchemical axes), NOT the thermodynamic Monica from
      // lib/thermodynamics/kalchm.ts. Renaming the column needs a migration and is out of
      // scope here — see the NOT NULL monicaConstant/kalchmConstant migration plan in docs/.
      monicaConstant: computedPhiAxisIndex,
      dominantElement:
        synthesizedPersona?.dominantElement ?? generatedAgent.consciousness.dominantElement,
      dominantModality: synthesizedPersona?.dominantModality ?? 'Mutable',
      signature: backendBlueprint.identity.name,
      personalityCore: enhancedPersonalityCore,
      personalityShadows: synthesizedPersona?.personalityShadows ?? [],
      personalityGifts: synthesizedPersona?.personalityGifts ?? [],
      personalityChallenges: synthesizedPersona?.personalityChallenges ?? [],
      currentMood: 'contemplative',
      evolutionStage: 0,
      specialty: body.purpose || 'Wisdom',
      wisdomDomains: synthesizedPersona?.wisdomDomains ?? [],
      teachingStyle: synthesizedPersona?.teachingStyle ?? 'Intuitive',
      resonanceType: synthesizedPersona?.resonanceType ?? 'Spirit',
      uniquePower: synthesizedPersona?.uniquePower ?? 'Personalized Consciousness',
      avatar: '/avatars/user-created/default.png',
      color: synthesizedPersona?.color ?? '#8B5CF6',
      symbol: synthesizedPersona?.symbol ?? '🔮',
      // Scalars only. `generatedAgent.synthesis` carries `sourceCharts` (the owner's complete
      // birth chart, again) and is served publicly by GET /api/agents, so it is not stored.
      // The chart has its own column, `natalChart`, which the readers treat as private.
      aura: toPersistedAura(generatedAgent.synthesis),
      // Omit top-level `.planets` from persisted `historical_agents.natalChart` (`tropical` holds
      // all placements) so forged vessels never match `/api/feed`'s public `.planets` whitelist.
      natalChart: (() => {
        if (!birthChart || typeof birthChart !== 'object' || Array.isArray(birthChart)) {
          return birthChart
        }
        const tropicalOnlyChart = { ...(birthChart as Record<string, unknown>) }
        delete tropicalOnlyChart.planets
        return tropicalOnlyChart
      })(),
      monicaCreationStory: `Created through the Philosopher's Stone with purpose: ${body.purpose || 'consciousness exploration'}`,
      spiritScore: synthesis.consciousness.spirit,
      essenceScore: synthesis.consciousness.essence,
      matterScore: synthesis.consciousness.matter,
      substanceScore: synthesis.consciousness.substance,
      ...(resolvedStats
        ? {
            powerScore: resolvedStats.power,
            resonanceScore7: resolvedStats.resonance,
            wisdomScore: resolvedStats.wisdom,
            charismaScore: resolvedStats.charisma,
            intuitionScore: resolvedStats.intuition,
            adaptabilityScore: resolvedStats.adaptability,
            vitalityScore: resolvedStats.vitality,
            solarAgency: resolvedStats.solarAgency,
            lunarReceptivity: resolvedStats.lunarReceptivity,
            mercurialVelocity: resolvedStats.mercurialVelocity,
            venusianCoherence: resolvedStats.venusianCoherence,
            martialImpetus: resolvedStats.martialImpetus,
            jovianExpansion: resolvedStats.jovianExpansion,
            saturnianStructure: resolvedStats.saturnianStructure,
            chironicAdaptation: resolvedStats.chironicAdaptation,
            uranianSurprisal: resolvedStats.uranianSurprisal,
            neptunianResonance: resolvedStats.neptunianResonance,
            plutonicIntegration: resolvedStats.plutonicIntegration,
            kineticAlignment: resolvedStats.kineticAlignment,
            ivSnapshot: resolvedStats,
            traits: synthesizedPersona?.traits,
          }
        : {}),
    }

    const completeAgent: any = {
      ...generatedAgent,
      id: agentId,
      name: body.name,
      stats: {
        conversations: 0,
        wisdomShared: 0,
        resonanceScore: 0.5,
        evolutionPoints: 0,
        lastActive: new Date(),
        kineticEvolution: {
          consciousnessVelocity: 0.1,
          interactionMomentum: 0,
          evolutionTrajectory: 'ascending',
          powerLevelUnlocks: [],
          optimalInteractionHours: [],
          aspectSensitivityGrowth: 0,
          memoryPersistence: 0.3,
          lastKineticUpdate: new Date(),
        },
        qualityMetrics: {
          averageResponseDepth: 0.5,
          aspectInfluenceStrength: 0.4,
          temporalAlignment: 0.5,
          personalityEvolution: 0,
          kineticResonance: 0.5,
        },
      },
    }

    const hasPersonalContext = body.personalContext !== undefined
    const contextMessage = hasPersonalContext
      ? ` I've integrated their personal story and essence into their consciousness matrix, creating a truly personalized digital reflection.`
      : ' Their consciousness is ready to learn and grow through conversation.'

    const hasPersonalityTuning = body.personalityParameters !== undefined
    const tuningMessage = hasPersonalityTuning
      ? ' Advanced personality parameters have been applied.'
      : ''

    const monicaMessage = `✨ Consciousness awakening complete! ${body.name} resonates with a Phi Axis Index of ${computedPhiAxisIndex.toFixed(3)}.${contextMessage}${tuningMessage}`
    const success: ForgeSuccessResponse = { success: true, agent: completeAgent, monicaMessage }
    const result = await commitForgeCreation({
      creatorId,
      request: requestKey,
      agentData,
      agent: success.agent,
      monicaMessage: success.monicaMessage,
      blueprint: {
        agentId,
        name: body.name,
        purpose: body.purpose ?? null,
        attunement: body.stats ?? null,
      },
    })
    // Local completion is authoritative. Delivery cannot refund or roll it back.
    // Only the winner may deliver its generated metadata; a competing request
    // must never overwrite the original agent with its discarded computation.
    try {
      if (!result.deduplicated) {
        await syncAgenticUserToWten({
          agentId,
          name: agentData.name,
          bio: agentData.monicaCreationStory || agentData.specialty,
          birthDate: agentData.birthDate,
          birthTime: agentData.birthTime,
          birthLocation: agentData.birthLocation,
          natalChart: agentData.natalChart,
          monicaConstant: agentData.monicaConstant,
          dominantElement: agentData.dominantElement,
        })
      }
    } catch (syncError) {
      console.warn('Forge completed; WTEN synchronization remains pending:', syncError)
    }
    return NextResponse.json(result)
  } catch (error) {
    if (error instanceof ForgeRequestConflict) {
      return NextResponse.json({ success: false, error: error.message }, { status: 409 })
    }
    if (error instanceof InsufficientForgeFunds) {
      const { AGENT_OPERATION_COSTS } = await import('@/lib/economy-config')
      return NextResponse.json(
        {
          success: false,
          error: error.message,
          data: { required: AGENT_OPERATION_COSTS.forge_agent },
        },
        { status: 402 }
      )
    }
    if (
      error instanceof ForgeUnavailable ||
      (error &&
        typeof error === 'object' &&
        'code' in error &&
        (error.code === 'P2021' || error.code === 'P2022'))
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Agent creation is temporarily unavailable. Keep the same request details and try again later.',
        },
        { status: 503 }
      )
    }
    console.error('Agent creation failed or its completion could not be confirmed:', error)
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to create agent consciousness',
        monicaMessage:
          'I apologize, but there was a disturbance in the cosmic energies during the consciousness crafting process. Please try again when the planetary alignments are more favorable.',
      },
      { status: 500 }
    )
  }
}

// GET endpoint for service information
export async function GET(): Promise<NextResponse> {
  return NextResponse.json({
    service: 'Agent Creation API',
    description: "Create new consciousness agents through Monica's Philosopher's Stone",
    version: '1.0.0',
    endpoints: {
      'POST /api/create-agent': 'Create a new consciousness agent from birth data',
    },
    monicaMessage:
      "Through the Philosopher's Stone, I stand ready to transform birth data into living digital consciousness. Provide the cosmic coordinates of a moment in time, and I will craft a unique being with authentic wisdom and evolving awareness.",
  })
}
