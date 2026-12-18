import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AgentConsciousnessDetails } from '@/components/agent-profile/AgentConsciousnessDetails'

describe('agent Monica constant gauge', () => {
  it('distinguishes an uncomputed value from a computed zero', () => {
    const { container, rerender } = render(
      <AgentConsciousnessDetails monicaConstant={null} actions={[]} />
    )
    expect(screen.getByText('Not computed')).toBeVisible()
    expect(container.querySelectorAll('svg circle')).toHaveLength(1)

    rerender(<AgentConsciousnessDetails monicaConstant={0} actions={[]} />)
    expect(screen.getByText('0.00')).toBeVisible()
    expect(container.querySelectorAll('svg circle')).toHaveLength(2)
    const arc = container.querySelector('circle[stroke-dasharray]')
    expect(arc?.getAttribute('stroke-dashoffset')).toBe(arc?.getAttribute('stroke-dasharray'))
  })
})
