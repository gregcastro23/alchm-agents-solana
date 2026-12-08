import React from 'react'
import { TextEncoder, TextDecoder } from 'node:util'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConsciousnessLaboratoryChat } from '@/components/agents/consciousness-laboratory-chat'
import { UnifiedMultiAgentChat } from '@/components/misc/unified-multi-agent-chat'
import { HISTORICAL_AGENTS } from '@/lib/agents/historical'
import { MIXED_COUNCIL_PRESETS } from '@/lib/council-presets'
import type { ChatSession } from '@/lib/unified-agent-types'

const preset = MIXED_COUNCIL_PRESETS.find(preset => preset.id === 'leadership-mastery')!

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('council session flow', () => {
  it('saves a real streamed conversation with the preset coordinator and stable session identity', async () => {
    const agentId = preset.historicalAgentIds[0]
    const events = [
      ['agent_start', { agentId }],
      ['text', { agentId, text: 'Consider the consequences of your decision.' }],
      ['agent_complete', { agentId, metadata: { synthesizedInsights: ['Consider consequences'] } }],
      ['done', {}],
    ]
      .map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
      .join('')
    const read = vi
      .fn()
      .mockResolvedValueOnce({ done: false, value: new TextEncoder().encode(events) })
      .mockResolvedValue({ done: true })
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, body: { getReader: () => ({ read }) } })
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('TextDecoder', TextDecoder)
    const onSessionUpdate = vi.fn<(session: ChatSession) => void>()
    const onExperimentComplete = vi.fn()
    render(
      <ConsciousnessLaboratoryChat
        isOpen
        onClose={() => {}}
        historicalAgents={HISTORICAL_AGENTS}
        initialExperiment={preset.id}
        onSessionUpdate={onSessionUpdate}
        onExperimentComplete={onExperimentComplete}
      />
    )
    expect(screen.getByRole('checkbox', { name: 'Include Monica' })).toBeChecked()
    expect(screen.getByRole('combobox', { name: "Monica's role" })).toHaveValue(preset.monicaRole)
    expect(screen.getByRole('button', { name: 'Save snapshot' })).toBeDisabled()
    const input = screen.getByRole('textbox', { name: 'Message your council' })
    await waitFor(() => expect(input).toBeEnabled())
    fireEvent.change(input, { target: { value: 'How should I lead?' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }))
    await screen.findByText('Consider the consequences of your decision.')
    await waitFor(() => expect(input).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Save snapshot' }))
    const snapshot = onExperimentComplete.mock.calls[0][0]
    expect(
      snapshot.session.messages.map((message: { content: string }) => message.content)
    ).toEqual(['How should I lead?', 'Consider the consequences of your decision.'])
    expect(snapshot.session.insights).toEqual(['Consider consequences'])
    expect(snapshot.session.groupDynamics.consciousnessNetwork.groupConsciousness).toBeNull()
    const request = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(
      request.agents.find((agent: { type: string }) => agent.type === 'monica').monicaData.type
    ).toBe(preset.monicaRole)
    expect(new Set(onSessionUpdate.mock.calls.map(([session]) => session.id)).size).toBe(1)
    expect(onSessionUpdate.mock.calls.length).toBeLessThan(20)
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Insights' }), {
      button: 0,
      ctrlKey: false,
    })
    expect(await screen.findByText('Consider consequences')).toBeVisible()
  })

  it('updates the actual coordinator when its role changes and removes it when unchecked', async () => {
    const onSessionUpdate = vi.fn<(session: ChatSession) => void>()
    render(
      <UnifiedMultiAgentChat
        isOpen
        onClose={() => {}}
        initialMonicaIncluded
        initialMonicaRole="moderator"
        onSessionUpdate={onSessionUpdate}
      />
    )
    fireEvent.change(screen.getByRole('combobox', { name: "Monica's role" }), {
      target: { value: 'synthesizer' },
    })
    await waitFor(() => {
      const session = onSessionUpdate.mock.calls.at(-1)![0]
      expect(session.agents[0].monicaData?.type).toBe('synthesizer')
      expect(session.agents[0].monicaData?.capabilities.moderateDiscussion).toBe(false)
    })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Include Monica' }))
    expect(onSessionUpdate.mock.calls.at(-1)![0].agents).toEqual([])
  })

  it('honors the laboratory setting that disables Monica even for a preset', () => {
    const onSessionUpdate = vi.fn<(session: ChatSession) => void>()
    render(
      <ConsciousnessLaboratoryChat
        isOpen
        onClose={() => {}}
        historicalAgents={HISTORICAL_AGENTS}
        initialExperiment={preset.id}
        allowMonica={false}
        onSessionUpdate={onSessionUpdate}
      />
    )
    expect(screen.queryByRole('checkbox', { name: 'Include Monica' })).toBeNull()
    expect(
      onSessionUpdate.mock.calls.at(-1)![0].agents.some(agent => agent.type === 'monica')
    ).toBe(false)
  })

  it('shows a retryable failure when the server sends a stream error', async () => {
    const read = vi
      .fn()
      .mockResolvedValueOnce({
        done: false,
        value: new TextEncoder().encode('event: error\ndata: {"error":"Provider unavailable"}\n\n'),
      })
      .mockResolvedValue({ done: true })
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, body: { getReader: () => ({ read }) } })
    )
    vi.stubGlobal('TextDecoder', TextDecoder)
    render(
      <UnifiedMultiAgentChat
        isOpen
        onClose={() => {}}
        historicalAgents={HISTORICAL_AGENTS}
        initialAgents={[HISTORICAL_AGENTS[0].id]}
      />
    )
    const input = screen.getByRole('textbox', { name: 'Message your council' })
    await waitFor(() => expect(input).toBeEnabled())
    fireEvent.change(input, { target: { value: 'A question for the council' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }))
    expect(await screen.findByText(/there was an issue processing your message/)).toBeVisible()
    expect(input).toBeEnabled()
  })

  it('closes the conversation panel with Escape', () => {
    const onClose = vi.fn()
    render(<UnifiedMultiAgentChat isOpen onClose={onClose} />)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalledOnce()
  })
})
