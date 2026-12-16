import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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

describe('multi-country geocoding timezone resolution', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('assigns per-result IANA timezones for Boston MA, Boston UK, and New Boston TX', async () => {
    vi.resetModules()
    const nominatimEntries = [
      {
        lat: '42.3588336',
        lon: '-71.0578303',
        display_name: 'Boston, Suffolk County, Massachusetts, United States',
        type: 'administrative',
        address: { city: 'Boston', state: 'Massachusetts', country: 'United States' },
      },
      {
        lat: '52.9776561',
        lon: '-0.0237985',
        display_name: 'Boston, Lincolnshire, England, United Kingdom',
        type: 'town',
        address: { town: 'Boston', state: 'England', country: 'United Kingdom' },
      },
      {
        lat: '33.4415086',
        lon: '-94.4196452',
        display_name: 'Boston, New Boston, Bowie County, Texas, United States',
        type: 'village',
        address: { village: 'Boston', state: 'Texas', country: 'United States' },
      },
    ]

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(nominatimEntries), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      )
    )

    const { searchGeocodeLocations } = await import('@/lib/services/geocoding-service')
    const results = await searchGeocodeLocations('Boston', 5)
    expect(results).toHaveLength(3)
    expect(results[0].timezone).toBe('America/New_York')
    expect(results[1].timezone).toBe('Europe/London')
    expect(results[2].timezone).toBe('America/Chicago')
  })
})

