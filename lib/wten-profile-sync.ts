export interface OutboundProfileBirthInfo {
  year: number
  month: number // 0-based (0 = Jan, 11 = Dec)
  day: number
  hour: number
  minute: number
  latitude: number
  longitude: number
  locationName: string
  timezone: string
}

export async function pushProfileChartToKitchen(params: {
  userId: string
  email?: string | null
  name?: string | null
  birthInfo: OutboundProfileBirthInfo
  utcDate: Date
}): Promise<{ synced: boolean; status?: number }> {
  const baseUrl = (
    process.env.ALCHM_KITCHEN_SYNC_URL ||
    process.env.NEXT_PUBLIC_ALCHM_KITCHEN_URL ||
    ''
  )
    .trim()
    .replace(/\/$/, '')
  const secret = (
    process.env.ALCHM_KITCHEN_SYNC_SECRET ||
    process.env.INTERNAL_API_SECRET ||
    ''
  ).trim()

  if (!baseUrl || !secret || !params.email) {
    return { synced: false }
  }

  const email = params.email.trim().toLowerCase()
  const { year, month, day, hour, minute, latitude, longitude, locationName, timezone } =
    params.birthInfo
  const dateTimeLocal = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`

  try {
    const res = await fetch(`${baseUrl}/api/internal/profile-sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Sync-Secret': secret,
      },
      body: JSON.stringify({
        source: 'planetary-agents',
        email,
        paUserId: params.userId,
        ...(params.name ? { name: params.name } : {}),
        birthInfo: params.birthInfo,
        birthData: {
          dateTime: dateTimeLocal,
          utcInstant: params.utcDate.toISOString(),
          latitude,
          longitude,
          location: locationName,
          timezone,
        },
      }),
      signal: AbortSignal.timeout(2500),
    })

    return { synced: res.ok, status: res.status }
  } catch (err) {
    console.warn('[wten-profile-sync] outbound sync skipped/failed:', err)
    return { synced: false }
  }
}
