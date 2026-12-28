import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PlanetaryAPIClient } from '@/lib/planetary-api-client'

const date = new Date('2026-12-27T00:00:00Z')
const position = { longitude: 0, latitude: -1, distance: 0.9, speed: -0.25 }
const batch = [
  { date: date.toISOString(), planet: 'Sun', position },
  { date: date.toISOString(), planet: 'Chiron', position: null },
]
const houses = { houses: Array.from({ length: 12 }, (_, i) => i * 30), ascendant: 0, mc: 270 }
const consciousness = {
  spirit: 12,
  essence: 10,
  matter: 8,
  substance: 4,
  monicaConstant: 0,
  planetaryInfluences: { sun: { element: 'fire', strength: 0.1 } },
  physicsVersion: 'esms-v2.0',
}
const available = [
  {
    id: 'sun',
    name: 'Sun',
    element: 'fire',
    alchemy: { spirit: 0, essence: 3, matter: 4, substance: 1 },
  },
]
const wanted = [
  { date, planet: 'Sun' },
  { date, planet: 'Chiron' },
]
const client = new PlanetaryAPIClient('https://api.example.test')
const fetchMock = vi.fn()
const ok = (data: unknown) => Response.json({ success: true, data })

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('Swiss Ephemeris client boundaries', () => {
  it('uses the position endpoint that serves raw longitude, latitude, speed and distance', async () => {
    fetchMock.mockResolvedValueOnce(ok({ sun: position }))
    expect(await client.getPlanetaryPositions(date, 0, 0, ['sun'])).toEqual({ sun: position })
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.test/api/planets/positions',
      expect.objectContaining({ method: 'POST' })
    )
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      latitude: 0,
      longitude: 0,
      planets: ['sun'],
    })
  })
  it.each([
    { sun: { ...position, longitude: '0' } },
    { sun: { ...position, speed: null } },
    { sun: { ...position, longitude: 360 } },
    [],
    null,
  ])('rejects malformed position payloads: %j', async data => {
    fetchMock.mockResolvedValueOnce(ok(data))
    await expect(client.getPlanetaryPositions(date)).rejects.toThrow(/response/i)
  })
  it('preserves ordered batch positions and genuine unavailable positions', async () => {
    fetchMock.mockResolvedValueOnce(ok(batch))
    expect(await client.getBatchPlanetaryPositions(wanted)).toEqual(batch)
  })
  it.each([
    [],
    [batch[1], batch[0]],
    [{ ...batch[0], date: '2025-01-01T00:00:00.000Z' }, batch[1]],
    [{ ...batch[0], position: { longitude: 2 } }, batch[1]],
  ])('rejects incomplete or mismatched batches: %j', async data => {
    fetchMock.mockResolvedValueOnce(ok(data))
    await expect(client.getBatchPlanetaryPositions(wanted)).rejects.toThrow(/response|batch/i)
  })
  it('accepts actual house, consciousness and available-planet payloads', async () => {
    fetchMock
      .mockResolvedValueOnce(ok(houses))
      .mockResolvedValueOnce(ok(consciousness))
      .mockResolvedValueOnce(ok(available))
    expect(await client.getHouseSystem(date, 0, 0)).toEqual(houses)
    expect(await client.calculateConsciousness(date)).toMatchObject(consciousness)
    expect(await client.getAvailablePlanets()).toEqual(available)
  })
  it.each([
    [() => client.getHouseSystem(date, 0, 0), { ...houses, houses: [0] }],
    [() => client.getHouseSystem(date, 0, 0), { ...houses, ascendant: '0' }],
    [() => client.calculateConsciousness(date), { ...consciousness, monicaConstant: null }],
    [
      () => client.calculateConsciousness(date),
      { ...consciousness, planetaryInfluences: { sun: { element: 'fire', strength: '0.1' } } },
    ],
    [() => client.getAvailablePlanets(), [{ ...available[0], alchemy: { spirit: 0 } }]],
    [() => client.getAvailablePlanets(), {}],
  ] as const)('rejects malformed endpoint payloads', async (invoke, payload) => {
    fetchMock.mockResolvedValueOnce(ok(payload))
    await expect(invoke()).rejects.toThrow(/response/i)
  })
  it('rejects a non-boolean success flag and exposes real backend errors', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ success: 'true', data: available }))
    await expect(client.getAvailablePlanets()).rejects.toThrow(/response/i)
    fetchMock.mockResolvedValueOnce(
      Response.json({ detail: 'Ephemeris unavailable' }, { status: 503 })
    )
    await expect(client.getPlanetaryPositions(date)).rejects.toThrow('Ephemeris unavailable')
  })
})