describe('internal cross-site profile-sync API (/api/internal/profile-sync)', () => {
  beforeEach(() => {
    vi.doUnmock('@/lib/services/natal-chart-storage')
    vi.doUnmock('@/lib/db')
    vi.doUnmock('@/lib/backend')
    vi.resetModules()
    vi.stubEnv('ALCHM_KITCHEN_SYNC_SECRET', 'test-sync-secret-value')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('rejects unauthenticated requests with 401 and supports POST + GET round-trip with shared secret', async () => {
    const userProfilesUpsert = vi.fn().mockResolvedValue({ id: 'up-1', userId: 'pa-user-1' })
    const profilesUpsert = vi.fn().mockResolvedValue({ id: 'p-1', userId: 'pa-user-1' })
    const syncPrimaryMock = vi.fn().mockResolvedValue({ id: 'chart-1', isPrimary: true })

    vi.doMock('@/lib/db', () => ({
      prisma: {
        $transaction: vi.fn(async (cb: any) => cb({})),
        users: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'pa-user-1',
            email: 'chef@alchm.kitchen',
            name: 'Chef Castro',
          }),
        },
        user_profiles: {
          upsert: userProfilesUpsert,
          findUnique: vi.fn().mockResolvedValue(null),
        },
        profiles: {
          upsert: profilesUpsert,
          findUnique: vi.fn().mockResolvedValue({
            userId: 'pa-user-1',
            name: 'Chef Castro',
            birthInfo: {
              year: 1990,
              month: 6,
              day: 15,
              hour: 14,
              minute: 30,
              latitude: 41.8781,
              longitude: -87.6298,
              locationName: 'Chicago, IL, USA',
              timezone: 'America/Chicago',
            },
          }),
        },
      },
    }))
    vi.doMock('@/lib/user-provisioning', () => ({
      provisionPaUser: vi.fn().mockResolvedValue({ id: 'pa-user-1', created: false }),
    }))
    vi.doMock('@/lib/backend', () => ({
      getAlchemicalQuantitiesLegacy: vi.fn().mockResolvedValue({
        'Alchemy Effects': {
          'Total Spirit': 2.1,
          'Total Essence': 2.4,
          'Total Matter': 1.9,
          'Total Substance': 2.0,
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
      getUserNatalCharts: vi.fn().mockResolvedValue([]),
    }))

    const mod = await import('@/app/api/internal/profile-sync/route')

    const unauthRes = await mod.GET(
      new Request('http://localhost/api/internal/profile-sync?email=chef@alchm.kitchen')
    )
    expect(unauthRes.status).toBe(401)

    const postRes = await mod.POST(
      new Request('http://localhost/api/internal/profile-sync', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-sync-secret': 'test-sync-secret-value',
        },
        body: JSON.stringify({
          email: 'chef@alchm.kitchen',
          name: 'Chef Castro',
          birthData: {
            dateTime: '1990-07-15T14:30',
            latitude: 41.8781,
            longitude: -87.6298,
            location: 'Chicago, IL, USA',
            timezone: 'America/Chicago',
          },
        }),
      })
    )
    expect(postRes.status).toBe(200)
    const postJson = await postRes.json()
    expect(postJson.ok).toBe(true)
    expect(postJson.birthInfo).toEqual(
      expect.objectContaining({
        year: 1990,
        month: 6, // 0-based July
        day: 15,
        hour: 14,
        minute: 30,
        locationName: 'Chicago, IL, USA',
        timezone: 'America/Chicago',
      })
    )

    const getRes = await mod.GET(
      new Request('http://localhost/api/internal/profile-sync?email=chef@alchm.kitchen', {
        headers: { 'x-sync-secret': 'test-sync-secret-value' },
      })
    )
    expect(getRes.status).toBe(200)
    const getJson = await getRes.json()
    expect(getJson.found).toBe(true)
    expect(getJson.birthData).toEqual(
      expect.objectContaining({
        dateTime: '1990-07-15T14:30',
        utcInstant: '1990-07-15T19:30:00.000Z',
        location: 'Chicago, IL, USA',
        timezone: 'America/Chicago',
      })
    )
  })

  it('prefers trimmed ALCHM_KITCHEN_SYNC_SECRET over INTERNAL_API_SECRET and rejects @agentic emails with 404 on POST', async () => {
    const provisionMock = vi.fn().mockResolvedValue({ id: 'pa-user-1', created: false })
    vi.doMock('@/lib/db', () => ({
      prisma: {
        $transaction: vi.fn(async (cb: any) => cb({})),
        users: {
          findUnique: vi.fn().mockResolvedValue(null),
        },
        user_profiles: { upsert: vi.fn(), findUnique: vi.fn().mockResolvedValue(null) },
        profiles: { upsert: vi.fn(), findUnique: vi.fn().mockResolvedValue(null) },
      },
    }))
    vi.doMock('@/lib/user-provisioning', () => ({ provisionPaUser: provisionMock }))
    vi.doMock('@/lib/backend', () => ({ getAlchemicalQuantitiesLegacy: vi.fn() }))
    vi.doMock('@/lib/services/natal-chart-storage', () => ({
      syncPrimaryNatalChartFromProfile: vi.fn(),
      getUserNatalCharts: vi.fn().mockResolvedValue([]),
    }))

    vi.stubEnv('ALCHM_KITCHEN_SYNC_SECRET', '  sync-secret-123  \n')
    vi.stubEnv('INTERNAL_API_SECRET', 'distinct-backend-secret')

    const mod = await import('@/app/api/internal/profile-sync/route')

    // When ALCHM_KITCHEN_SYNC_SECRET is set, distinct INTERNAL_API_SECRET must fail closed
    const wrongGet = await mod.GET(
      new Request('http://localhost/api/internal/profile-sync?email=chef@alchm.kitchen', {
        headers: { 'x-internal-secret': 'distinct-backend-secret' },
      })
    )
    expect(wrongGet.status).toBe(401)

    // Trimmed ALCHM_KITCHEN_SYNC_SECRET succeeds via X-Sync-Secret, X-Internal-Secret, and Bearer
    for (const headers of [
      { 'x-sync-secret': 'sync-secret-123' },
      { 'x-internal-secret': '  sync-secret-123 ' },
      { authorization: 'Bearer sync-secret-123' },
    ] as Array<Record<string, string>>) {
      const okGet = await mod.GET(
        new Request('http://localhost/api/internal/profile-sync?email=chef@alchm.kitchen', {
          headers,
        })
      )
      expect(okGet.status).toBe(200)
    }

    // Fallback to INTERNAL_API_SECRET when ALCHM_KITCHEN_SYNC_SECRET is blank
    vi.stubEnv('ALCHM_KITCHEN_SYNC_SECRET', '   ')
    const fallbackGet = await mod.GET(
      new Request('http://localhost/api/internal/profile-sync?email=chef@alchm.kitchen', {
        headers: { authorization: 'Bearer distinct-backend-secret' },
      })
    )
    expect(fallbackGet.status).toBe(200)

    // Non-destructive agentic sentinel guard on POST without DB provisioning
    const agenticPost = await mod.POST(
      new Request('http://localhost/api/internal/profile-sync', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-sync-secret': 'distinct-backend-secret',
        },
        body: JSON.stringify({
          email: 'parity-probe@agentic.alchm.kitchen',
          birthData: {
            dateTime: '1990-07-15T14:30',
            latitude: 41.8781,
            longitude: -87.6298,
            location: 'Chicago, IL',
            timezone: 'America/Chicago',
          },
        }),
      })
    )
    expect(agenticPost.status).toBe(404)
    expect(provisionMock).not.toHaveBeenCalled()
  })
})
