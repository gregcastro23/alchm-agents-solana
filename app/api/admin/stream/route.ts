import { NextResponse, type NextRequest } from 'next/server'
import { adminErrorResponse, requireAdmin } from '@/lib/admin-auth'
import { buildOverviewPulse } from '@/lib/admin/overview-pulse'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const TICK_INTERVAL_MS = 15_000
const KEEPALIVE_INTERVAL_MS = 15_000
const MAX_STREAM_LIFETIME_MS = 50_000
const PULSE_TIMEOUT_MS = 20_000
const MAX_STREAMS_PER_ADMIN = 5

const activeStreamsByAdmin = new Map<string, number>()

const encoder = new TextEncoder()

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Timed out after ${timeoutMs}ms`)), timeoutMs)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

function sseFrame(event: string, data: unknown): Uint8Array {
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
}

export async function GET(req: NextRequest) {
  const auth = await requireAdmin()
  if (!auth.ok) return adminErrorResponse(auth)

  const adminKey = auth.user.id || auth.user.email || 'admin'
  const currentActive = activeStreamsByAdmin.get(adminKey) ?? 0
  if (currentActive >= MAX_STREAMS_PER_ADMIN) {
    return NextResponse.json(
      { error: 'Too many concurrent admin streams' },
      { status: 429, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  activeStreamsByAdmin.set(adminKey, currentActive + 1)

  const once = req.nextUrl.searchParams.get('once') === '1'

  let closed = false
  let inFlight = false
  let tickTimer: ReturnType<typeof setInterval> | null = null
  let keepaliveTimer: ReturnType<typeof setInterval> | null = null
  let rotateTimer: ReturnType<typeof setTimeout> | null = null
  let abortListener: (() => void) | null = null

  const cleanup = () => {
    if (closed) return
    closed = true
    if (abortListener) {
      req.signal.removeEventListener('abort', abortListener)
      abortListener = null
    }
    if (tickTimer) clearInterval(tickTimer)
    if (keepaliveTimer) clearInterval(keepaliveTimer)
    if (rotateTimer) clearTimeout(rotateTimer)
    tickTimer = null
    keepaliveTimer = null
    rotateTimer = null

    const active = activeStreamsByAdmin.get(adminKey) ?? 0
    if (active <= 1) {
      activeStreamsByAdmin.delete(adminKey)
    } else {
      activeStreamsByAdmin.set(adminKey, active - 1)
    }
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const safeClose = () => {
        try {
          controller.close()
        } catch {
          // Stream already closed.
        }
      }

      abortListener = () => {
        cleanup()
        safeClose()
      }
      req.signal.addEventListener('abort', abortListener, { once: true })

      if (req.signal.aborted) {
        cleanup()
        safeClose()
        return
      }

      const safeEnqueue = (chunk: Uint8Array) => {
        if (closed) return
        try {
          controller.enqueue(chunk)
        } catch {
          cleanup()
        }
      }

      const emitPulse = async () => {
        if (closed || inFlight) return
        inFlight = true
        try {
          const pulse = await withTimeout(buildOverviewPulse(), PULSE_TIMEOUT_MS)
          safeEnqueue(sseFrame('pulse', pulse))
        } catch (err) {
          console.error('[admin/stream] Failed to build overview pulse:', err)
          safeEnqueue(
            sseFrame('stream-error', {
              message: 'Failed to build overview pulse',
            })
          )
        } finally {
          inFlight = false
        }
      }

      rotateTimer = setTimeout(() => {
        safeEnqueue(sseFrame('reconnect', { reason: 'maxDuration' }))
        cleanup()
        safeClose()
      }, MAX_STREAM_LIFETIME_MS)

      safeEnqueue(encoder.encode('retry: 5000\n\n'))
      await emitPulse()

      if (closed || req.signal.aborted) {
        cleanup()
        safeClose()
        return
      }

      if (once) {
        cleanup()
        safeClose()
        return
      }

      tickTimer = setInterval(() => {
        void emitPulse()
      }, TICK_INTERVAL_MS)

      keepaliveTimer = setInterval(() => {
        safeEnqueue(encoder.encode(': keepalive\n\n'))
      }, KEEPALIVE_INTERVAL_MS)
    },
    cancel() {
      cleanup()
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}
