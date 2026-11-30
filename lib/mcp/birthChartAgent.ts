/**
 * @file lib/mcp/birthChartAgent.ts
 *
 * Stateless Custom Birth Chart Agent engine for the Planetary Agents MCP server
 * and Meta Muse custom connectors.
 *
 * Computes real geocentric natal placements, Sacred 7 / PVR OVR ratings, and
 * live Natal-Sky Bi-Wheel transits, returning compact (< 3.5 KB) Voice Packets
 * so Meta Muse's native model speaks in character at $0 server LLM inference cost.
 */

import { rateStats } from '@/lib/agents/rating/ovr-archetype'
import { generatePersonalityTraits } from '@/lib/agents/sacred-stats-prompt-generator'
import {
  computeNatalTransitOverlay,
  normalizePlacements,
  signDegreeToLongitude,
  ZODIAC_ELEMENTS,
} from '@/lib/astrology/natal-transit-overlay'
import {
  calculateAllPlanets,
  ELEMENT_SET_VALID_FROM_YEAR,
  ELEMENT_SET_VALID_TO_YEAR,
} from '@/lib/enhanced-astronomical-calculator'
import { deriveStatsFromChart } from '@/lib/sacred-7-stats'
import { sanitizeSecurityString } from './httpSecurity'
import {
  buildBirthChartSoulMd,
  buildMuseConnectorSetupPrompt,
  decodeBirthChartToken,
  encodeBirthChartToken,
  type CompactBirthChartTokenPayload,
} from './museSoulGenerator'

export interface BirthChartToolEnvelope {
  ok: boolean
  payload: Record<string, unknown>
}

export type ConsultationMode = 'daily_briefing' | 'decision' | 'timing' | 'mentor_council'

interface StoredBirthChart {
  chartId: string
  chartToken: string
  name: string
  birthDate?: string
  birthTime?: string
  birthPlace?: string
  latitude?: number
  longitude?: number
  timeEstimated: boolean
  ascendantEstimated: boolean
  placements: Record<string, { sign: string; degree: number }>
  placementsCompact: Record<string, string>
  bigThree: string
  dominantElement: string
  ovr: number
  archetype: string
  toneRules: string[]
  voiceStyle: string
}

const MAX_CHART_CACHE = 200
const BIRTH_CHART_CACHE = new Map<string, StoredBirthChart>()

const CORE_BODIES = [
  'Sun',
  'Moon',
  'Mercury',
  'Venus',
  'Mars',
  'Jupiter',
  'Saturn',
] as const

const VALID_MODES = new Set<ConsultationMode>([
  'daily_briefing',
  'decision',
  'timing',
  'mentor_council',
])

const ELEMENT_MONICA_SEED: Record<string, number> = {
  Fire: 2.15,
  Air: 1.85,
  Water: 1.55,
  Earth: 1.35,
}

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val)
}

function selfHealingError(params: {
  errorCode: string
  error: string
  remediation: string
  correlationId: string
  details?: Record<string, unknown>
}): BirthChartToolEnvelope {
  return {
    ok: false,
    payload: {
      ok: false,
      errorCode: params.errorCode,
      error: params.error,
      remediation: params.remediation,
      correlationId: params.correlationId,
      ...(params.details ?? {}),
    },
  }
}

function fnv1aHex(input: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i)
    h1 ^= code
    h1 = Math.imul(h1, 0x01000193)
    h2 ^= code + i
    h2 = Math.imul(h2, 0x85ebca6b)
  }
  const partA = (h1 >>> 0).toString(16).padStart(8, '0')
  const partB = (h2 >>> 0).toString(16).padStart(8, '0')
  return `${partA}${partB}`.slice(0, 10)
}

