import { Identity } from 'spacetimedb'
import { describe, expect, it } from 'vitest'
import { collectAgentMapZones, parsePentaclesMapZone } from '@/lib/pentacles/agent-map-zones'

const plato = Identity.fromString('1'.repeat(64))
const tesla = Identity.fromString('2'.repeat(64))
const curie = Identity.fromString('3'.repeat(64))
const other = Identity.fromString('4'.repeat(64))

describe('agent placement on the Pentacles map', () => {
  it('prefers active seats, falls back to queues, and keeps zone zero', () => {
    const placements = collectAgentMapZones(
      [
        { handle: 'Plato', identity: plato },
        { handle: 'Nikola Tesla', identity: tesla },
        { handle: 'Marie Curie', identity: curie },
      ],
      [
        { identity: plato, zoneId: 10 },
        { identity: tesla, zoneId: 0 },
        { identity: other, zoneId: 1 },
      ],
      [
        { tableId: 8n, occupant: plato, isHuman: false },
        { tableId: 9n, occupant: plato, isHuman: false },
        { tableId: 9n, occupant: tesla, isHuman: true },
        { tableId: 10n, occupant: curie, isHuman: false },
      ],
      [
        { tableId: 8n, zoneId: 2, state: { tag: 'Mustering' } },
        { tableId: 9n, zoneId: 6, state: { tag: 'Seated' } },
        { tableId: 10n, zoneId: 4, state: { tag: 'Resolved' } },
      ]
    )
    expect(placements).toEqual(
      new Map([
        [
          plato.toHexString(),
          { identity: plato.toHexString(), handle: 'Plato', zoneId: 6, state: 'seated' },
        ],
        [
          tesla.toHexString(),
          { identity: tesla.toHexString(), handle: 'Nikola Tesla', zoneId: 0, state: 'queued' },
        ],
      ])
    )
  })

  it('keeps distinct identities that share a handle and drops zones outside the map', () => {
    const placements = collectAgentMapZones(
      [
        { handle: 'Plato', identity: plato },
        { handle: 'PLATO', identity: other },
        { handle: 'Marie Curie', identity: curie },
      ],
      [
        { identity: plato, zoneId: 10 },
        { identity: other, zoneId: 3 },
        { identity: curie, zoneId: 12 },
      ],
      [],
      []
    )
    expect(placements).toEqual(
      new Map([
        [
          plato.toHexString(),
          { identity: plato.toHexString(), handle: 'Plato', zoneId: 10, state: 'queued' },
        ],
        [
          other.toHexString(),
          { identity: other.toHexString(), handle: 'PLATO', zoneId: 3, state: 'queued' },
        ],
      ])
    )
  })

  it('validates zone links, including both edges of the map', () => {
    expect(parsePentaclesMapZone('0')).toBe(0)
    expect(parsePentaclesMapZone('10')).toBe(10)
    for (const unsupported of ['11', '-1', '', '01', '2e0', ['4'], undefined]) {
      expect(parsePentaclesMapZone(unsupported)).toBeNull()
    }
  })
})
