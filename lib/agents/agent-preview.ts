import type { CraftedAgent } from '@/lib/agent-types'
import { getHistoricalProfileCopy } from '@/lib/agents/historical/profile-copy'
import {
  CANONICAL_ROSTER_71,
  resolveAgentAppearance,
  type VesselAppearanceProfile,
} from '@/lib/agents/vessel-appearance-manifest'
import { getHistoricalAgentSpacetimeIdentity } from '@/lib/pentacles/agent-identity'

export interface AgentPreview {
  id: string
  name: string
  title?: string
  bio?: string
  portraitUrl?: string
  cameoUrl?: string
  modelUrl?: string
  spacetimeIdentity?: string
}

export const AGENT_COURT_PREVIEW_IDS: ReadonlySet<string> = new Set(
  CANONICAL_ROSTER_71.map(agent => agent.key)
)

export function getAgentPreview(
  agent: CraftedAgent,
  appearance: VesselAppearanceProfile = resolveAgentAppearance(agent.id),
  canViewModel?: boolean
): AgentPreview {
  const copy = getHistoricalProfileCopy(agent.id)
  const modelUrl = [
    agent.avatarModelUrl,
    appearance.avatarModelUrl,
    agent.headMeshUrl,
    appearance.headMeshUrl,
    AGENT_COURT_PREVIEW_IDS.has(agent.id) ? `/avatars/court/${agent.id}.glb` : undefined,
  ].find(url => url && /^(?:\/(?!\/)|https:\/\/)/i.test(url) && !url.includes('\\'))

  return {
    id: agent.id,
    name: agent.name,
    title: agent.title,
    bio: copy ? `${copy.summary} ${copy.detail}` : undefined,
    portraitUrl: agent.appearance?.avatar || appearance.portraitUrl,
    cameoUrl: appearance.portraitSvgDataUri,
    modelUrl: (canViewModel ?? Boolean(copy)) ? modelUrl : undefined,
    spacetimeIdentity: copy ? getHistoricalAgentSpacetimeIdentity(agent.id) : undefined,
  }
}
