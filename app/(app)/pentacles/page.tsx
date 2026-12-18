import type { Metadata } from 'next'
import PentaclesClient from './pentacles-client'
import { parsePentaclesMapZone } from '@/lib/pentacles/agent-map-zones'
import { HISTORICAL_AGENTS } from '@/lib/agents/historical'
import { getAgentPreview } from '@/lib/agents/agent-preview'

const mapRoster = HISTORICAL_AGENTS.map(agent => ({
  ...getAgentPreview(agent),
  cameoUrl: undefined,
}))

export const metadata: Metadata = {
  title: 'Pentacle Star Vaults · AlchmAgents',
  description:
    'Stake USDC on individual stars and earn elemental essence (Spirit / Essence / Matter / Substance) while they are risen above your horizon. Settles on Circle Arc.',
}

export default async function PentaclesPage({
  searchParams,
}: {
  searchParams: Promise<{ zone?: string | string[] }>
}) {
  const initialZoneId = parsePentaclesMapZone((await searchParams).zone)
  return (
    <main
      style={{
        minHeight: '100vh',
        background: 'radial-gradient(circle at 50% 0%, #0b0d20, #05060f)',
      }}
    >
      <PentaclesClient
        key={initialZoneId ?? 'default'}
        initialZoneId={initialZoneId}
        agentRoster={mapRoster}
      />
    </main>
  )
}
