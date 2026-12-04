import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import {
  getSolarReturnCouncilEdition,
  publishSolarReturnEdition,
} from '@/lib/agents/council/solar-return-service'
import { SolarReturnCouncilResponseSchema } from '@/lib/agents/council/solar-return-edition-schema'
import { getClientIp, rateLimit } from '@/lib/security/rate-limit'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

const postBodySchema = z.object({
  date: z.string().max(40).optional(),
  yearsAgo: z.number().int().min(1).max(100).optional(),
})

function parseDateParam(raw?: string | null): Date | undefined {
  if (!raw) return undefined
  const d = new Date(raw)
  return isNaN(d.getTime()) ? undefined : d
}

function parseYearsAgoParam(raw?: string | null): number {
  if (!raw) return 1
  const n = Number.parseInt(raw, 10)
  return Number.isFinite(n) && n >= 1 && n <= 100 ? n : 1
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const parsedDate = parseDateParam(searchParams.get('date'))
  const yearsAgo = parseYearsAgoParam(searchParams.get('yearsAgo'))

  const result = await getSolarReturnCouncilEdition(parsedDate, yearsAgo)
  const validated = SolarReturnCouncilResponseSchema.parse(result)

  return NextResponse.json(validated, {
    status: validated.status === 'unavailable' ? 503 : 200,
    headers: {
      'Cache-Control':
        validated.status === 'unavailable'
          ? 'no-store'
          : 'public, s-maxage=120, stale-while-revalidate=300',
    },
  })
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request.headers)
  const callerLimit = rateLimit(`solar-return-gen:${ip}`, {
    limit: 6,
    windowMs: 60 * 60 * 1000,
  })
  if (!callerLimit.ok) {
    return NextResponse.json(
      {
        status: 'unavailable',
        edition: null,
        message: 'Rate limit reached for channeling live council voice. Please try again later.',
      },
      {
        status: 429,
        headers: {
          'Cache-Control': 'no-store',
          'Retry-After': String(Math.ceil(callerLimit.resetMs / 1000)),
        },
      }
    )
  }

  let body: unknown = {}
  try {
    body = await request.json()
  } catch {
    body = {}
  }
  const parsed = postBodySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      {
        status: 'unavailable',
        edition: null,
        message: 'Invalid Solar Return generation request.',
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  const parsedDate = parseDateParam(parsed.data.date)
  const yearsAgo = parsed.data.yearsAgo ?? 1

  const result = await publishSolarReturnEdition(parsedDate, yearsAgo, {
    deadlineMs: Date.now() + 48_000,
  })
  const validated = SolarReturnCouncilResponseSchema.parse(result)

  return NextResponse.json(validated, {
    status: validated.status === 'unavailable' ? 503 : 200,
    headers: { 'Cache-Control': 'no-store' },
  })
}