function truncateText(text: string, maxLen = 135): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= maxLen) return clean
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`
}

function parseBirthDate(raw: string): { year: number; month: number; day: number } | null {
  const match = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return null
  const year = Number.parseInt(match[1], 10)
  const month = Number.parseInt(match[2], 10)
  const day = Number.parseInt(match[3], 10)
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const probe = new Date(Date.UTC(year, month - 1, day))
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null
  }
  return { year, month, day }
}

function parseBirthTime(raw: string): { hour: number; minute: number } | null {
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/)
  if (!match) return null
  const hour = Number.parseInt(match[1], 10)
  const minute = Number.parseInt(match[2], 10)
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null
  return { hour, minute }
}

function computeDominantElement(placements: Record<string, { sign: string; degree: number }>): string {
  const counts: Record<string, number> = { Fire: 0, Water: 0, Earth: 0, Air: 0 }
  const weights: Record<string, number> = {
    Sun: 3,
    Moon: 2.5,
    Ascendant: 2.5,
    Mercury: 1.5,
    Venus: 1.5,
    Mars: 1.5,
    Jupiter: 1,
    Saturn: 1,
  }
  for (const [body, pos] of Object.entries(placements)) {
    const el = ZODIAC_ELEMENTS[pos.sign]
    if (el) {
      counts[el] = (counts[el] ?? 0) + (weights[body] ?? 1)
    }
  }
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1])
  return sorted[0]?.[0] ?? 'Fire'
}

function cacheChart(chart: StoredBirthChart): void {
  if (BIRTH_CHART_CACHE.size >= MAX_CHART_CACHE) {
    const oldest = BIRTH_CHART_CACHE.keys().next().value
    if (oldest) BIRTH_CHART_CACHE.delete(oldest)
  }
  BIRTH_CHART_CACHE.set(chart.chartId, chart)
}

function formatPlacementCompact(sign: string, degree: number): string {
  return `${sign} ${(Math.round(degree * 10) / 10).toFixed(1)}°`
}

function buildChartFromTokenPayload(
  token: string,
  payload: CompactBirthChartTokenPayload,
  correlationId: string
): { chart?: StoredBirthChart; error?: BirthChartToolEnvelope } {
  const args: Record<string, unknown> = {
    name: payload.n,
  }
  if (payload.d) args.birthDate = payload.d
  if (payload.t) args.birthTime = payload.t
  if (typeof payload.lat === 'number') args.latitude = payload.lat
  if (typeof payload.lon === 'number') args.longitude = payload.lon
  if (payload.p) {
    const rebuilt: Record<string, { sign: string; degree: number }> = {}
    for (const [body, tuple] of Object.entries(payload.p)) {
      if (Array.isArray(tuple) && typeof tuple[0] === 'string' && typeof tuple[1] === 'number') {
        rebuilt[body] = { sign: tuple[0], degree: tuple[1] }
      }
    }
    args.placements = rebuilt
  }

  return computeAndStoreChart(args, correlationId, token)
}

function computeAndStoreChart(
  args: Record<string, unknown>,
  correlationId: string,
  precomputedToken?: string
): { chart?: StoredBirthChart; error?: BirthChartToolEnvelope } {
  const name = sanitizeSecurityString(args.name, 64) || 'Seeker'
  const birthDateRaw = sanitizeSecurityString(args.birthDate, 24)
  const birthTimeRaw = sanitizeSecurityString(args.birthTime, 16)
  const birthPlace = sanitizeSecurityString(args.birthPlace, 80) || undefined
  const hasLat = typeof args.latitude === 'number' && Number.isFinite(args.latitude)
  const hasLon = typeof args.longitude === 'number' && Number.isFinite(args.longitude)
  const latitude = hasLat ? Math.max(-90, Math.min(90, Number(args.latitude))) : 0
  const longitude = hasLon ? Math.max(-180, Math.min(180, Number(args.longitude))) : 0

  const placementsInput = isRecord(args.placements) ? args.placements : null

  let placements: Record<string, { sign: string; degree: number }> = {}
  let timeEstimated = true
  let ascendantEstimated = true
  let canonicalBirthDate: string | undefined
  let canonicalBirthTime: string | undefined

  if (birthDateRaw) {
    const parsedDate = parseBirthDate(birthDateRaw)
    if (!parsedDate) {
      return {
        error: selfHealingError({
          errorCode: 'INVALID_BIRTH_DATE',
          error: `Invalid birthDate '${birthDateRaw}'. Expected YYYY-MM-DD.`,
          remediation:
            'Provide birthDate in ISO YYYY-MM-DD format between 1800 and 2050 (e.g. "1992-07-14").',
          correlationId,
        }),
      }
    }
    if (
      parsedDate.year < ELEMENT_SET_VALID_FROM_YEAR ||
      parsedDate.year > ELEMENT_SET_VALID_TO_YEAR
    ) {
      return {
        error: selfHealingError({
          errorCode: 'INVALID_BIRTH_DATE',
          error: `birthDate year ${parsedDate.year} is outside the supported ephemeris range (${ELEMENT_SET_VALID_FROM_YEAR}-${ELEMENT_SET_VALID_TO_YEAR}).`,
          remediation: `Supply a birthDate between ${ELEMENT_SET_VALID_FROM_YEAR}-01-01 and ${ELEMENT_SET_VALID_TO_YEAR}-12-31, or provide direct 'placements'.`,
          correlationId,
        }),
      }
    }

    let hour = 12
    let minute = 0
    if (birthTimeRaw) {
      const parsedTime = parseBirthTime(birthTimeRaw)
      if (!parsedTime) {
        return {
          error: selfHealingError({
            errorCode: 'INVALID_BIRTH_TIME',
            error: `Invalid birthTime '${birthTimeRaw}'. Expected HH:MM (24-hour).`,
            remediation: 'Provide birthTime as 24-hour HH:MM (e.g. "08:30") or omit it for noon UTC.',
            correlationId,
          }),
        }
      }
      hour = parsedTime.hour
      minute = parsedTime.minute
      timeEstimated = false
      canonicalBirthTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
    }

    ascendantEstimated = timeEstimated || !hasLat || !hasLon
    canonicalBirthDate = `${parsedDate.year}-${String(parsedDate.month).padStart(2, '0')}-${String(
      parsedDate.day
    ).padStart(2, '0')}`

    const chartResult = calculateAllPlanets({
      year: parsedDate.year,
      month: parsedDate.month,
      day: parsedDate.day,
      hour,
      minute,
      latitude,
      longitude,
    })

    for (const body of CORE_BODIES) {
      const pos = chartResult.planets[body]
      if (pos) {
        placements[body] = {
          sign: pos.sign,
          degree: Math.round(pos.signDegree * 10) / 10,
        }
      }
    }

    if (!ascendantEstimated && chartResult.ascendant) {
      placements.Ascendant = {
        sign: chartResult.ascendant.sign,
        degree: Math.round(chartResult.ascendant.signDegree * 10) / 10,
      }
    }
  } else if (placementsInput) {
    const normalized = normalizePlacements(placementsInput)
    for (const [body, pos] of Object.entries(normalized)) {
      placements[body] = {
        sign: pos.sign,
        degree: Math.round(pos.degree * 10) / 10,
      }
    }
    timeEstimated = false
    ascendantEstimated = !placements.Ascendant
  } else {
    return {
      error: selfHealingError({
        errorCode: 'MISSING_BIRTH_DATA',
        error:
          "Provide 'birthDate' (YYYY-MM-DD), a valid 'chartToken', a cached 'chartId', or direct 'placements'.",
        remediation:
          'Call create_birth_chart_agent with birthDate (e.g. "1992-07-14", optional birthTime/latitude/longitude) or consult_birth_chart_agent with a saved chartToken.',
        correlationId,
      }),
    }
  }

  const placementsCompact: Record<string, string> = {}
  for (const body of [...CORE_BODIES, 'Ascendant'] as const) {
    const pos = placements[body]
    if (pos) {
      placementsCompact[body] = formatPlacementCompact(pos.sign, pos.degree)
    }
  }

  const sun = placements.Sun ?? { sign: 'Aries', degree: 15 }
  const moon = placements.Moon ?? { sign: 'Cancer', degree: 12 }
  const risingPart = placements.Ascendant
    ? `Rising ${placements.Ascendant.sign} ${placements.Ascendant.degree.toFixed(1)}°`
    : 'Rising unknown (time/coords needed)'
  const bigThree = `Sun ${sun.sign} ${sun.degree.toFixed(1)}° · Moon ${moon.sign} ${moon.degree.toFixed(1)}° · ${risingPart}`

  const dominantElement = computeDominantElement(placements)
  const monicaSeed = ELEMENT_MONICA_SEED[dominantElement] ?? 1.65

  const sunLon = signDegreeToLongitude(sun.sign, sun.degree)
  const moonLon = signDegreeToLongitude(moon.sign, moon.degree)
  const mercuryLon = placements.Mercury
    ? signDegreeToLongitude(placements.Mercury.sign, placements.Mercury.degree)
    : sunLon
  const venusLon = placements.Venus
    ? signDegreeToLongitude(placements.Venus.sign, placements.Venus.degree)
    : sunLon
  const marsLon = placements.Mars
    ? signDegreeToLongitude(placements.Mars.sign, placements.Mars.degree)
    : sunLon
  const ascLon = placements.Ascendant
    ? signDegreeToLongitude(placements.Ascendant.sign, placements.Ascendant.degree)
    : sunLon

  const sacredStats = deriveStatsFromChart({
    monicaConstant: monicaSeed,
    sunLongitude: sunLon,
    moonLongitude: moonLon,
    mercuryLongitude: mercuryLon,
    venusLongitude: venusLon,
    marsLongitude: marsLon,
    ascendantLongitude: ascLon,
  })

  const rating = rateStats({
    power: Math.round(sacredStats.power),
    resonance: Math.round(sacredStats.resonance),
    wisdom: Math.round(sacredStats.wisdom),
    charisma: Math.round(sacredStats.charisma),
    intuition: Math.round(sacredStats.intuition),
    adaptability: Math.round(sacredStats.adaptability),
    vitality: Math.round(sacredStats.vitality),
  })

  const personality = generatePersonalityTraits(sacredStats)
  const toneRules = [
    ...personality.primary.slice(0, 2).map(t => truncateText(t, 130)),
    truncateText(personality.style, 130),
  ].filter(Boolean)

  const compactPlacementsForToken: Record<string, [string, number]> = {}
  for (const [body, pos] of Object.entries(placements)) {
    compactPlacementsForToken[body] = [pos.sign, pos.degree]
  }

  const chartToken =
    precomputedToken ??
    encodeBirthChartToken({
      v: 1,
      n: name,
      d: canonicalBirthDate,
      t: canonicalBirthTime,
      lat: hasLat ? latitude : undefined,
      lon: hasLon ? longitude : undefined,
      p: canonicalBirthDate ? undefined : compactPlacementsForToken,
    })

  const chartId = `bc_${fnv1aHex(
    `${name}|${canonicalBirthDate ?? ''}|${canonicalBirthTime ?? ''}|${
      hasLat ? latitude.toFixed(2) : ''
    }|${hasLon ? longitude.toFixed(2) : ''}|${JSON.stringify(placementsCompact)}`
  )}`

  const stored: StoredBirthChart = {
    chartId,
    chartToken,
    name,
    birthDate: canonicalBirthDate,
    birthTime: canonicalBirthTime,
    birthPlace,
    latitude: hasLat ? latitude : undefined,
    longitude: hasLon ? longitude : undefined,
    timeEstimated,
    ascendantEstimated,
    placements,
    placementsCompact,
    bigThree,
    dominantElement,
    ovr: rating.ovr,
    archetype: rating.archetype.title,
    toneRules,
    voiceStyle: truncateText(personality.style, 130),
  }

  cacheChart(stored)
  return { chart: stored }
}

function resolveBirthChartInput(
  args: Record<string, unknown>,
  correlationId: string
): { chart?: StoredBirthChart; error?: BirthChartToolEnvelope } {
  const rawToken = sanitizeSecurityString(args.chartToken, 600)
  if (rawToken) {
    const decoded = decodeBirthChartToken(rawToken)
    if (!decoded) {
      return {
        error: selfHealingError({
          errorCode: 'INVALID_CHART_TOKEN',
          error: 'The supplied chartToken is malformed or unsupported.',
          remediation:
            'Pass a valid bc1_... chartToken from create_birth_chart_agent, or supply birthDate (YYYY-MM-DD) or placements directly.',
          correlationId,
        }),
      }
    }
    return buildChartFromTokenPayload(rawToken, decoded, correlationId)
  }

  const rawChartId = sanitizeSecurityString(args.chartId, 64)
  if (rawChartId && !args.birthDate && !args.placements) {
    const cached = BIRTH_CHART_CACHE.get(rawChartId)
    if (cached) {
      return { chart: cached }
    }
    return {
      error: selfHealingError({
        errorCode: 'CHART_ID_NOT_CACHED',
        error: `chartId '${rawChartId}' was not found in this warm instance cache.`,
        remediation:
          'Pass the stateless chartToken (bc1_...) returned by create_birth_chart_agent, or supply birthDate (YYYY-MM-DD).',
        correlationId,
      }),
    }
  }

  return computeAndStoreChart(args, correlationId)
}

function formatCompactAspects(overlay: ReturnType<typeof computeNatalTransitOverlay>) {
  return overlay.aspects.slice(0, 3).map(asp => ({
    pair: `Transit ${asp.transitBody} ${asp.symbol} Natal ${asp.natalBody}`,
    orb: asp.orb,
    tone: asp.category,
  }))
}

function formatCompactAlly(overlay: ReturnType<typeof computeNatalTransitOverlay>) {
  const top = overlay.topMentors[0]
  if (!top) {
    return {
      slug: 'socrates',
      name: 'Socrates',
      ovr: 92,
      why: 'Dialectic clarity under live sky transits.',
    }
  }
  return {
    slug: top.agentId,
    name: top.agentName,
    ovr: top.pvr,
    why: truncateText(top.resonanceRationale, 115),
  }
}

/**
 * MCP Tool: `create_birth_chart_agent`
 * Creates a stateless Birth Chart Twin + compact Meta Muse Voice Packet.
 */
export function handleCreateBirthChartAgent(
  args: Record<string, unknown>,
  correlationId: string
): BirthChartToolEnvelope {
  const resolved = resolveBirthChartInput(args, correlationId)
  if (resolved.error || !resolved.chart) {
    return resolved.error!
  }
  const chart = resolved.chart
  const overlay = computeNatalTransitOverlay(chart.placements, null)
  const topAspects = formatCompactAspects(overlay)
  const allyMentor = formatCompactAlly(overlay)
  const setupPrompt = buildMuseConnectorSetupPrompt({
    mode: 'birth_chart',
    name: chart.name,
    chartToken: chart.chartToken,
  })

  const includeSoulMd = args.includeSoulMd === true
  const payload: Record<string, unknown> = {
    ok: true,
    correlationId,
    chartId: chart.chartId,
    chartToken: chart.chartToken,
    name: chart.name,
    bigThree: chart.bigThree,
    dominantElement: chart.dominantElement,
    ovr: chart.ovr,
    archetype: chart.archetype,
    timeEstimated: chart.timeEstimated,
    ascendantEstimated: chart.ascendantEstimated,
    placementsCompact: chart.placementsCompact,
    liveTransits: {
      timestamp: overlay.timestamp,
      surgeTier: overlay.surgeState.tier,
      deltaOvr: overlay.surgeState.deltaOvr,
      topAspects,
    },
    allyMentor,
    voicePacket: {
      personaDirective: `Speak as ${chart.name}'s Birth Chart Twin (${chart.archetype}, ${chart.dominantElement} dominant, ${chart.bigThree}).`,
      toneRules: chart.toneRules,
      transitLens:
        topAspects[0]
          ? `Today's lead transit is ${topAspects[0].pair} (orb ${topAspects[0].orb}°, ${overlay.surgeState.tier}).`
          : `Today's sky leans ${overlay.dominantElement} (${overlay.surgeState.tier}).`,
      avoidRules: [
        'Do not fabricate planetary degrees or transits.',
        'Skip generic assistant filler; speak directly in this chart\'s voice.',
      ],
    },
    museQuickSetup: {
      connectorUrl: 'https://agents.alchm.kitchen/api/mcp',
      openapiUrl: 'https://agents.alchm.kitchen/api/mcp/openapi.json',
      setupPrompt,
    },
  }

  if (includeSoulMd) {
    payload.soulMd = buildBirthChartSoulMd({
      name: chart.name,
      chartToken: chart.chartToken,
      birthDate: chart.birthDate,
      birthTime: chart.birthTime,
      birthPlace: chart.birthPlace,
      dominantElement: chart.dominantElement,
      ovr: chart.ovr,
      archetype: chart.archetype,
      bigThree: chart.bigThree,
      placementsCompact: chart.placementsCompact,
      toneRules: chart.toneRules,
      allyMentor: {
        slug: allyMentor.slug,
        name: allyMentor.name,
      },
    })
  }

  return { ok: true, payload }
}

