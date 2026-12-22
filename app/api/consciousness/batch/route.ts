import { NextRequest } from 'next/server'
import { currentMomentBirthChart, proxyConsciousnessRoute } from '@/lib/consciousness/proxy-route'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const body = await request.json()
  return proxyConsciousnessRoute('batch', body)
}

export async function GET(_request: NextRequest) {
  return proxyConsciousnessRoute('batch', { agents: [currentMomentBirthChart()] })
}
