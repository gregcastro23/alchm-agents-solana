import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  computeMeanLunarNodes,
  formatUtcOffsetForBirthMoment,
  inferIanaTimezone,
} from '@/lib/astrology/birth-timezone'
import { generateAccurateHoroscope } from '@/lib/monica/horoscope-generator'

describe('birth-timezone inference, DST resolution, and lunar nodes', () => {
  it('infers canonical IANA timezones for US states, global cities, and longitude fallback', () => {
    expect(
      inferIanaTimezone({
        city: 'Boston',
        state: 'Massachusetts',
        country: 'United States',
        latitude: 42.3601,
        longitude: -71.0589,
      })
    ).toBe('America/New_York')

    expect(
      inferIanaTimezone({
        city: 'Austin',
        state: 'Texas',
        country: 'United States',
        latitude: 30.2672,
        longitude: -97.7431,
      })
    ).toBe('America/Chicago')

    expect(
      inferIanaTimezone({
        city: 'El Paso',
        state: 'Texas',
        country: 'United States',
        latitude: 31.7619,
        longitude: -106.485,
      })
    ).toBe('America/Denver')

    expect(
      inferIanaTimezone({
        city: 'Phoenix',
        state: 'Arizona',
        country: 'United States',
        latitude: 33.4484,
        longitude: -112.074,
      })
    ).toBe('America/Phoenix')

    expect(
      inferIanaTimezone({
        city: 'Los Angeles',
        state: 'California',
        country: 'United States',
        latitude: 34.0522,
        longitude: -118.2437,
      })
    ).toBe('America/Los_Angeles')

    expect(
      inferIanaTimezone({
        city: 'Seoul',
        country: 'South Korea',
        latitude: 37.5665,
        longitude: 126.978,
      })
    ).toBe('Asia/Seoul')

    // Longitude fallback uses POSIX Etc/GMT inverted sign: -75° -> UTC-5 -> Etc/GMT+5
    expect(
      inferIanaTimezone({
        latitude: 0,
        longitude: -75,
      })
    ).toBe('Etc/GMT+5')
  })

  it('resolves DST-aware UTC offsets and shifts Ascendant vs raw UTC', () => {
    const summerEdt = formatUtcOffsetForBirthMoment({
      year: 1990,
      monthOneBased: 7,
      day: 15,
      hour: 14,
      minute: 30,
      latitude: 40.7128,
      longitude: -74.006,
      timezone: 'America/New_York',
    })
    expect(summerEdt.utcOffsetHours).toBe(-4)
    expect(summerEdt.offsetLabel).toBe('UTC-4')
    expect(summerEdt.utcDate.toISOString()).toBe('1990-07-15T18:30:00.000Z')

    const winterEst = formatUtcOffsetForBirthMoment({
      year: 1990,
      monthOneBased: 1,
      day: 15,
      hour: 14,
      minute: 30,
      latitude: 40.7128,
      longitude: -74.006,
      timezone: 'America/New_York',
    })
    expect(winterEst.utcOffsetHours).toBe(-5)
    expect(winterEst.offsetLabel).toBe('UTC-5')
    expect(winterEst.utcDate.toISOString()).toBe('1990-01-15T19:30:00.000Z')

    const lonFallback = formatUtcOffsetForBirthMoment({
      year: 1990,
      monthOneBased: 6,
      day: 1,
      hour: 12,
      minute: 0,
      latitude: 0,
      longitude: -75,
    })
    expect(lonFallback.timezone).toBe('Etc/GMT+5')
    expect(lonFallback.utcOffsetHours).toBe(-5)
    expect(lonFallback.offsetLabel).toBe('UTC-5')

    const nyChart = generateAccurateHoroscope({
      year: 1990,
      month: 7,
      day: 15,
      hour: 14,
      minute: 30,
      latitude: 40.7128,
      longitude: -74.006,
      timezone: 'America/New_York',
    })
    const utcChart = generateAccurateHoroscope({
      year: 1990,
      month: 7,
      day: 15,
      hour: 14,
      minute: 30,
      latitude: 40.7128,
      longitude: -74.006,
      timezone: 'UTC',
    })
    expect(nyChart.tropical.Ascendant.Sign.label).not.toBe(utcChart.tropical.Ascendant.Sign.label)
  })

  it('computes astronomical mean lunar nodes 180° apart', () => {
    const nodes = computeMeanLunarNodes(new Date('1990-07-15T18:30:00.000Z'))
    const diff = Math.abs(nodes.northNode.longitude - nodes.southNode.longitude)
    expect(Math.round(diff)).toBe(180)
    expect(nodes.northNode.sign).toBeTruthy()
    expect(nodes.southNode.sign).toBeTruthy()
  })
})

