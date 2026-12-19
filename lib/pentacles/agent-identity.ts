import { blake3 } from '@noble/hashes/blake3'
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils'
import { CANONICAL_ROSTER_71 } from '@/lib/agents/vessel-appearance-manifest'

export const PENTACLES_AGENT_IDENTITY_ISSUER = 'pentacles:agent'

const HEX_IDENTITY_RE = /^[0-9a-f]{64}$/

export function normalizeSpacetimeIdentity(identity: string): string {
  return identity.trim().replace(/^0x/i, '').toLowerCase()
}

export function isSpacetimeIdentityHex(identity: string): boolean {
  return HEX_IDENTITY_RE.test(normalizeSpacetimeIdentity(identity))
}

/**
 * Exact browser- and server-safe port of `spacetimedb_lib::Identity::from_claims`.
 * Returns the lowercase 64-character big-endian hex representation.
 */
export function deriveSpacetimeIdentityFromClaims(issuer: string, subject: string): string {
  const firstHash = blake3(utf8ToBytes(`${issuer}|${subject}`))
  const idHash = firstHash.subarray(0, 26)
  const checksumInput = new Uint8Array(28)
  checksumInput[0] = 0xc2
  checksumInput[1] = 0x00
  checksumInput.set(idHash, 2)
  const checksumHash = blake3(checksumInput)
  const bytes = new Uint8Array(32)
  bytes[0] = 0xc2
  bytes[1] = 0x00
  bytes.set(checksumHash.subarray(0, 4), 2)
  bytes.set(idHash, 6)
  return bytesToHex(bytes)
}

export function derivePentaclesAgentIdentity(agentKey: string): string {
  return deriveSpacetimeIdentityFromClaims(PENTACLES_AGENT_IDENTITY_ISSUER, agentKey)
}

const CANONICAL_HISTORICAL_AGENT_IDS: readonly string[] = [
  ...CANONICAL_ROSTER_71.map(agent => agent.key),
  'greg-castro-1991',
]

export const HISTORICAL_AGENT_SPACETIME_IDENTITIES: ReadonlyMap<string, string> = new Map(
  CANONICAL_HISTORICAL_AGENT_IDS.map(agentId => [agentId, derivePentaclesAgentIdentity(agentId)])
)

export const HISTORICAL_AGENT_ID_BY_SPACETIME_IDENTITY: ReadonlyMap<string, string> = new Map(
  Array.from(HISTORICAL_AGENT_SPACETIME_IDENTITIES, ([agentId, identity]) => [identity, agentId])
)

export function getHistoricalAgentSpacetimeIdentity(agentId: string): string | undefined {
  return HISTORICAL_AGENT_SPACETIME_IDENTITIES.get(agentId)
}

export function getHistoricalAgentIdBySpacetimeIdentity(identity: string): string | undefined {
  return HISTORICAL_AGENT_ID_BY_SPACETIME_IDENTITY.get(normalizeSpacetimeIdentity(identity))
}
