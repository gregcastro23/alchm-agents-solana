import { NextResponse } from 'next/server'
import { z } from 'zod'
import { logToGalileoStream, isGalileoConfigured } from '@/lib/galileo-client'
import { requireAdminOrService } from '@/lib/security/privileged-api-auth'

export const dynamic = 'force-dynamic'
export const revalidate = 0

const NO_STORE = { 'Cache-Control': 'no-store' }

const GalileoLogSchema = z.object({
  message: z.string().trim().min(1).max(4000),
  level: z.enum(['info', 'warning', 'error', 'debug']).default('info'),
  metadata: z.record(z.string(), z.unknown()).default({}),
})

export async function POST(req: Request) {
  const access = await requireAdminOrService(req)
  if (!access.ok) return access.response

  try {
    // Check if Galileo is configured
    if (!isGalileoConfigured()) {
      console.error('Galileo API key not configured')
      return NextResponse.json(
        {
          success: false,
          error: 'Galileo API key not configured.',
        },
        { status: 500, headers: NO_STORE }
      )
    }

    let rawBody: unknown
    try {
      rawBody = await req.json()
    } catch {
      return NextResponse.json(
        { success: false, error: 'Invalid JSON body' },
        { status: 400, headers: NO_STORE }
      )
    }

    const parsed = GalileoLogSchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: 'Invalid Galileo log payload' },
        { status: 400, headers: NO_STORE }
      )
    }

    const { message, metadata, level } = parsed.data

    // Enrich metadata with request information
    const enrichedMetadata = {
      ...metadata,
      timestamp:
        typeof metadata.timestamp === 'string' && metadata.timestamp
          ? metadata.timestamp
          : new Date().toISOString(),
      level,
      userAgent: req.headers.get('user-agent') || 'unknown',
      origin: req.headers.get('origin') || 'unknown',
    }

    // Log to Galileo stream
    const success = await logToGalileoStream(message, enrichedMetadata)

    if (success) {
      return NextResponse.json(
        {
          success: true,
          message: 'Log entry successfully sent to Galileo stream',
        },
        { headers: NO_STORE }
      )
    } else {
      console.error('Failed to send log to Galileo')
      return NextResponse.json(
        {
          success: false,
          error: 'Failed to send log entry to Galileo stream',
        },
        { status: 500, headers: NO_STORE }
      )
    }
  } catch (error) {
    console.error('Error in Galileo log API:', error)
    return NextResponse.json(
      {
        success: false,
        error: 'Internal server error',
      },
      { status: 500, headers: NO_STORE }
    )
  }
}
