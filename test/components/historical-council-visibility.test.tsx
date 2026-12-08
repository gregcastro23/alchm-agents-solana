import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HistoricalCouncilChat } from '@/components/misc/historical-council-chat'

vi.mock('@/components/misc/unified-multi-agent-chat', () => ({ default: () => null }))

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: vi.fn(() => null), setItem: vi.fn() })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('historical council entry flow', () => {
  it('leaves the gallery unobstructed until the council is opened', () => {
    render(<HistoricalCouncilChat isOpen={false} onClose={() => {}} historicalAgents={[]} />)
    expect(screen.queryByText('Choose Your Historical Council')).toBeNull()
  })

  it('dismisses the council picker when its parent closes it', () => {
    const onClose = vi.fn()
    const { rerender } = render(
      <HistoricalCouncilChat isOpen onClose={onClose} historicalAgents={[]} />
    )
    expect(screen.queryByText('Choose Your Historical Council')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Close', exact: true }))
    expect(onClose).toHaveBeenCalledOnce()
    rerender(<HistoricalCouncilChat isOpen={false} onClose={onClose} historicalAgents={[]} />)
    expect(screen.queryByText('Choose Your Historical Council')).toBeNull()
  })

  it('lets keyboard users dismiss the picker with Escape', () => {
    const onClose = vi.fn()
    render(<HistoricalCouncilChat isOpen onClose={onClose} historicalAgents={[]} />)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalledOnce()
  })
})
