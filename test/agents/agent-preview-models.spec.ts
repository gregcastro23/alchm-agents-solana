// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { getHistoricalAgent, HISTORICAL_AGENTS } from '@/lib/agents/historical'
import { AGENT_COURT_PREVIEW_IDS, getAgentPreview } from '@/lib/agents/agent-preview'

const historicalIds = HISTORICAL_AGENTS.map(agent => agent.id).filter(
  id => id !== 'greg-castro-1991'
)

describe('Agent Court preview models', () => {
  it('exports exactly the 71 historical Court figures', () => {
    expect(historicalIds).toHaveLength(71)
    expect(AGENT_COURT_PREVIEW_IDS).toEqual(new Set(historicalIds))
    expect(
      readdirSync(join(process.cwd(), 'public/avatars/court'))
        .filter(file => file.endsWith('.glb'))
        .sort()
    ).toEqual(historicalIds.map(id => `${id}.glb`).sort())
  })

  it.each(historicalIds)('serves the self-contained Court figure for %s', id => {
    const agent = getHistoricalAgent(id)!
    const { modelUrl } = getAgentPreview(agent)
    expect(modelUrl).toBe(`/avatars/court/${id}.glb`)

    const asset = readFileSync(join(process.cwd(), 'public', modelUrl!))
    expect(asset.toString('ascii', 0, 4)).toBe('glTF')
    expect(asset.readUInt32LE(4)).toBe(2)
    expect(asset.readUInt32LE(8)).toBe(asset.byteLength)
    expect(asset.toString('ascii', 16, 20)).toBe('JSON')

    const model = JSON.parse(asset.toString('utf8', 20, 20 + asset.readUInt32LE(12)))
    expect(model.nodes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ extras: { agentId: id, source: 'Pentacles Agent Court' } }),
        expect.objectContaining({ name: 'SculptedFaceMesh' }),
      ])
    )
    expect(model.meshes.length).toBeGreaterThan(1)
    expect(model.buffers).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ uri: expect.any(String) })])
    )
    expect(model.images ?? []).toEqual([])
  })

  it('preserves explicit model URLs and respects preview permissions', () => {
    const agent = getHistoricalAgent('plato')!
    expect(
      getAgentPreview({ ...agent, avatarModelUrl: '/models/authored-plato.glb' }).modelUrl
    ).toBe('/models/authored-plato.glb')
    expect(getAgentPreview(agent, undefined, false).modelUrl).toBeUndefined()
    expect(getAgentPreview(getHistoricalAgent('greg-castro-1991')!).modelUrl).toBeUndefined()
  })
})
