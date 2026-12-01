import { NextResponse, type NextRequest } from 'next/server'
import { adminErrorResponse, requireAdmin } from '@/lib/admin-auth'
import { loadOnboardingReport } from '@/lib/admin/onboarding'

export const dynamic = 'force-dynamic'

export async function GET(_req: NextRequest) {
  const admin = await requireAdmin()
  if (!admin.ok) return adminErrorResponse(admin)

  const report = await loadOnboardingReport()
  return NextResponse.json(report, { headers: { 'Cache-Control': 'no-store' } })
}
