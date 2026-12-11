/**
 * Persona snapshots → Walrus agent memory.
 *
 * Captures an agent's canonical persona (the same `personaBlock` the chat pipeline
 * uses, from buildAgentContext) as an immutable, (MemWal-)encrypted memory blob.
 * Each snapshot's blobId forms an auditable evolution timeline; the latest is
 * referenced in the agent's ENS `agent-memory` record.
 */

import { createHash } from 'node:crypto'
import type { CraftedAgent } from '@/lib/agent-types'
import { projectForgedAgentForPublic } from '@/lib/agents/forged-privacy-profile'
import { buildAgentContext } from '@/lib/agents/persona/build-agent-context'
import { formatPersonaBlock } from '@/lib/agents/persona/format-persona-block'
import { isMemWalConfigured, writeMemory, type WriteMemoryResult } from './memory'

export interface PersonaSnapshot {
  agentId: string
  name?: string
  /** The rich persona prompt (essence/beliefs/traits/quotes/voice). */
  personaBlock: string
  /** Stable persona hash (changes when the persona changes). */
  cacheKey: string
  capturedAt: string
}

/** Build a persona snapshot for an agent (null if the agent isn't found). */
export function buildPersonaSnapshot(agentId: string, capturedAt: string): PersonaSnapshot | null {
  const ctx = buildAgentContext(agentId)
  if (!ctx) return null
  const name = (ctx.agent as { name?: string } | undefined)?.name
  return { agentId, name, personaBlock: ctx.personaBlock, cacheKey: ctx.cacheKey, capturedAt }
}

export interface SnapshotResult {
  snapshot: PersonaSnapshot
  memory: WriteMemoryResult
}

/**
 * Snapshot an agent's persona and persist it to Walrus memory (encrypted via MemWal
 * when configured, else a raw Walrus blob). Returns the snapshot + the blob result.
 */
export async function snapshotAgentPersonaToWalrus(
  agentId: string,
  opts?: { namespace?: string; capturedAt?: string }
): Promise<SnapshotResult> {
  const capturedAt = opts?.capturedAt ?? new Date().toISOString()
  const snapshot = buildPersonaSnapshot(agentId, capturedAt)
  if (!snapshot) throw new Error(`agent not found: ${agentId}`)
  const namespace = opts?.namespace ?? `agent:${agentId}`
  const memory = await writeMemory({ content: JSON.stringify(snapshot), namespace })
  return { snapshot, memory }
}

/**
 * Determine whether Walrus writes must fail closed if MemWal E2EE encryption
 * is unavailable (instead of publishing plaintext to the public Walrus HTTP API).
 */
export function shouldRequireWalrusEncryption(_isRestrictedVessel = false): boolean {
  if (process.env.WALRUS_REQUIRE_ENCRYPTION === 'true') return true
  if (isMemWalConfigured()) return true
  if (
    process.env.NODE_ENV === 'production' &&
    process.env.WALRUS_ALLOW_PUBLIC_FALLBACK !== 'true'
  ) {
    return true
  }
  return false
}

/**
 * Snapshot any resolved CraftedAgent (including DB-forged vessels) to Walrus.
 * Fails closed when encryption is required/configured; when an unencrypted
 * HTTP fallback is explicitly permitted, restricted vessels strictly use the
 * public allow-list projection so private birth data never leaves the server.
 */
export async function snapshotCraftedAgentToWalrus(
  agent: CraftedAgent,
  opts?: {
    isRestrictedVessel?: boolean
    namespace?: string
    capturedAt?: string
    requireEncryption?: boolean
  }
): Promise<SnapshotResult> {
  const capturedAt = opts?.capturedAt ?? new Date().toISOString()
  const isEncrypted = isMemWalConfigured()
  const requireEncryption =
    opts?.requireEncryption ?? shouldRequireWalrusEncryption(opts?.isRestrictedVessel)
  const rawSource =
    opts?.isRestrictedVessel && !isEncrypted ? projectForgedAgentForPublic(agent) : agent
  const source: CraftedAgent = Array.isArray(rawSource.personality?.traits)
    ? rawSource
    : {
        ...rawSource,
        personality: {
          ...rawSource.personality,
          traits: [],
        },
      }
  const personaBlock = formatPersonaBlock(source)
  const cacheKey = createHash('sha256').update(personaBlock).digest('hex').slice(0, 16)
  const snapshot: PersonaSnapshot = {
    agentId: source.id,
    name: source.name,
    personaBlock,
    cacheKey,
    capturedAt,
  }
  const namespace = opts?.namespace ?? `agent:${source.id}`
  const memory = await writeMemory({
    content: JSON.stringify(snapshot),
    namespace,
    requireEncryption,
  })
  return { snapshot, memory }
}
