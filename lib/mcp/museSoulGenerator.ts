/**
 * @file lib/mcp/museSoulGenerator.ts
 *
 * Pure, browser- and server-safe generator for Meta Muse Library `SOUL.md`
 * files, stateless `bc1_*` birth-chart tokens, and Custom Connector setup
 * prompts pointing to `https://agents.alchm.kitchen/api/mcp` (and OpenAPI 3.1
 * REST fallback `https://agents.alchm.kitchen/api/mcp/openapi.json`).
 */

export interface MuseSoulPlacement {
  sign: string
  degree: number
}

export interface CompactBirthChartTokenPayload {
  v: 1
  n: string
  d?: string
  t?: string
  lat?: number
  lon?: number
  p?: Record<string, [string, number]>
}

export interface BirthChartSoulInput {
  name: string
  chartToken?: string
  birthDate?: string
  birthTime?: string
  birthPlace?: string
  dominantElement: string
  ovr?: number
  archetype?: string
  bigThree: string
  placementsCompact: Record<string, string>
  toneRules: string[]
  allyMentor?: {
    slug: string
    name: string
  }
}

export interface HistoricalAgentSoulInput {
  id: string
  slug: string
  name: string
  title?: string
  era?: string
  dominantElement: string
  bigThree: string
  quote?: string
  toneRules: string[]
}

const PA_MCP_ENDPOINT = 'https://agents.alchm.kitchen/api/mcp'
const PA_OPENAPI_ENDPOINT = 'https://agents.alchm.kitchen/api/mcp/openapi.json'
const PA_REST_CONSULT_ENDPOINT =
  'https://agents.alchm.kitchen/api/mcp/rest/consult_birth_chart_agent'
const CULINARY_MCP_ENDPOINT = 'https://alchm.kitchen/api/mcp'

const MAX_TOKEN_LENGTH = 512

function utf8ToBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input)
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i] ?? 0)
  }
  const base64 = typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64')
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function base64UrlToUtf8(tokenBody: string): string | null {
  try {
    const padded = tokenBody
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(tokenBody.length / 4) * 4, '=')
    const binary =
      typeof atob === 'function' ? atob(padded) : Buffer.from(padded, 'base64').toString('binary')
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i)
    }
    return new TextDecoder().decode(bytes)
  } catch {
    return null
  }
}

function cleanLine(value: string, maxLen = 140): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLen)
}

/**
 * Encode a compact, stateless `bc1_...` birth chart token safe for URLs,
 * `SOUL.md` files, and Meta Muse chat memory.
 */
export function encodeBirthChartToken(payload: CompactBirthChartTokenPayload): string {
  const compact: CompactBirthChartTokenPayload = {
    v: 1,
    n: cleanLine(payload.n || 'Seeker', 48),
  }

  if (payload.d) compact.d = cleanLine(payload.d, 16)
  if (payload.t) compact.t = cleanLine(payload.t, 12)
  if (typeof payload.lat === 'number' && Number.isFinite(payload.lat)) {
    compact.lat = Math.round(payload.lat * 100) / 100
  }
  if (typeof payload.lon === 'number' && Number.isFinite(payload.lon)) {
    compact.lon = Math.round(payload.lon * 100) / 100
  }

  // Only embed placements when birthDate is absent (keeps tokens well under 512 chars)
  if (!compact.d && payload.p) {
    const trimmedPlacements: Record<string, [string, number]> = {}
    for (const body of [
      'Sun',
      'Moon',
      'Mercury',
      'Venus',
      'Mars',
      'Jupiter',
      'Saturn',
      'Ascendant',
    ]) {
      const entry = payload.p[body]
      if (entry && typeof entry[0] === 'string' && typeof entry[1] === 'number') {
        trimmedPlacements[body] = [entry[0], Math.round(entry[1] * 10) / 10]
      }
    }
    if (Object.keys(trimmedPlacements).length > 0) {
      compact.p = trimmedPlacements
    }
  }

  const encoded = `bc1_${utf8ToBase64Url(JSON.stringify(compact))}`
  if (encoded.length <= MAX_TOKEN_LENGTH) {
    return encoded
  }

  // Fallback: drop optional coordinates if over budget
  delete compact.lat
  delete compact.lon
  return `bc1_${utf8ToBase64Url(JSON.stringify(compact))}`.slice(0, MAX_TOKEN_LENGTH)
}

