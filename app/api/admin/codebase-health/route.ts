import { NextResponse, type NextRequest } from 'next/server'
import { adminErrorResponse, requireAdmin } from '@/lib/admin-auth'
import { loadCodebaseHealthReport } from '@/lib/admin/codebase-health'

export const dynamic = 'force-dynamic'

export async function GET(_req: NextRequest) {
  const admin = await requireAdmin()
  if (!admin.ok) return adminErrorResponse(admin)

  const report = await loadCodebaseHealthReport()
  return NextResponse.json(report, { headers: { 'Cache-Control': 'no-store' } })
}
