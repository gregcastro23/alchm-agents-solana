import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { answerSolarReturnQuestion } from '@/lib/agents/council/solar-return-chat'
import { getSolarReturnCouncilEdition } from '@/lib/agents/council/solar-return-service'
import { fetchSolarReturnSky } from '@/lib/agents/council/solar-return-sky'
import {
  SolarReturnSpeakerKeySchema,
  SolarReturnCouncilTurnSchema,
} from '@/lib/agents/council/solar-return-edition-schema'
import { getClientIp, rateLimit } from '@/lib/security/rate-limit'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 45

const HOUR_MS = 60 * 60 * 1000

const requestSchema = z.object({
  date: z.string().max(40).optional(),
  yearsAgo: z.number().int().min(1).max(100).optional(),
  question: z.string().trim().min(1).max(1000),
  targetDelegate: SolarReturnSpeakerKeySchema.optional(),
  recentTurns: z
    .array(
      z.object({
        id: z.string().max(250),
        speakerKey: SolarReturnSpeakerKeySchema,
        speakerName: z.string().max(80),
        text: z.string().max(5000),
        newClaim: z.string().max(1500),
        speechAct: z.string().max(50),
      })
    )
    .max(6)
    .optional(),
})

const privateHeaders = { 'Cache-Control': 'private, no-store' }

const reply = (body: unknown, status = 200, extraHeaders?: Record<string, string>) =>
  NextResponse.json(body, {
    status,
    headers: extraHeaders ? { ...privateHeaders, ...extraHeaders } : privateHeaders,
  })

export async function POST(request: NextRequest) {
  const ip = getClientIp(request.headers)
  const perCaller = rateLimit(`solar-return-q:${ip}`, {
    limit: 20,
    windowMs: HOUR_MS,
  })
  const overall = perCaller.ok
    ? rateLimit('solar-return-q:global', { limit: 200, windowMs: HOUR_MS })
    : perCaller

  if (!perCaller.ok || !overall.ok) {
    const resetSeconds = Math.max(1, Math.ceil((perCaller.ok ? overall.resetMs : perCaller.resetMs) / 1000))
    return reply(
      { error: 'Please wait a moment before asking the Solar Return Council another question.' },
      429,
      { 'Retry-After': String(resetSeconds) }
    )
  }

  let raw: unknown
  try {
    raw = await request.json()
  } catch {
    return reply({ error: 'Invalid question payload.' }, 400)
  }

  const parsed = requestSchema.safeParse(raw)
  if (!parsed.success) {
    return reply(
      { error: 'Please send a question of 1–1,000 characters and valid cycle parameters.' },
      400
    )
  }

  const { date, yearsAgo = 1, question, targetDelegate, recentTurns = [] } = parsed.data

  let refDate = new Date()
  if (date) {
    const candidate = new Date(date)
    if (!isNaN(candidate.getTime())) {
      refDate = candidate
    }
  }

  try {
    const cachedEdition = await getSolarReturnCouncilEdition(refDate, yearsAgo)
    const telemetry =
      cachedEdition.edition?.telemetry ??
      (await fetchSolarReturnSky(refDate, { yearsAgo }))

    const editionId =
      cachedEdition.edition?.id ??
      `solar-return-council-v2:${refDate.toISOString().slice(0, 10)}${yearsAgo > 1 ? `:y-${yearsAgo}` : ''}`

    const turns = await answerSolarReturnQuestion({
      telemetry,
      yearsAgo,
      question,
      targetDelegate,
      recentTurns,
      deadlineMs: Date.now() + 32_000,
    })

    const validatedTurns = SolarReturnCouncilTurnSchema.array().min(1).max(6).parse(turns)
    return reply({ editionId, turns: validatedTurns })
  } catch {
    return reply(
      { error: 'The Solar Return Council could not finish this reflection. Please try again.' },
      503
    )
  }
}
