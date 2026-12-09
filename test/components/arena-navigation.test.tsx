import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ArenaPage from '@/app/(occult)/arena/page'

const navigation = vi.hoisted(() => ({ search: '', push: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: navigation.push }),
  useSearchParams: () => new URLSearchParams(navigation.search),
}))
vi.mock('@/components/alchemy/SynastryAssembly', () => ({
  SynastryAssembly: () => <p>Pairing content</p>,
}))
vi.mock('@/components/alchemy/DuelChat', () => ({ DuelChat: () => <p>Duel content</p> }))
vi.mock('@/components/alchemy/JingWordDuelClash', () => ({
  JingWordDuelClash: () => <p>Word and Jing content</p>,
}))

beforeEach(() => {
  navigation.search = ''
  navigation.push.mockClear()
})
afterEach(cleanup)

describe('arena navigation', () => {
  it('opens the requested view from a shared link and follows history changes', () => {
    navigation.search = 'view=clash'
    const { rerender } = render(<ArenaPage />)
    expect(screen.getByRole('tab', { selected: true }).textContent).toBe('Word & Jing Moves')
    expect(screen.getByRole('tabpanel').textContent).toBe('Word and Jing content')
    navigation.search = 'view=duel'
    rerender(<ArenaPage />)
    expect(screen.getByRole('tab', { selected: true }).textContent).toBe('Active Duel')
    navigation.search = 'view=clash'
    rerender(<ArenaPage />)
    expect(screen.getByRole('tabpanel').textContent).toBe('Word and Jing content')
  })

  it('updates the view without losing other link parameters or scrolling to the top', () => {
    navigation.search = 'agent=plato'
    render(<ArenaPage />)
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Active Duel' }), {
      button: 0,
      ctrlKey: false,
    })
    expect(navigation.push).toHaveBeenCalledWith('/arena?agent=plato&view=duel', { scroll: false })
  })

  it('provides a usable default for an unknown view', () => {
    navigation.search = 'view=missing'
    render(<ArenaPage />)
    expect(screen.getByRole('tab', { selected: true }).textContent).toBe('Synastry Pairing')
  })
})
