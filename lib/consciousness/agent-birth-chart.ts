import type { CraftedAgent } from '@/lib/agent-types'
import type { BirthChartData } from '@/hooks/useLiveConsciousness'

const COMPUTED_UTC_INSTANT = /\bfor\s+(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)\s+UT\b/i

/** Use the reproducible instant recorded by each computed natal chart. */
export function buildComputedBirthChartRequests(agents: readonly CraftedAgent[]): BirthChartData[] {
  const nameCounts = new Map<string, number>()
  for (const agent of agents) {
    nameCounts.set(agent.name, (nameCounts.get(agent.name) ?? 0) + 1)
  }
  const requests: BirthChartData[] = []

  for (const agent of agents) {
    const chart = agent.consciousness?.natalChart
    if (chart?.provenance !== 'computed' || !chart.provenanceNote) continue
    const instant = COMPUTED_UTC_INSTANT.exec(chart.provenanceNote)
    if (!instant || !agent.name) continue
    const [, birthDate, birthTime] = instant
    const iso = `${birthDate}T${birthTime.length === 5 ? `${birthTime}:00` : birthTime}.000Z`
    const parsed = new Date(iso)
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString() !== iso) continue

    // The existing response contract is keyed by a display name. A duplicate
    // cannot safely be attributed to either profile.
    if (nameCounts.get(agent.name) !== 1) continue

    requests.push({
      name: agent.name,
      birthDate,
      birthTime,
    })
  }

  return requests
}