/**
 * Decode and validate a `bc1_...` stateless birth chart token.
 */
export function decodeBirthChartToken(token: string): CompactBirthChartTokenPayload | null {
  if (typeof token !== 'string') return null
  const trimmed = token.trim()
  if (!trimmed.startsWith('bc1_') || trimmed.length > MAX_TOKEN_LENGTH) return null

  const jsonText = base64UrlToUtf8(trimmed.slice(4))
  if (!jsonText) return null

  try {
    const parsed = JSON.parse(jsonText) as Partial<CompactBirthChartTokenPayload>
    if (parsed.v !== 1 || typeof parsed.n !== 'string' || parsed.n.trim().length === 0) {
      return null
    }
    if (parsed.d !== undefined && typeof parsed.d !== 'string') return null
    if (parsed.t !== undefined && typeof parsed.t !== 'string') return null
    if (
      parsed.lat !== undefined &&
      (typeof parsed.lat !== 'number' || !Number.isFinite(parsed.lat))
    ) {
      return null
    }
    if (
      parsed.lon !== undefined &&
      (typeof parsed.lon !== 'number' || !Number.isFinite(parsed.lon))
    ) {
      return null
    }
    if (parsed.p !== undefined && (typeof parsed.p !== 'object' || parsed.p === null)) {
      return null
    }
    return parsed as CompactBirthChartTokenPayload
  } catch {
    return null
  }
}

/**
 * Build a compact, Meta Muse Library-ready `SOUL.md` for a custom Birth Chart Twin.
 */
export function buildBirthChartSoulMd(input: BirthChartSoulInput): string {
  const name = cleanLine(input.name || 'Birth Chart Twin', 64)
  const placementsLine = Object.entries(input.placementsCompact)
    .slice(0, 8)
    .map(([planet, val]) => `${planet}: ${val}`)
    .join(' | ')

  const rules = input.toneRules
    .map(r => cleanLine(r, 140))
    .filter(Boolean)
    .slice(0, 3)

  const identityLines = [
    `- **Big Three:** ${cleanLine(input.bigThree, 140)}`,
    `- **Dominant Element:** ${cleanLine(input.dominantElement || 'Fire', 24)}`,
  ]
  if (input.archetype || typeof input.ovr === 'number') {
    const archLabel = input.archetype ? cleanLine(input.archetype, 48) : 'Alchemical Vessel'
    const ovrPart = typeof input.ovr === 'number' ? ` (${Math.round(input.ovr)} OVR)` : ''
    identityLines.push(`- **Vessel Archetype:** ${archLabel}${ovrPart}`)
  }
  if (input.birthDate) {
    const birthMeta = [input.birthDate, input.birthTime, input.birthPlace]
      .filter(Boolean)
      .join(' · ')
    identityLines.push(`- **Birth Anchor:** ${cleanLine(birthMeta, 120)}`)
  }
  if (placementsLine) {
    identityLines.push(`- **Placements:** ${placementsLine}`)
  }
  if (input.chartToken) {
    identityLines.push(`- **Chart Token:** \`${cleanLine(input.chartToken, MAX_TOKEN_LENGTH)}\``)
  }
  if (input.allyMentor) {
    identityLines.push(
      `- **Resonant Historical Mentor:** ${cleanLine(input.allyMentor.name, 64)} (\`${cleanLine(input.allyMentor.slug, 64)}\`)`
    )
  }

  const consultArgHint = input.chartToken
    ? `\`chartToken: "${input.chartToken}"\``
    : input.birthDate
      ? `\`birthDate: "${input.birthDate}"\``
      : 'my saved `placements`'

  const voiceBullets =
    rules.length > 0
      ? rules.map(r => `- ${r}`)
      : ['- Speak with clarity, grounded conviction, and elemental resonance.']

  return [
    `# SOUL — ${name} (Alchm Birth Chart Twin)`,
    '',
    '## Identity & Natal Blueprint',
    ...identityLines,
    '',
    '## Voice & Style Rules',
    ...voiceBullets,
    '- Skip generic assistant filler ("Great question!", "As an AI..."). Speak directly in this chart\'s voice.',
    '',
    '## Daily Live Transit Routine (Alchm Agents Connector)',
    `- Whenever asked for a daily briefing, timing check, or decision advice, call \`consult_birth_chart_agent\` on \`${PA_MCP_ENDPOINT}\` (REST fallback: \`POST ${PA_REST_CONSULT_ENDPOINT}\` via \`${PA_OPENAPI_ENDPOINT}\`) passing ${consultArgHint}.`,
    `- Optional meal/grocery pairing: cross-reference \`${CULINARY_MCP_ENDPOINT}\` to align daily meals with today's dominant element.`,
    '',
    '## Boundaries',
    "- Never invent planetary longitudes or today's aspects from memory; always fetch live transits via the connector first.",
  ].join('\n')
}

