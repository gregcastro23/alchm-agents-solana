import { NextResponse } from 'next/server'
import { z } from 'zod'
import { generateRenderPostImage } from '@/lib/agents/render-post-image'
import { utcDateFromParts } from '@/lib/enhanced-astronomical-calculator'
import { JsonObjectSchema } from '@/lib/security/json-input'
import { hasInternalApiSecret } from '@/lib/security/internal-auth'

export const dynamic = 'force-dynamic'
export const revalidate = 0
export const maxDuration = 120

const LatitudeSchema = z.number().finite().min(-90).max(90)
const LongitudeSchema = z.number().finite().min(-180).max(180)
const DaySchema = z.number().int().min(1).max(31)
const BirthInfoSchema = z
  .object({
    name: z.string().optional(),
    year: z.number().int().safe(),
    month: z.number().int().min(0).max(12),
    date: DaySchema.optional(),
    day: DaySchema.optional(),
    hour: z.number().int().min(0).max(23).default(12),
    minute: z.number().int().min(0).max(59).default(0),
    latitude: LatitudeSchema.optional(),
    longitude: LongitudeSchema.optional(),
    lat: LatitudeSchema.optional(),
    lon: LongitudeSchema.optional(),
    Gender: z.string().optional(),
    gender: z.string().optional(),
  })
  .transform((value, ctx) => {
    const date = value.date ?? value.day
    const latitude = value.latitude ?? value.lat
    const longitude = value.longitude ?? value.lon

    if (
      date === undefined ||
      (value.date !== undefined && value.day !== undefined) ||
      latitude === undefined ||
      longitude === undefined ||
      (value.latitude !== undefined && value.lat !== undefined && value.latitude !== value.lat) ||
      (value.longitude !== undefined && value.lon !== undefined && value.longitude !== value.lon)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Invalid or ambiguous birth date or coordinates',
      })
      return z.NEVER
    }

    // Preserve Render's zero-based date convention and the legacy day shape.
    const month = value.date !== undefined || value.month === 0 ? value.month : value.month - 1
    const actualDate = utcDateFromParts(value.year, month + 1, date)
    if (
      actualDate.getUTCFullYear() !== value.year ||
      actualDate.getUTCMonth() !== month ||
      actualDate.getUTCDate() !== date ||
      month > 11
    ) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid birth calendar date' })
      return z.NEVER
    }

    return {
      name: value.name,
      year: value.year,
      month,
      date,
      hour: value.hour,
      minute: value.minute,
      latitude,
      longitude,
      Gender: value.Gender ?? value.gender,
    }
  })

// Bound potentially expensive image requests while retaining common provider sizes.
const ImageDimensionSchema = z.number().int().min(1).max(4096)
const PostImageRequestSchema = z
  .object({
    agentId: z.string().trim().min(1),
    agentName: z.string().optional(),
    title: z.string().optional(),
    body: z.string().optional(),
    prompt: z.string().optional(),
    birthInfo: BirthInfoSchema.nullish().transform(value => value ?? undefined),
    alchemyInfo: JsonObjectSchema.nullish().transform(value => value ?? undefined),
    mode: z.enum(['alchmize', 'generate-image']).optional(),
    width: ImageDimensionSchema.optional(),
    height: ImageDimensionSchema.optional(),
    model: z.string().trim().min(1).optional(),
    provider: z.enum(['Livepeer', 'OpenAI']).optional(),
    architecture: z.enum(['DALL-E Algorithm', 'Midjourney Algorithm']).optional(),
  })
  .refine(input => input.mode !== 'alchmize' || input.birthInfo !== undefined, {
    message: 'birthInfo is required for alchmize mode',
  })

export async function POST(request: Request) {
  // Server-to-server only (feed engine / cron / manual ops). Fail-closed: a
  // missing secret denies rather than opening this paid generation endpoint.
  if (!hasInternalApiSecret(request)) {
    return new Response('Unauthorized', { status: 401 })
  }

  const body: unknown = await request.json().catch(() => null)
  const parsed = PostImageRequestSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid post image request' }, { status: 400 })
  }

  try {
    const result = await generateRenderPostImage(parsed.data)

    return NextResponse.json({
      success: result.success,
      mode: result.mode,
      imageUrl: result.imageUrl,
      image_URL: result.image_URL,
      prompt: result.prompt,
      promptDict: result.promptDict,
      renderData: result.renderData,
      error: result.error,
    })
  } catch (error) {
    console.error('[agents/post-image] Render generation failed:', error)
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      },
      { status: 502 }
    )
  }
}

export async function GET() {
  return NextResponse.json({
    service: 'Agent Render Post Image',
    endpoint: 'POST /api/agents/post-image',
    provider: 'alchm-render-backend',
    modes: ['alchmize', 'generate-image'],
    authoritativeQuantities: 'WTEN/Railway remains authoritative; Render data is supplemental.',
    requiredFields: ['agentId'],
    optionalFields: [
      'agentName',
      'title',
      'body',
      'prompt',
      'birthInfo',
      'alchemyInfo',
      'mode',
      'width',
      'height',
      'model',
      'provider',
      'architecture',
    ],
  })
}
