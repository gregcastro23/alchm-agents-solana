import { NextResponse, type NextRequest } from 'next/server'
import { adminErrorResponse, requireAdmin } from '@/lib/admin-auth'
import { loadPlanetaryReport } from '@/lib/admin/planetary'

export const dynamic = 'force-dynamic'

export async function GET(_req: NextRequest) {
  const admin = await requireAdmin()
  if (!admin.ok) return adminErrorResponse(admin)

  const report = await loadPlanetaryReport()
  return NextResponse.json(report, { headers: { 'Cache-Control': 'no-store' } })
}
