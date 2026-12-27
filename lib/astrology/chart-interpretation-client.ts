import { ChartInterpretationResponseSchema, type ChartData } from './chart-contract'
import { CouncilErrorSchema, CouncilResponseSchema } from '@/lib/agents/planetary-council-contract'

export async function requestChartInterpretation({
  agents,
  question,
  sessionId,
  chartData,
}: {
  agents: { planet: string; sign: string; degree: string }[]
  question: string
  sessionId: string
  chartData: ChartData
}): Promise<string> {
  const response = await fetch('/api/multi-agent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ agents, question, sessionId }),
  })
  const councilBody: unknown = await response.json().catch(() => null)
  const council = CouncilResponseSchema.safeParse(councilBody)
  if (response.ok && council.success) {
    return council.data.responses
      .map(result => `**${result.agent}**: ${result.response}`)
      .join('\n\n')
  }

  const fallback = await fetch('/api/chart-interpreter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chartData }),
  })
  const fallbackBody: unknown = await fallback.json().catch(() => null)
  const interpretation = ChartInterpretationResponseSchema.safeParse(fallbackBody)
  if (fallback.ok && interpretation.success) return interpretation.data.interpretation

  const fallbackError = CouncilErrorSchema.safeParse(fallbackBody)
  const councilError = CouncilErrorSchema.safeParse(councilBody)
  const message = fallbackError.success
    ? fallbackError.data.error
    : councilError.success
      ? councilError.data.error
      : 'Failed to interpret chart'
  return `Error: ${message}`
}
