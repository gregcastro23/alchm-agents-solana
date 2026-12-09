import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { LiveVaultGallery } from '@/components/alchemy/LiveVaultGallery'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('keeps arena agent selection usable when the roster includes Planetary 12 metrics', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      json: async () => ({
        success: true,
        total: 1,
        agents: [
          {
            agentId: 'plato',
            name: 'Plato',
            level: 1,
            sacred7: {
              power: 60,
              resonance: 65,
              wisdom: 90,
              charisma: 70,
              intuition: 80,
              adaptability: 55,
              vitality: 50,
              solarAgency: 100,
              kineticAlignment: 99,
              jovianExpansion: 98,
            },
          },
        ],
      }),
    })
  )
  const onSelect = vi.fn()
  render(<LiveVaultGallery selectable onSelect={onSelect} />)
  const card = await screen.findByRole('button', { name: /Plato/ })
  expect(card.textContent).toContain('wisdom')
  expect(card.textContent).not.toContain('kineticAlignment')
  fireEvent.click(card)
  expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ agentId: 'plato' }))
})
