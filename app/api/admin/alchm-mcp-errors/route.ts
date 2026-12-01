import { NextRequest, NextResponse } from 'next/server'
import { adminErrorResponse, requireAdmin } from '@/lib/admin-auth'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }

const AGENTS_BACKEND_URL =
  process.env.NEXT_PUBLIC_BACKEND_URL ||
  process.env.BACKEND_URL ||
  'https://api.agents.alchm.kitchen'

// No fallback: unset means the proxy fails closed instead of authenticating
// with a secret that lives in git history. Set it in Vercel + Railway env.
const INTERNAL_API_SECRET = process.env.INTERNAL_API_SECRET || ''

export async function GET(req: NextRequest) {
  try {
    const admin = await requireAdmin()
    if (!admin.ok) {
      return adminErrorResponse(admin)
    }

    if (!INTERNAL_API_SECRET) {
      return NextResponse.json(
        { success: false, error: 'INTERNAL_API_SECRET is not configured' },
        { status: 503, headers: NO_STORE }
      )
    }

    const { searchParams } = new URL(req.url)
    const rawWindow = searchParams.get('windowMinutes')
    const parsedWindow =
      rawWindow !== null && /^\d+$/.test(rawWindow.trim()) ? Number(rawWindow.trim()) : NaN
    const windowMinutes = Number.isFinite(parsedWindow)
      ? Math.min(10080, Math.max(1, parsedWindow))
      : 5

    const qs = new URLSearchParams({ windowMinutes: String(windowMinutes) })
    const backendUrl = `${AGENTS_BACKEND_URL.replace(/\/$/, '')}/api/admin/alchm-mcp-errors?${qs.toString()}`

    const res = await fetch(backendUrl, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Secret': INTERNAL_API_SECRET,
      },
      next: { revalidate: 0 },
      signal: AbortSignal.timeout(10_000),
    })

    if (!res.ok) {
      const errorText = await res.text().catch(() => 'Unknown backend error')
      console.error(`[alchm-mcp-errors] Backend returned ${res.status}:`, errorText)
      return NextResponse.json(
        { success: false, error: `Backend returned ${res.status}` },
        { status: res.status, headers: NO_STORE }
      )
    }

    const data = await res.json()
    return NextResponse.json(data, { headers: NO_STORE })
  } catch (error: any) {
    console.error('Proxy alchm-mcp-errors error:', error)
    return NextResponse.json(
      { success: false, error: 'Internal proxy error' },
      { status: 500, headers: NO_STORE }
    )
  }
}
