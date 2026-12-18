import HistoricalAgentChatPage from './chat-client'
import { getHistoricalAgent, HISTORICAL_AGENTS } from '@/lib/agents/historical'
import { getHistoricalProfileCopy } from '@/lib/agents/historical/profile-copy'

export const dynamicParams = true

export async function generateStaticParams() {
  return HISTORICAL_AGENTS.map(agent => ({ id: agent.id }))
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const canonical = getHistoricalAgent(id)
  const agent = {
    id: canonical?.id ?? id,
    name:
      canonical?.name ??
      id
        .split('-')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' '),
    title: canonical?.title ?? 'Historical Consciousness Agent',
    appearance: { symbol: canonical?.appearance?.symbol ?? '👤' },
  }

  return (
    <HistoricalAgentChatPage
      key={id}
      agent={agent}
      starters={getHistoricalProfileCopy(agent.id)?.starters}
    />
  )
}