describe('PATCH /api/profile persistence & primary chart sync', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('upserts prisma.profiles even when name is omitted and syncs primary natal chart', async () => {
    const userProfilesUpsert = vi.fn().mockResolvedValue({ id: 'up-1', userId: 'user-1' })
    const profilesUpsert = vi.fn().mockResolvedValue({ id: 'p-1', userId: 'user-1' })
    const syncPrimaryMock = vi.fn().mockResolvedValue({ id: 'chart-1', isPrimary: true })

    vi.doMock('@/lib/auth', () => ({
      auth: vi.fn().mockResolvedValue({
        user: { id: 'user-1', name: 'Astro Tester', email: 'test@example.com' },
      }),
    }))
    vi.doMock('@/lib/db', () => ({
      prisma: {
        user_profiles: { upsert: userProfilesUpsert, findUnique: vi.fn() },
        profiles: { upsert: profilesUpsert, findUnique: vi.fn() },
      },
    }))
    vi.doMock('@/lib/backend', () => ({
      getAlchemicalQuantitiesLegacy: vi.fn().mockResolvedValue({
        'Alchemy Effects': {
          'Total Spirit': 2.5,
          'Total Essence': 3.1,
          'Total Matter': 1.8,
          'Total Substance': 2.2,
        },
        'Dominant Element': 'Water',
        Heat: 0.4,
        Entropy: 0.3,
        Reactivity: 0.5,
        Energy: 0.6,
      }),
    }))
    vi.doMock('@/lib/services/natal-chart-storage', () => ({
      syncPrimaryNatalChartFromProfile: syncPrimaryMock,
      createNatalChart: vi.fn(),
      getUserNatalCharts: vi.fn().mockResolvedValue([]),
    }))

    const { PATCH } = await import('@/app/api/profile/route')
    const req = new Request('http://localhost/api/profile', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        birthInfo: {
          year: 1990,
          month: 0, // January (0-based)
          day: 15,
          hour: 22,
          minute: 15,
          latitude: 42.3601,
          longitude: -71.0589,
          locationName: 'Boston, MA, USA',
          timezone: 'America/New_York',
        },
      }),
    })

    const res = await PATCH(req)
    expect(res.status).toBe(200)

    expect(profilesUpsert).toHaveBeenCalledTimes(1)
    expect(profilesUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-1' },
        update: expect.objectContaining({
          birthInfo: expect.objectContaining({
            year: 1990,
            month: 0,
            day: 15,
            hour: 22,
            minute: 15,
            locationName: 'Boston, MA, USA',
            timezone: 'America/New_York',
          }),
        }),
      })
    )
    // Should not overwrite existing name when blank/omitted
    const updateArg = profilesUpsert.mock.calls[0][0].update
    expect(updateArg.name).toBeUndefined()

    expect(userProfilesUpsert).toHaveBeenCalledTimes(1)
    const upCall = userProfilesUpsert.mock.calls[0][0]
    // 22:15 EST (-5) on Jan 15 -> 03:15 UTC on Jan 16
    expect(upCall.update.birthDate.toISOString()).toBe('1990-01-16T03:15:00.000Z')
    expect(upCall.update.birthTime).toBe('22:15')
    expect(upCall.update.birthLocation).toEqual(
      expect.objectContaining({
        name: 'Boston, MA, USA',
        timezone: 'America/New_York',
      })
    )

    expect(syncPrimaryMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        birthTime: '22:15',
        birthLocation: expect.objectContaining({
          name: 'Boston, MA, USA',
          timezone: 'America/New_York',
        }),
      })
    )
    // Primary natal chart keeps calendar day UTC midnight (Jan 15)
    expect(syncPrimaryMock.mock.calls[0][0].birthDate.toISOString()).toBe(
      '1990-01-15T00:00:00.000Z'
    )
  })
})

describe('natal-chart-storage UTC calendar day preservation & recalculation', () => {
  beforeEach(() => {
    vi.doUnmock('@/lib/services/natal-chart-storage')
    vi.doUnmock('@/lib/auth')
    vi.doUnmock('@/lib/backend')
    vi.resetModules()
  })

  it('preserves UTC calendar date and recalculates placements on updateNatalChart', async () => {
    const findFirstMock = vi.fn().mockResolvedValue({
      id: 'chart-1',
      userId: 'user-1',
      chartName: 'Original',
      birthDate: new Date('1990-07-15T00:00:00.000Z'),
      birthTime: '12:00',
      birthLocation: {
        name: 'New York, NY',
        lat: 40.7128,
        lon: -74.006,
        timezone: 'America/New_York',
      },
      preferences: {},
    })
    const updateMock = vi.fn().mockImplementation(async ({ data }) => ({
      id: 'chart-1',
      userId: 'user-1',
      ...data,
    }))

    vi.doMock('@/lib/db', () => ({
      prisma: {
        userNatalChart: {
          findFirst: findFirstMock,
          update: updateMock,
        },
      },
    }))

    const { updateNatalChart } = await import('@/lib/services/natal-chart-storage')
    const updated = await updateNatalChart('chart-1', 'user-1', {
      birthDate: new Date('1995-12-25T00:00:00.000Z'),
      birthTime: '08:15',
      birthLocation: {
        name: 'Chicago, IL, USA',
        lat: 41.8781,
        lon: -87.6298,
        timezone: 'America/Chicago',
      },
    })

    expect(updateMock).toHaveBeenCalledTimes(1)
    const saved = updateMock.mock.calls[0][0].data
    expect(saved.birthDate.toISOString()).toBe('1995-12-25T00:00:00.000Z')
    expect(saved.birthTime).toBe('08:15')
    expect(Array.isArray(saved.planets)).toBe(true)
    // Dec 25 -> Sun must be Capricorn regardless of host local timezone
    const sun = saved.planets.find((p: any) => p.label === 'Sun')
    expect(sun?.sign).toBe('Capricorn')
    expect(updated.birthTime).toBe('08:15')
  })
})
