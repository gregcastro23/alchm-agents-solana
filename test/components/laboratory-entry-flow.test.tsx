import React from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConsciousnessLaboratoryChat } from '@/components/agents/consciousness-laboratory-chat'
import SynthesisChamberPage from '@/app/(app)/synthesis-chamber/page'
import type { CraftedAgent } from '@/lib/agent-types'
import { HISTORICAL_COUNCIL_PRESETS, MIXED_COUNCIL_PRESETS } from '@/lib/council-presets'
import { HISTORICAL_AGENTS } from '@/lib/agents/historical'

vi.mock('@/components/misc/unified-multi-agent-chat', () => ({
  default: ({ isOpen, initialAgents, customHeader, onClose, onSessionUpdate }: any) =>
    isOpen ? (
      <section aria-label="Active laboratory">
        {customHeader}
        <p data-testid="participants">{initialAgents.join(',')}</p>
        <button onClick={onClose}>Close laboratory</button>
        <button
          onClick={() =>
            onSessionUpdate({
              id: 'session-1',
              messages: [{ id: 'message-1', content: 'A real session message' }],
              agents: initialAgents,
            })
          }
        >
          Receive session
        </button>
      </section>
    ) : null,
}))

const roster = [...new Set(MIXED_COUNCIL_PRESETS.flatMap(preset => preset.historicalAgentIds))].map(
  id => ({ id, name: id, title: 'Historical thinker' })
) as CraftedAgent[]
const customRoster = Array.from({ length: 25 }, (_, index) => ({
  id: `historical-${index}`,
  name: `Thinker ${index}`,
  title: 'Philosopher',
})) as CraftedAgent[]

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('laboratory entry flow', () => {
  it('uses available historical agents in every published protocol', () => {
    const canonicalIds = new Set(HISTORICAL_AGENTS.map(agent => agent.id))
    const missing = [...HISTORICAL_COUNCIL_PRESETS, ...MIXED_COUNCIL_PRESETS].flatMap(preset =>
      preset.historicalAgentIds.filter(id => !canonicalIds.has(id))
    )
    expect(missing).toEqual([])
  })
  it('leaves the page unobstructed while closed', () => {
    render(
      <ConsciousnessLaboratoryChat isOpen={false} onClose={() => {}} historicalAgents={roster} />
    )
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('region', { name: 'Active laboratory' })).toBeNull()
  })

  it('opens the requested protocol on each visit', () => {
    const props = { isOpen: true, onClose: vi.fn(), historicalAgents: roster }
    const { rerender } = render(
      <ConsciousnessLaboratoryChat {...props} initialExperiment="creative-innovation-lab" />
    )
    expect(screen.getByTestId('participants').textContent).toContain('leonardo-da-vinci')
    rerender(<ConsciousnessLaboratoryChat {...props} initialExperiment="leadership-mastery" />)
    expect(screen.getByTestId('participants').textContent).toContain('machiavelli')
    expect(screen.getByTestId('participants').textContent).not.toContain('leonardo-da-vinci')
  })

  it('searches the full roster and retains mixed selections when starting a custom council', () => {
    render(
      <ConsciousnessLaboratoryChat
        isOpen
        initialExperiment="custom-synthesis"
        onClose={() => {}}
        historicalAgents={customRoster}
        maxAgents={2}
      />
    )
    fireEvent.change(screen.getByRole('textbox', { name: 'Search historical agents' }), {
      target: { value: 'Thinker 24' },
    })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Thinker 24' }))
    fireEvent.click(screen.getByRole('checkbox', { name: /Sun/ }))
    expect(screen.getByRole('checkbox', { name: /Moon/ })).toBeDisabled()
    expect(screen.getByRole('checkbox', { name: /Sun/ })).not.toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Start Custom Experiment' }))
    expect(screen.getByTestId('participants').textContent).toBe('historical-24,Sun')
  })

  it('dismisses the setup dialog with Escape', () => {
    const onClose = vi.fn()
    render(<ConsciousnessLaboratoryChat isOpen onClose={onClose} historicalAgents={roster} />)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('saves only an available session and acknowledges the snapshot', () => {
    const onExperimentComplete = vi.fn()
    render(
      <ConsciousnessLaboratoryChat
        isOpen
        initialExperiment="leadership-mastery"
        onClose={() => {}}
        historicalAgents={roster}
        onExperimentComplete={onExperimentComplete}
      />
    )
    expect(screen.getByRole('button', { name: 'Save snapshot' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Receive session' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save snapshot' }))
    expect(onExperimentComplete).toHaveBeenCalledWith(
      expect.objectContaining({
        experiment: expect.objectContaining({ id: 'leadership-mastery' }),
        session: expect.objectContaining({ id: 'session-1' }),
      })
    )
    expect(screen.getByRole('status').textContent).toContain('Snapshot saved')
  })

  it('connects a launch card to its exact council and exposes a saved snapshot on the page', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true, agents: roster }) })
    )
    render(<SynthesisChamberPage />)
    const launch = screen.getByRole('button', { name: 'Start Leadership Mastery Council' })
    await waitFor(() => expect(launch).toBeEnabled())
    fireEvent.click(launch)
    expect((await screen.findByTestId('participants')).textContent).toContain('machiavelli')
    fireEvent.click(screen.getByRole('button', { name: 'Receive session' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save snapshot' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close laboratory' }))
    expect(screen.getByRole('button', { name: 'Download snapshot' })).toBeEnabled()
    expect(screen.queryByTestId('participants')).toBeNull()
    let downloaded: Blob | undefined
    const revoke = vi.fn()
    vi.stubGlobal(
      'URL',
      class extends URL {
        static createObjectURL(blob: Blob) {
          downloaded = blob
          return 'blob:session-snapshot'
        }
        static revokeObjectURL = revoke
      }
    )
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    fireEvent.click(screen.getByRole('button', { name: 'Download snapshot' }))
    expect(click).toHaveBeenCalledOnce()
    expect(click.mock.instances[0].download).toMatch(/^alchm-laboratory-\d{4}-\d{2}-\d{2}\.json$/)
    const saved = await new Promise<string>(resolve => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.readAsText(downloaded!)
    })
    expect(JSON.parse(saved)).toEqual(
      expect.objectContaining({
        experiment: expect.objectContaining({ id: 'leadership-mastery' }),
        session: expect.objectContaining({
          messages: [{ id: 'message-1', content: 'A real session message' }],
        }),
      })
    )
    expect(revoke).toHaveBeenCalledWith('blob:session-snapshot')
    click.mockRestore()
  })

  it('offers a retry after roster failure and keeps planetary-only setup available', async () => {
    const fetchRoster = vi
      .fn()
      .mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValueOnce({ ok: true, json: async () => ({ success: true, agents: roster }) })
    vi.stubGlobal('fetch', fetchRoster)
    render(<SynthesisChamberPage />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Historical agents are unavailable')
    expect(screen.getByRole('button', { name: 'Build a custom council' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Retry roster' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Start Leadership Mastery Council' })).toBeEnabled()
    )
  })
})