function directiveForMode(mode: ConsultationMode, name: string, allyName: string): string {
  switch (mode) {
    case 'decision':
      return `Weigh the user's choice for ${name} through their natal temperament and active transits; give 1 clear recommendation and 1 watch-out.`
    case 'timing':
      return `Assess near-term momentum for ${name} using today's live transits and surge tier; highlight what to initiate vs. defer.`
    case 'mentor_council':
      return `Frame ${name}'s question alongside resonant mentor ${allyName}; contrast both perspectives in 3-5 crisp sentences.`
    case 'daily_briefing':
    default:
      return `Deliver a concise morning briefing for ${name}: 1 energy headline, 1 practical focus for today, and 1 grounding cue.`
  }
}

/**
 * MCP Tool: `consult_birth_chart_agent`
 * Consults a Birth Chart Twin against live sky transits and returns a compact Voice Packet.
 */
export function handleConsultBirthChartAgent(
  args: Record<string, unknown>,
  correlationId: string
): BirthChartToolEnvelope {
  const question = sanitizeSecurityString(args.question, 1000)
  if (!question) {
    return selfHealingError({
      errorCode: 'MISSING_QUESTION',
      error: "A non-empty 'question' is required for consult_birth_chart_agent.",
      remediation:
        'Pass question (e.g. "What should I focus on today?") along with chartToken, chartId, birthDate, or placements.',
      correlationId,
    })
  }

  const rawMode = sanitizeSecurityString(args.mode, 32) as ConsultationMode
  const mode: ConsultationMode = VALID_MODES.has(rawMode) ? rawMode : 'daily_briefing'

  const resolved = resolveBirthChartInput(args, correlationId)
  if (resolved.error || !resolved.chart) {
    return resolved.error!
  }

  const chart = resolved.chart
  const overlay = computeNatalTransitOverlay(chart.placements, null)
  const topAspects = formatCompactAspects(overlay)
  const allyMentor = formatCompactAlly(overlay)
  const focusAspect = topAspects[0]
    ? `${topAspects[0].pair} (${topAspects[0].orb}° orb, ${topAspects[0].tone})`
    : `${overlay.dominantElement} ambient flow`

  return {
    ok: true,
    payload: {
      ok: true,
      correlationId,
      chartId: chart.chartId,
      chartToken: chart.chartToken,
      name: chart.name,
      mode,
      bigThree: chart.bigThree,
      dominantElement: chart.dominantElement,
      ovr: chart.ovr,
      liveSky: {
        date: overlay.timestamp.slice(0, 10),
        surgeTier: overlay.surgeState.tier,
        deltaOvr: overlay.surgeState.deltaOvr,
        overallResonanceScore: overlay.overallResonanceScore,
        topAspects,
      },
      allyMentor,
      voicePacket: {
        roleInstruction: `Respond to "${truncateText(question, 140)}" in the voice of ${chart.name}'s Birth Chart Twin (${chart.archetype}, ${chart.dominantElement}).`,
        toneRules: chart.toneRules,
        focusGuidance: `Anchor today's guidance on ${focusAspect} (${overlay.surgeState.tier}, +${overlay.surgeState.deltaOvr} OVR).`,
        modeDirective: directiveForMode(mode, chart.name, allyMentor.name),
        culinaryBridgeHint: `For aligned meal/grocery suggestions matching today's ${overlay.dominantElement} transit, call https://alchm.kitchen/api/mcp.`,
      },
    },
  }
}