/**
 * Build a compact, Meta Muse Library-ready `SOUL.md` for a Historical Agent persona.
 */
export function buildHistoricalAgentSoulMd(input: HistoricalAgentSoulInput): string {
  const name = cleanLine(input.name, 64)
  const slug = cleanLine(input.slug || input.id, 64)
  const titleLine = [input.title, input.era].filter(Boolean).join(' · ')
  const rules = input.toneRules
    .map(r => cleanLine(r, 140))
    .filter(Boolean)
    .slice(0, 3)

  const identityLines = [
    `- **Persona:** ${name}${titleLine ? ` — ${cleanLine(titleLine, 96)}` : ''} (\`${slug}\`)`,
    `- **Big Three:** ${cleanLine(input.bigThree, 140)}`,
    `- **Dominant Element:** ${cleanLine(input.dominantElement || 'Air', 24)}`,
  ]
  if (input.quote) {
    identityLines.push(`- **Signature Maxim:** "${cleanLine(input.quote, 160)}"`)
  }

  const voiceBullets =
    rules.length > 0
      ? rules.map(r => `- ${r}`)
      : [`- Reason and speak authentically in the historical voice of ${name}.`]

  return [
    `# SOUL — ${name} (Alchm Historical Vessel)`,
    '',
    '## Identity & Natal Blueprint',
    ...identityLines,
    '',
    '## Voice & Style Rules',
    ...voiceBullets,
    '- Embody this thinker directly; avoid generic AI disclaimers or modern chatbot filler.',
    '',
    '## Live Transit & Council Routine (Alchm Agents Connector)',
    `- Before giving transit-aware counsel or a morning briefing, call \`simulate_agent_dialogue\` on \`${PA_MCP_ENDPOINT}\` (OpenAPI fallback: \`${PA_OPENAPI_ENDPOINT}\`) with \`agentSlug: "${slug}"\`.`,
    `- Use \`match_historical_mentor\` to compare this vessel against the user's natal placements, or \`convene_agent_council\` when asked for a multi-thinker debate.`,
    '',
    '## Boundaries',
    '- Never fabricate live planetary transits or chart aspects; always query the Alchm connector before citing current sky conditions.',
  ].join('\n')
}

/**
 * Build a concise, paste-ready prompt for Meta Muse chat / WhatsApp to connect
 * `agents.alchm.kitchen` and optionally schedule a 7:30 AM daily briefing.
 */
export function buildMuseConnectorSetupPrompt(options: {
  mode: 'birth_chart' | 'historical'
  name: string
  chartToken?: string
  agentSlug?: string
}): string {
  const name = cleanLine(options.name || 'Alchm Agent', 64)
  const testCall =
    options.mode === 'birth_chart'
      ? `call consult_birth_chart_agent with ${
          options.chartToken ? `chartToken="${options.chartToken}"` : `name="${name}"`
        } and question="Give me my transit briefing for today"`
      : `call simulate_agent_dialogue with agentSlugs=["${cleanLine(options.agentSlug || 'socrates', 64)}"] and topic="What matters most today?"`

  return [
    `Add a Custom Connector named "Alchm Planetary Agents" using remote Streamable HTTP MCP at ${PA_MCP_ENDPOINT} (no auth required for free tools; OpenAPI REST fallback is ${PA_OPENAPI_ENDPOINT}).`,
    `Once connected, ${testCall} and respond in character using the returned voicePacket.`,
    `Then ask if I want you to schedule a recurring 7:30 AM Daily Cosmic Briefing in WhatsApp using this connector.`,
  ].join('\n\n')
}
