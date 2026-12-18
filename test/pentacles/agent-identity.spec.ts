// @vitest-environment node
import { blake3 } from '@noble/hashes/blake3'
import { bytesToHex, hexToBytes } from '@noble/hashes/utils'
import { Identity } from 'spacetimedb'
import { describe, expect, it } from 'vitest'
import { getAgentPreview } from '@/lib/agents/agent-preview'
import { HISTORICAL_AGENTS } from '@/lib/agents/historical'
import {
  HISTORICAL_AGENT_ID_BY_SPACETIME_IDENTITY,
  HISTORICAL_AGENT_SPACETIME_IDENTITIES,
  derivePentaclesAgentIdentity,
  deriveSpacetimeIdentityFromClaims,
  getHistoricalAgentIdBySpacetimeIdentity,
  getHistoricalAgentSpacetimeIdentity,
  isSpacetimeIdentityHex,
  normalizeSpacetimeIdentity,
} from '@/lib/pentacles/agent-identity'

function hasValidSpacetimeChecksum(hex: string): boolean {
  const bytes = hexToBytes(hex)
  if (bytes.length !== 32 || bytes[0] !== 0xc2 || bytes[1] !== 0x00) return false
  const checksumInput = new Uint8Array(28)
  checksumInput[0] = 0xc2
  checksumInput[1] = 0x00
  checksumInput.set(bytes.subarray(6), 2)
  const expected = blake3(checksumInput).subarray(0, 4)
  return bytesToHex(expected) === bytesToHex(bytes.subarray(2, 6))
}

describe('permanent SpacetimeDB identities for historical agents', () => {
  it('matches SpacetimeDB Identity::from_claims golden vectors and checksum format', () => {
    const vectors: Record<string, string> = {
      plato: 'c200eb5d2f201ff23dad13495ef0b99c2e955066219a661d683ecb1756397c83',
      'nikola-tesla-1856': 'c2008c47a3a66929935994ef2291a21883b85c51978d3a5f679be39b1fa587b7',
      confucius: 'c200af6c277e463ec290a5e3060c514193ba943a8aa1b6eb8e9e7663ab3cc01e',
      'isaac-newton': 'c200fd97c413228cc3d545559bdff0a2e492a967201783e2b2d56b5f3dd11021',
    }
    for (const [agentKey, expected] of Object.entries(vectors)) {
      const derived = derivePentaclesAgentIdentity(agentKey)
      expect(derived).toBe(expected)
      expect(hasValidSpacetimeChecksum(derived)).toBe(true)
      expect(Identity.fromString(derived).toHexString()).toBe(derived)
      expect(isSpacetimeIdentityHex(`0x${derived.toUpperCase()}`)).toBe(true)
    }

    const custom = deriveSpacetimeIdentityFromClaims('pentacles:faction', 'sun')
    expect(hasValidSpacetimeChecksum(custom)).toBe(true)
    expect(Identity.fromString(custom).toHexString()).toBe(custom)
  })

  it('maps all 72 canonical historical agents bijectively to unique identities', () => {
    expect(HISTORICAL_AGENTS).toHaveLength(72)
    expect(HISTORICAL_AGENT_SPACETIME_IDENTITIES.size).toBe(72)
    expect(HISTORICAL_AGENT_ID_BY_SPACETIME_IDENTITY.size).toBe(72)

    for (const agent of HISTORICAL_AGENTS) {
      const identity = getHistoricalAgentSpacetimeIdentity(agent.id)
      expect(identity).toBeDefined()
      expect(hasValidSpacetimeChecksum(identity!)).toBe(true)
      expect(getHistoricalAgentIdBySpacetimeIdentity(`0x${identity!.toUpperCase()}`)).toBe(agent.id)
      expect(normalizeSpacetimeIdentity(`  0x${identity!.toUpperCase()} `)).toBe(identity)
    }
  })

  it('attaches spacetimeIdentity to canonical previews and omits it for non-canonical agents', () => {
    const plato = HISTORICAL_AGENTS.find(agent => agent.id === 'plato')!
    expect(getAgentPreview(plato).spacetimeIdentity).toBe(
      getHistoricalAgentSpacetimeIdentity('plato')
    )

    const forged = { ...plato, id: 'user-forged-vessel-123' }
    expect(getAgentPreview(forged).spacetimeIdentity).toBeUndefined()
  })
})
