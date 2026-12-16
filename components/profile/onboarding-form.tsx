'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { LocationSearch, type LocationData } from '@/components/onboarding/LocationSearch'
import { BirthTimeRectifierModal } from '@/components/rectification/BirthTimeRectifierModal'
import type { RectifierApplyPayload } from '@/components/rectification/BirthTimeRectifierPanel'
import {
  formatUtcOffsetForBirthMoment,
  getSupportedTimezones,
  inferIanaTimezone,
  isValidIanaTimezone,
} from '@/lib/astrology/birth-timezone'
import { computeNatalBlueprint } from '@/lib/philosophers-stone/chart-blueprint'
import { Compass, Globe2, RotateCcw, Sparkles } from 'lucide-react'

type BirthInfoForm = {
  date: string // YYYY-MM-DD
  time: string // HH:MM
  latitude: number | null
  longitude: number | null
  locationName: string
  timezone: string
  name?: string
}

export default function ProfileOnboardingForm() {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [rectifierOpen, setRectifierOpen] = useState(false)
  const [rectifiedMeta, setRectifiedMeta] = useState<RectifierApplyPayload | null>(null)
  const [timezoneLocked, setTimezoneLocked] = useState(false)
  const [form, setForm] = useState<BirthInfoForm>({
    date: '',
    time: '12:00', // Default to noon
    latitude: null,
    longitude: null,
    locationName: '',
    timezone: 'UTC',
    name: '',
  })

  const supportedTimezones = useMemo(() => getSupportedTimezones(), [])

  const onChange =
    (key: 'date' | 'time' | 'name' | 'timezone') => (e: React.ChangeEvent<HTMLInputElement>) => {
      if (key === 'timezone') setTimezoneLocked(true)
      setForm(f => ({ ...f, [key]: e.target.value }))
    }

  const onLocationSelect = (location: LocationData) => {
    setForm(f => ({
      ...f,
      latitude: location.latitude,
      longitude: location.longitude,
      locationName: location.displayName,
      timezone: timezoneLocked
        ? f.timezone
        : inferIanaTimezone({
            latitude: location.latitude,
            longitude: location.longitude,
            city: location.city,
            state: location.state,
            country: location.country,
            displayName: location.displayName,
            timezone: location.timezone,
          }),
    }))
  }

  const offsetMeta = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date) || !/^\d{2}:\d{2}$/.test(form.time)) return null
    if (!isValidIanaTimezone(form.timezone)) return null
    const [y, m, d] = form.date.split('-').map(Number)
    const [hh, mm] = form.time.split(':').map(Number)
    return formatUtcOffsetForBirthMoment({
      year: y,
      monthOneBased: m,
      day: d,
      hour: hh,
      minute: mm,
      latitude: form.latitude ?? undefined,
      longitude: form.longitude ?? undefined,
      timezone: form.timezone,
      locationName: form.locationName,
    })
  }, [form.date, form.time, form.latitude, form.longitude, form.timezone, form.locationName])

  const liveBlueprint = useMemo(() => {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(form.date) ||
      !/^\d{2}:\d{2}$/.test(form.time) ||
      form.latitude === null ||
      form.longitude === null ||
      !isValidIanaTimezone(form.timezone)
    ) {
      return null
    }
    const [y, m, d] = form.date.split('-').map(Number)
    const [hh, mm] = form.time.split(':').map(Number)
    try {
      return computeNatalBlueprint({
        year: y,
        month: m,
        day: d,
        hour: hh,
        minute: mm,
        latitude: form.latitude,
        longitude: form.longitude,
        timezone: form.timezone,
      })
    } catch {
      return null
    }
  }, [form.date, form.time, form.latitude, form.longitude, form.timezone])

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    setSuccess(false)

    try {
      if (!form.date || !form.time) {
        throw new Error('Please provide both date and time')
      }

      // Validate date format
      const [y, m, d] = form.date.split('-').map(v => parseInt(v, 10))
      if (
        !y ||
        !m ||
        !d ||
        y < 1900 ||
        y > new Date().getFullYear() ||
        m < 1 ||
        m > 12 ||
        d < 1 ||
        d > 31
      ) {
        throw new Error('Please provide a valid birth date')
      }

      // Validate time format
      const [hh, mm] = form.time.split(':').map(v => parseInt(v, 10))
      if (isNaN(hh) || isNaN(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
        throw new Error('Please provide a valid birth time')
      }

      // Validate coordinates auto-derived from location
      if (form.latitude === null || form.longitude === null) {
        throw new Error('Please search and select your birth city/location')
      }

      const lat = form.latitude
      const lng = form.longitude
      if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        throw new Error('Please select a valid birth location with coordinates')
      }

      if (!isValidIanaTimezone(form.timezone)) {
        throw new Error('Please enter a valid IANA timezone (e.g. America/New_York)')
      }

      let res: Response
      if (rectifiedMeta && rectifiedMeta.workingTime === form.time) {
        res = await fetch('/api/rectify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'apply_profile',
            year: y,
            month: m,
            day: d,
            latitude: lat,
            longitude: lng,
            calendar: 'gregorian',
            locationName: form.locationName || 'Unknown Location',
            name: form.name || 'Explorer',
            evidence: rectifiedMeta.evidence,
            step_minutes: 3,
            allowUnconfirmed: !rectifiedMeta.isCalculationsEligible,
          }),
        })
      } else {
        const birthInfo = {
          year: y,
          month: m - 1, // zero-based month
          day: d,
          hour: hh,
          minute: mm,
          latitude: lat,
          longitude: lng,
          locationName: form.locationName || 'Unknown Location',
          timezone: form.timezone.trim(),
        }

        res = await fetch('/api/profile', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ birthInfo, name: form.name }),
        })
      }

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data?.error || `Server error: ${res.status}`)
      }

      setSuccess(true)
      setTimeout(() => {
        router.refresh()
      }, 1000) // Brief success message before refresh
    } catch (err: any) {
      setError(err?.message || 'Failed to save profile')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Card className="border border-purple-500/30 bg-black/60 backdrop-blur-md">
      <CardHeader>
        <CardTitle className="text-xl font-bold text-zinc-100">
          Complete your Alchm profile
        </CardTitle>
        <p className="text-sm text-zinc-400">
          Your birth details help us create your personalized alchemical chart and consciousness
          vector.
        </p>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <Label htmlFor="name" className="text-purple-200">
              Display Name
            </Label>
            <Input
              id="name"
              value={form.name}
              onChange={onChange('name')}
              placeholder="Your name"
              disabled={loading}
              className="bg-black/40 border-purple-500/30 text-zinc-100 placeholder:text-zinc-500"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="date" className="text-purple-200">
                Birth Date *
              </Label>
              <Input
                id="date"
                type="date"
                value={form.date}
                onChange={onChange('date')}
                required
                disabled={loading}
                max={new Date().toISOString().split('T')[0]}
                min="1900-01-01"
                className="bg-black/40 border-purple-500/30 text-zinc-100"
              />
            </div>
            <div>
              <Label htmlFor="time" className="text-purple-200">
                Birth Time *
              </Label>
              <Input
                id="time"
                type="time"
                value={form.time}
                onChange={onChange('time')}
                required
                disabled={loading}
                className="bg-black/40 border-purple-500/30 text-zinc-100"
              />
              <div className="mt-1 flex flex-wrap items-center justify-between gap-1">
                <p className="text-xs text-zinc-400">If unknown, noon (12:00) is default</p>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => setRectifierOpen(true)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-purple-300 hover:text-purple-200 underline"
                >
                  <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                  Unknown time? Rectify
                </button>
              </div>
              {rectifiedMeta && rectifiedMeta.workingTime === form.time && (
                <p className="mt-1.5 text-xs text-emerald-300">
                  Rectified: {rectifiedMeta.score.top_sign} (
                  {(rectifiedMeta.score.top_sign_probability * 100).toFixed(0)}%,{' '}
                  {rectifiedMeta.isCalculationsEligible ? 'calculation-eligible' : 'unconfirmed'})
                </p>
              )}
            </div>
          </div>

          <BirthTimeRectifierModal
            open={rectifierOpen}
            onClose={() => setRectifierOpen(false)}
            title="Estimate Your Unknown Birth Time"
            initialBirthDate={form.date}
            initialLocation={
              form.latitude !== null && form.longitude !== null
                ? {
                    name: form.locationName,
                    lat: form.latitude,
                    lon: form.longitude,
                  }
                : undefined
            }
            mode="embed"
            autoScan={Boolean(form.date && form.latitude !== null && form.longitude !== null)}
            onApply={result => {
              setForm(prev => ({ ...prev, time: result.workingTime }))
              setRectifiedMeta(result)
            }}
          />

          {/* Seamless Birth Location Search with Auto-Geocoding */}
          <div>
            <LocationSearch
              onLocationSelect={onLocationSelect}
              defaultValue={form.locationName}
              defaultLatitude={form.latitude ?? undefined}
              defaultLongitude={form.longitude ?? undefined}
              placeholder="Search birth city (e.g. Chicago, IL, London, Tokyo)..."
              label="Birth Location (City & State / Country)"
              disabled={loading}
              required
            />
          </div>

          {/* Birth Timezone */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <Label htmlFor="birth-timezone" className="text-purple-200">
                Birth Timezone (IANA) *
              </Label>
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setTimezoneLocked(false)
                  setForm(f => ({
                    ...f,
                    timezone: inferIanaTimezone({
                      latitude: f.latitude,
                      longitude: f.longitude,
                      displayName: f.locationName,
                    }),
                  }))
                }}
                className="inline-flex items-center gap-1 text-xs text-purple-300 hover:text-purple-200 underline"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Auto-detect
              </button>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <Input
                id="birth-timezone"
                list="onboarding-timezone-list"
                value={form.timezone}
                onChange={onChange('timezone')}
                disabled={loading}
                placeholder="America/New_York"
                className="flex-1 bg-black/40 border-purple-500/30 text-zinc-100 font-mono text-sm"
              />
              <datalist id="onboarding-timezone-list">
                {supportedTimezones.map(tz => (
                  <option key={tz} value={tz} />
                ))}
              </datalist>
              {offsetMeta && (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-purple-500/40 bg-purple-950/50 px-3 py-2 font-mono text-xs text-purple-200 whitespace-nowrap">
                  <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {offsetMeta.offsetLabel}
                </span>
              )}
            </div>
          </div>

          {/* Instant Live Big-3 Preview */}
          {liveBlueprint && (
            <div className="rounded-lg border border-purple-500/35 bg-purple-950/25 p-3.5">
              <div className="flex items-center justify-between text-xs font-mono text-purple-200 mb-2">
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Live Chart Preview
                </span>
                <span className="text-zinc-400">
                  {liveBlueprint.dominantElement} · {liveBlueprint.dominantModality}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded bg-black/40 border border-white/10 p-2">
                  <div className="text-amber-300 font-mono text-[10px]">☀️ Sun</div>
                  <div className="font-semibold text-white">{liveBlueprint.sunSign}</div>
                </div>
                <div className="rounded bg-black/40 border border-white/10 p-2">
                  <div className="text-cyan-300 font-mono text-[10px]">🌙 Moon</div>
                  <div className="font-semibold text-white">{liveBlueprint.moonSign}</div>
                </div>
                <div className="rounded bg-black/40 border border-white/10 p-2">
                  <div className="text-emerald-300 font-mono text-[10px]">↑ Rising</div>
                  <div className="font-semibold text-white">{liveBlueprint.ascendantSign}</div>
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 text-sm text-red-400 bg-red-950/40 border border-red-500/30 rounded-md">
              {error}
            </div>
          )}

          {success && (
            <div className="p-3 text-sm text-emerald-400 bg-emerald-950/40 border border-emerald-500/30 rounded-md">
              ✓ Profile saved successfully! Redirecting...
            </div>
          )}

          <Button
            type="submit"
            disabled={loading || success}
            className="w-full bg-purple-600 hover:bg-purple-500 text-white font-medium"
          >
            {loading ? 'Saving…' : success ? 'Saved!' : 'Save and Continue'}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
