'use client'

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  Globe2,
  Layers,
  MapPin,
  Plus,
  RotateCcw,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react'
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

export interface SavedProfileChartSummary {
  id: string
  chartName: string
  birthDate: string
  birthTime: string
  birthLocation: {
    name: string
    lat: number
    lon: number
    timezone?: string
  }
  dominantElement: string
  isPrimary: boolean
}

export interface ProfileChartEditorModalProps {
  open: boolean
  onClose: () => void
  initialName: string
  initialBirthInfo: {
    year: number
    month: number // 0-based (0 = Jan, 11 = Dec)
    day: number
    hour: number
    minute: number
    latitude?: number
    longitude?: number
    locationName?: string
    timezone?: string
  }
  savedCharts?: SavedProfileChartSummary[]
  initialTab?: 'edit' | 'saved'
}

function toDateInputValue(year: number, monthZeroBased: number, day: number): string {
  return `${year}-${String(monthZeroBased + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function toTimeInputValue(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

function parseDateParts(
  dateStr: string
): { year: number; monthOneBased: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  if (!m) return null
  const year = parseInt(m[1], 10)
  const monthOneBased = parseInt(m[2], 10)
  const day = parseInt(m[3], 10)
  if (
    !Number.isFinite(year) ||
    !Number.isFinite(monthOneBased) ||
    !Number.isFinite(day) ||
    year < 1900 ||
    year > 2100 ||
    monthOneBased < 1 ||
    monthOneBased > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null
  }
  return { year, monthOneBased, day }
}

function parseTimeParts(timeStr: string): { hour: number; minute: number } | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim())
  if (!m) return null
  const hour = parseInt(m[1], 10)
  const minute = parseInt(m[2], 10)
  if (
    !Number.isFinite(hour) ||
    !Number.isFinite(minute) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null
  }
  return { hour, minute }
}

export function ProfileChartEditorModal({
  open,
  onClose,
  initialName,
  initialBirthInfo,
  savedCharts: initialSavedCharts = [],
  initialTab = 'edit',
}: ProfileChartEditorModalProps) {
  const router = useRouter()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const headingId = useId()
  const nameInputId = useId()
  const dateInputId = useId()
  const timeInputId = useId()
  const tzInputId = useId()
  const tzDatalistId = useId()
  const snapshotCheckboxId = useId()
  const snapshotNameId = useId()
  const dateErrorId = useId()
  const timeErrorId = useId()
  const tzErrorId = useId()

  const [activeTab, setActiveTab] = useState<'edit' | 'saved'>(initialTab)
  const [name, setName] = useState(initialName)
  const [date, setDate] = useState(() =>
    toDateInputValue(initialBirthInfo.year, initialBirthInfo.month, initialBirthInfo.day)
  )
  const [time, setTime] = useState(() =>
    toTimeInputValue(initialBirthInfo.hour, initialBirthInfo.minute)
  )
  const [latitude, setLatitude] = useState<number | null>(
    typeof initialBirthInfo.latitude === 'number' ? initialBirthInfo.latitude : null
  )
  const [longitude, setLongitude] = useState<number | null>(
    typeof initialBirthInfo.longitude === 'number' ? initialBirthInfo.longitude : null
  )
  const [locationName, setLocationName] = useState(initialBirthInfo.locationName || '')
  const [timezone, setTimezone] = useState(() =>
    inferIanaTimezone({
      latitude: initialBirthInfo.latitude,
      longitude: initialBirthInfo.longitude,
      displayName: initialBirthInfo.locationName,
      timezone: initialBirthInfo.timezone,
    })
  )
  const [timezoneLocked, setTimezoneLocked] = useState(false)
  const [saveSnapshotToCharts, setSaveSnapshotToCharts] = useState(false)
  const [snapshotChartName, setSnapshotChartName] = useState('')

  const [fieldErrors, setFieldErrors] = useState<{
    date?: string
    time?: string
    timezone?: string
    location?: string
  }>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [rectifierOpen, setRectifierOpen] = useState(false)
  const [rectifiedMeta, setRectifiedMeta] = useState<RectifierApplyPayload | null>(null)

  const [savedCharts, setSavedCharts] = useState<SavedProfileChartSummary[]>(initialSavedCharts)
  const [loadingCharts, setLoadingCharts] = useState(false)
  const [chartBusyId, setChartBusyId] = useState<string | null>(null)
  const [locationKey, setLocationKey] = useState(0)

  const supportedTimezones = useMemo(() => getSupportedTimezones(), [])

  // Reset draft form state whenever the dialog opens so it reflects current saved profile props
  useEffect(() => {
    if (!open) return
    setActiveTab(initialTab)
    setName(initialName)
    setDate(toDateInputValue(initialBirthInfo.year, initialBirthInfo.month, initialBirthInfo.day))
    setTime(toTimeInputValue(initialBirthInfo.hour, initialBirthInfo.minute))
    setLatitude(typeof initialBirthInfo.latitude === 'number' ? initialBirthInfo.latitude : null)
    setLongitude(typeof initialBirthInfo.longitude === 'number' ? initialBirthInfo.longitude : null)
    setLocationName(initialBirthInfo.locationName || '')
    setTimezone(
      inferIanaTimezone({
        latitude: initialBirthInfo.latitude,
        longitude: initialBirthInfo.longitude,
        displayName: initialBirthInfo.locationName,
        timezone: initialBirthInfo.timezone,
      })
    )
    setTimezoneLocked(false)
    setSaveSnapshotToCharts(false)
    setSnapshotChartName('')
    setFieldErrors({})
    setSubmitError(null)
    setStatusMessage(null)
    setRectifiedMeta(null)
    setLocationKey(k => k + 1)
  }, [open, initialTab, initialName, initialBirthInfo])

  useEffect(() => {
    setSavedCharts(initialSavedCharts)
  }, [initialSavedCharts])

  const loadSavedCharts = useCallback(async () => {
    setLoadingCharts(true)
    try {
      const res = await fetch('/api/user-natal-charts')
      if (!res.ok) return
      const data = await res.json()
      if (Array.isArray(data?.charts)) {
        setSavedCharts(
          data.charts.map((c: any) => ({
            id: String(c.id),
            chartName: String(c.chartName || 'Birth Chart'),
            birthDate: new Date(c.birthDate).toISOString(),
            birthTime: String(c.birthTime || '12:00'),
            birthLocation: {
              name: String(c.birthLocation?.name || 'Unknown Location'),
              lat:
                typeof c.birthLocation?.lat === 'number'
                  ? c.birthLocation.lat
                  : typeof c.birthLocation?.latitude === 'number'
                    ? c.birthLocation.latitude
                    : 0,
              lon:
                typeof c.birthLocation?.lon === 'number'
                  ? c.birthLocation.lon
                  : typeof c.birthLocation?.longitude === 'number'
                    ? c.birthLocation.longitude
                    : 0,
              ...(typeof c.birthLocation?.timezone === 'string' && c.birthLocation.timezone
                ? { timezone: c.birthLocation.timezone }
                : {}),
            },
            dominantElement: String(c.dominantElement || 'Fire'),
            isPrimary: Boolean(c.isPrimary),
          }))
        )
      }
    } catch {
      /* non-fatal */
    } finally {
      setLoadingCharts(false)
    }
  }, [])

  useEffect(() => {
    if (open) {
      void loadSavedCharts()
    }
  }, [open, loadSavedCharts])

  // Native <dialog> modal lifecycle
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal()
      } else {
        dialog.setAttribute('open', '')
      }
    } else if (!open && dialog.open) {
      if (typeof dialog.close === 'function') {
        dialog.close()
      } else {
        dialog.removeAttribute('open')
      }
    }
  }, [open])

  // Fallback for browsers without native <dialog closedby="any"> light-dismiss (Safari)
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || !open) return
    if ('closedBy' in HTMLDialogElement.prototype) return

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect()
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
    }

    let pressedOutside = false
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e)
    }
    const onPointerUp = (e: PointerEvent) => {
      if (!saving && pressedOutside && isOutside(e)) {
        onClose()
      }
      pressedOutside = false
    }

    dialog.addEventListener('pointerdown', onPointerDown)
    dialog.addEventListener('pointerup', onPointerUp)
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown)
      dialog.removeEventListener('pointerup', onPointerUp)
    }
  }, [open, saving, onClose])

  const offsetMeta = useMemo(() => {
    const d = parseDateParts(date)
    const t = parseTimeParts(time)
    if (!d || !t || !isValidIanaTimezone(timezone)) return null
    return formatUtcOffsetForBirthMoment({
      year: d.year,
      monthOneBased: d.monthOneBased,
      day: d.day,
      hour: t.hour,
      minute: t.minute,
      latitude: latitude ?? undefined,
      longitude: longitude ?? undefined,
      timezone,
      locationName,
    })
  }, [date, time, latitude, longitude, timezone, locationName])

  const liveBlueprint = useMemo(() => {
    const d = parseDateParts(date)
    const t = parseTimeParts(time)
    if (!d || !t || latitude === null || longitude === null || !isValidIanaTimezone(timezone)) {
      return null
    }
    try {
      return computeNatalBlueprint({
        year: d.year,
        month: d.monthOneBased,
        day: d.day,
        hour: t.hour,
        minute: t.minute,
        latitude,
        longitude,
        timezone,
      })
    } catch {
      return null
    }
  }, [date, time, latitude, longitude, timezone])

  const handleLocationSelect = (loc: LocationData) => {
    setLatitude(loc.latitude)
    setLongitude(loc.longitude)
    setLocationName(loc.displayName)
    setFieldErrors(prev => ({ ...prev, location: undefined }))
    if (!timezoneLocked) {
      const inferred = inferIanaTimezone({
        latitude: loc.latitude,
        longitude: loc.longitude,
        city: loc.city,
        state: loc.state,
        country: loc.country,
        displayName: loc.displayName,
        timezone: loc.timezone,
      })
      setTimezone(inferred)
      setFieldErrors(prev => ({ ...prev, timezone: undefined }))
    }
  }

  const handleAutoDetectTimezone = () => {
    const inferred = inferIanaTimezone({
      latitude,
      longitude,
      displayName: locationName,
    })
    setTimezone(inferred)
    setTimezoneLocked(false)
    setFieldErrors(prev => ({ ...prev, timezone: undefined }))
  }

  const validateDateField = (value: string): string | undefined => {
    const parsed = parseDateParts(value)
    if (!parsed) return 'Enter a valid birth date (YYYY-MM-DD, 1900 or later).'
    return undefined
  }

  const validateTimeField = (value: string): string | undefined => {
    const parsed = parseTimeParts(value)
    if (!parsed) return 'Enter a valid 24-hour birth time (HH:MM).'
    return undefined
  }

  const validateTimezoneField = (value: string): string | undefined => {
    if (!isValidIanaTimezone(value)) {
      return 'Select a valid IANA timezone (e.g. America/New_York, Europe/London).'
    }
    return undefined
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitError(null)
    setStatusMessage(null)

    const dateErr = validateDateField(date)
    const timeErr = validateTimeField(time)
    const tzErr = validateTimezoneField(timezone)
    const locErr =
      latitude === null || longitude === null
        ? 'Search and select a birth city so coordinates can be resolved.'
        : undefined

    if (dateErr || timeErr || tzErr || locErr) {
      setFieldErrors({ date: dateErr, time: timeErr, timezone: tzErr, location: locErr })
      setSubmitError(dateErr || timeErr || tzErr || locErr || 'Please fix the highlighted fields.')
      return
    }

    const d = parseDateParts(date)!
    const t = parseTimeParts(time)!
    setSaving(true)

    try {
      let res: Response
      if (rectifiedMeta && rectifiedMeta.workingTime === time) {
        res = await fetch('/api/rectify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'apply_profile',
            year: d.year,
            month: d.monthOneBased,
            day: d.day,
            latitude: latitude!,
            longitude: longitude!,
            calendar: 'gregorian',
            locationName: locationName || 'Unknown Location',
            name: name.trim() || undefined,
            evidence: rectifiedMeta.evidence,
            step_minutes: 3,
            allowUnconfirmed: !rectifiedMeta.isCalculationsEligible,
          }),
        })
      } else {
        res = await fetch('/api/profile', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: name.trim() || undefined,
            saveSnapshotToCharts,
            snapshotChartName: snapshotChartName.trim() || undefined,
            birthInfo: {
              year: d.year,
              month: d.monthOneBased - 1, // 0-based for /api/profile contract
              day: d.day,
              hour: t.hour,
              minute: t.minute,
              latitude: latitude!,
              longitude: longitude!,
              locationName: locationName || 'Unknown Location',
              timezone: timezone.trim(),
            },
          }),
        })
      }

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        throw new Error(errData?.error || `Failed to save birth chart (${res.status})`)
      }

      setStatusMessage('Birth chart updated! Recalculating your profile...')
      router.refresh()
      setTimeout(() => {
        onClose()
      }, 450)
    } catch (err: any) {
      setSubmitError(err?.message || 'Unable to save profile chart.')
    } finally {
      setSaving(false)
    }
  }

  const handleActivateSavedChart = async (chart: SavedProfileChartSummary) => {
    setChartBusyId(chart.id)
    setSubmitError(null)
    setStatusMessage(null)

    try {
      const parsedDate = new Date(chart.birthDate)
      if (Number.isNaN(parsedDate.getTime())) {
        throw new Error('Saved chart has an invalid birth date')
      }
      const parsedTime = parseTimeParts(chart.birthTime) ?? { hour: 12, minute: 0 }
      const resolvedTz = inferIanaTimezone({
        latitude: chart.birthLocation.lat,
        longitude: chart.birthLocation.lon,
        displayName: chart.birthLocation.name,
        timezone: chart.birthLocation.timezone,
      })

      const primaryRes = await fetch(`/api/user-natal-charts/${encodeURIComponent(chart.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'setPrimary' }),
      })
      if (!primaryRes.ok) {
        throw new Error('Could not set saved chart as primary')
      }

      const profileRes = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          birthInfo: {
            year: parsedDate.getUTCFullYear(),
            month: parsedDate.getUTCMonth(), // already 0-based
            day: parsedDate.getUTCDate(),
            hour: parsedTime.hour,
            minute: parsedTime.minute,
            latitude: chart.birthLocation.lat,
            longitude: chart.birthLocation.lon,
            locationName: chart.birthLocation.name,
            timezone: resolvedTz,
          },
        }),
      })
      if (!profileRes.ok) {
        const errData = await profileRes.json().catch(() => ({}))
        throw new Error(errData?.error || 'Could not apply saved chart to profile')
      }

      setStatusMessage(`Switched profile chart to "${chart.chartName}".`)
      router.refresh()
      setTimeout(() => {
        onClose()
      }, 450)
    } catch (err: any) {
      setSubmitError(err?.message || 'Failed to switch chart.')
    } finally {
      setChartBusyId(null)
    }
  }

  const handleSaveCurrentAsChart = async () => {
    const d = parseDateParts(date)
    const t = parseTimeParts(time)
    if (!d || !t || latitude === null || longitude === null) {
      setSubmitError('Enter valid birth date, time, and city before saving a chart snapshot.')
      return
    }
    setSaving(true)
    setSubmitError(null)
    try {
      const label =
        snapshotChartName.trim() || `${(locationName || 'Birth Chart').split(',')[0]} (${date})`
      const res = await fetch('/api/user-natal-charts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chartName: label,
          birthDate: `${d.year}-${String(d.monthOneBased).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`,
          birthTime: toTimeInputValue(t.hour, t.minute),
          birthLocation: {
            name: locationName || 'Unknown Location',
            lat: latitude,
            lon: longitude,
            timezone,
          },
        }),
      })
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        throw new Error(errData?.error || 'Could not save chart')
      }
      setStatusMessage(`Saved "${label}" to your charts.`)
      await loadSavedCharts()
    } catch (err: any) {
      setSubmitError(err?.message || 'Failed to save chart')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteSavedChart = async (chartId: string) => {
    setChartBusyId(chartId)
    setSubmitError(null)
    try {
      const res = await fetch(`/api/user-natal-charts/${encodeURIComponent(chartId)}`, {
        method: 'DELETE',
      })
      if (!res.ok) {
        throw new Error('Could not delete chart')
      }
      setSavedCharts(prev => prev.filter(c => c.id !== chartId))
      setStatusMessage('Chart removed.')
    } catch (err: any) {
      setSubmitError(err?.message || 'Failed to delete chart')
    } finally {
      setChartBusyId(null)
    }
  }

  const todayIso = new Date().toISOString().split('T')[0]

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      onCancel={e => {
        if (saving) {
          e.preventDefault()
        }
      }}
      onClose={() => {
        if (dialogRef.current) {
          dialogRef.current.returnValue = ''
        }
        onClose()
      }}
      {...({ closedby: saving ? 'none' : 'any' } as Record<string, string>)}
      className="profile-chart-dialog m-auto max-h-[92vh] w-[min(96vw,46rem)] overflow-y-auto rounded-2xl border border-cyan-400/25 bg-[#090d18] p-0 text-slate-100 shadow-2xl"
    >
      {open && (
        <div className="p-5 sm:p-7">
          {/* Header */}
          <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
            <div>
              <h1
                id={headingId}
                className="text-xl font-bold tracking-tight text-white flex items-center gap-2"
              >
                <Sparkles className="h-5 w-5 text-cyan-400" aria-hidden="true" />
                Manage Your Birth Chart
              </h1>
              <p className="mt-1 text-xs text-slate-400">
                Update your birth date, exact local time, city, or timezone — or switch between
                saved charts.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              aria-label="Close birth chart editor"
              className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-cyan-400 disabled:opacity-50"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {/* Mode Switcher */}
          <div
            className="mt-4 flex gap-2 border-b border-white/10 pb-3"
            role="tablist"
            aria-label="Chart editor sections"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'edit'}
              onClick={() => setActiveTab('edit')}
              className={`px-3.5 py-2 rounded-lg font-mono text-xs uppercase tracking-wider transition-all ${
                activeTab === 'edit'
                  ? 'bg-cyan-400/15 text-cyan-300 border border-cyan-400/40 font-bold'
                  : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
              }`}
            >
              Edit Birth Chart
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'saved'}
              onClick={() => setActiveTab('saved')}
              className={`px-3.5 py-2 rounded-lg font-mono text-xs uppercase tracking-wider transition-all inline-flex items-center gap-1.5 ${
                activeTab === 'saved'
                  ? 'bg-cyan-400/15 text-cyan-300 border border-cyan-400/40 font-bold'
                  : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
              }`}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              Saved Charts ({savedCharts.length})
            </button>
          </div>

          {/* Status & Error Banner */}
          {submitError && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-rose-500/40 bg-rose-950/50 px-4 py-3 text-sm text-rose-200"
            >
              {submitError}
            </div>
          )}
          {statusMessage && (
            <div
              role="status"
              aria-live="polite"
              className="mt-4 rounded-xl border border-emerald-500/40 bg-emerald-950/50 px-4 py-3 text-sm text-emerald-200 flex items-center gap-2"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              <span>{statusMessage}</span>
            </div>
          )}

          {activeTab === 'edit' ? (
            <form onSubmit={handleSaveProfile} className="mt-5 space-y-5" noValidate>
              {/* Display Name */}
              <div>
                <label
                  htmlFor={nameInputId}
                  className="block text-xs font-mono uppercase tracking-wider text-slate-300 mb-1.5"
                >
                  Display Name
                </label>
                <input
                  id={nameInputId}
                  name="displayName"
                  type="text"
                  autoComplete="name"
                  autoFocus
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="Explorer"
                  disabled={saving}
                  className="w-full rounded-lg border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/40"
                />
              </div>

              {/* Birth Date + Time */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor={dateInputId}
                    className="block text-xs font-mono uppercase tracking-wider text-slate-300 mb-1.5"
                  >
                    Birth Date{' '}
                    <span className="text-cyan-400" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <input
                    id={dateInputId}
                    name="birthDate"
                    type="date"
                    required
                    min="1900-01-01"
                    max={todayIso}
                    value={date}
                    disabled={saving}
                    aria-invalid={Boolean(fieldErrors.date)}
                    aria-describedby={fieldErrors.date ? dateErrorId : undefined}
                    onChange={e => {
                      const val = e.target.value
                      setDate(val)
                      if (fieldErrors.date && !validateDateField(val)) {
                        setFieldErrors(prev => ({ ...prev, date: undefined }))
                      }
                    }}
                    onBlur={e => {
                      const err = validateDateField(e.target.value)
                      setFieldErrors(prev => ({ ...prev, date: err }))
                    }}
                    className="w-full rounded-lg border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/40"
                  />
                  {fieldErrors.date && (
                    <p id={dateErrorId} className="mt-1 text-xs text-rose-300">
                      {fieldErrors.date}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor={timeInputId}
                    className="block text-xs font-mono uppercase tracking-wider text-slate-300 mb-1.5"
                  >
                    Local Birth Time{' '}
                    <span className="text-cyan-400" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <input
                    id={timeInputId}
                    name="birthTime"
                    type="time"
                    required
                    value={time}
                    disabled={saving}
                    aria-invalid={Boolean(fieldErrors.time)}
                    aria-describedby={fieldErrors.time ? timeErrorId : undefined}
                    onChange={e => {
                      const val = e.target.value
                      setTime(val)
                      if (fieldErrors.time && !validateTimeField(val)) {
                        setFieldErrors(prev => ({ ...prev, time: undefined }))
                      }
                    }}
                    onBlur={e => {
                      const err = validateTimeField(e.target.value)
                      setFieldErrors(prev => ({ ...prev, time: err }))
                    }}
                    className="w-full rounded-lg border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/40"
                  />
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-400">
                      Wall-clock time at birth place
                    </span>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => setRectifierOpen(true)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300 hover:text-cyan-200 underline"
                    >
                      <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                      Unknown time? Rectify
                    </button>
                  </div>
                  {fieldErrors.time && (
                    <p id={timeErrorId} className="mt-1 text-xs text-rose-300">
                      {fieldErrors.time}
                    </p>
                  )}
                  {rectifiedMeta && rectifiedMeta.workingTime === time && (
                    <p className="mt-1 text-xs text-emerald-300">
                      Rectified: {rectifiedMeta.score.top_sign} (
                      {(rectifiedMeta.score.top_sign_probability * 100).toFixed(0)}%)
                    </p>
                  )}
                </div>
              </div>

              {/* Birth Location */}
              <div>
                <LocationSearch
                  key={locationKey}
                  onLocationSelect={handleLocationSelect}
                  defaultValue={locationName}
                  defaultLatitude={latitude ?? undefined}
                  defaultLongitude={longitude ?? undefined}
                  label="Birth City & Country"
                  placeholder="Search birth city (e.g. Chicago, IL, London, Tokyo)..."
                  disabled={saving}
                  required
                />
                {fieldErrors.location && (
                  <p className="mt-1 text-xs text-rose-300">{fieldErrors.location}</p>
                )}
              </div>

              {/* Birth Timezone */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor={tzInputId}
                    className="block text-xs font-mono uppercase tracking-wider text-slate-300"
                  >
                    Birth Timezone (IANA){' '}
                    <span className="text-cyan-400" aria-hidden="true">
                      *
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={handleAutoDetectTimezone}
                    disabled={saving}
                    className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:text-cyan-200 underline"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    Auto-detect from location
                  </button>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <input
                    id={tzInputId}
                    name="birthTimezone"
                    list={tzDatalistId}
                    value={timezone}
                    disabled={saving}
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-invalid={Boolean(fieldErrors.timezone)}
                    aria-describedby={fieldErrors.timezone ? tzErrorId : undefined}
                    onChange={e => {
                      const val = e.target.value
                      setTimezone(val)
                      setTimezoneLocked(true)
                      if (fieldErrors.timezone && !validateTimezoneField(val)) {
                        setFieldErrors(prev => ({ ...prev, timezone: undefined }))
                      }
                    }}
                    onBlur={e => {
                      const err = validateTimezoneField(e.target.value)
                      setFieldErrors(prev => ({ ...prev, timezone: err }))
                    }}
                    placeholder="America/New_York"
                    className="flex-1 rounded-lg border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm font-mono text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/40"
                  />
                  <datalist id={tzDatalistId}>
                    {supportedTimezones.map(tz => (
                      <option key={tz} value={tz} />
                    ))}
                  </datalist>
                  {offsetMeta && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 font-mono text-xs text-cyan-200 whitespace-nowrap">
                      <Globe2 className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                      {offsetMeta.offsetLabel}
                    </span>
                  )}
                </div>
                {fieldErrors.timezone && (
                  <p id={tzErrorId} className="mt-1 text-xs text-rose-300">
                    {fieldErrors.timezone}
                  </p>
                )}
              </div>

              {/* Instant Live Blueprint Preview */}
              {liveBlueprint && (
                <div className="rounded-xl border border-cyan-400/25 bg-slate-900/70 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <span className="font-mono text-[10px] uppercase tracking-widest text-cyan-300 flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      Live Chart Preview
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {liveBlueprint.dominantElement} · {liveBlueprint.dominantModality} ·{' '}
                      {liveBlueprint.lunarPhase.phase}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    {(() => {
                      const sun = liveBlueprint.dignities.find(p => p.planet === 'Sun')
                      const moon = liveBlueprint.dignities.find(p => p.planet === 'Moon')
                      return (
                        <>
                          <div className="rounded-lg border border-white/10 bg-black/30 p-2.5">
                            <div className="font-mono text-[10px] text-amber-400 uppercase">
                              ☀️ Sun
                            </div>
                            <div className="mt-0.5 text-sm font-bold text-white">
                              {liveBlueprint.sunSign}
                            </div>
                            <div className="font-mono text-[10px] text-slate-400">
                              {sun ? `${sun.degree.toFixed(1)}°` : ''}
                            </div>
                          </div>
                          <div className="rounded-lg border border-white/10 bg-black/30 p-2.5">
                            <div className="font-mono text-[10px] text-cyan-400 uppercase">
                              🌙 Moon
                            </div>
                            <div className="mt-0.5 text-sm font-bold text-white">
                              {liveBlueprint.moonSign}
                            </div>
                            <div className="font-mono text-[10px] text-slate-400">
                              {moon ? `${moon.degree.toFixed(1)}°` : ''}
                            </div>
                          </div>
                          <div className="rounded-lg border border-white/10 bg-black/30 p-2.5">
                            <div className="font-mono text-[10px] text-emerald-400 uppercase">
                              ↑ Rising
                            </div>
                            <div className="mt-0.5 text-sm font-bold text-white">
                              {liveBlueprint.ascendantSign}
                            </div>
                            <div className="font-mono text-[10px] text-slate-400">
                              {liveBlueprint.ascendantDegree.toFixed(1)}° ASC
                            </div>
                          </div>
                        </>
                      )
                    })()}
                  </div>
                </div>
              )}

              {/* Optional snapshot copy */}
              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <input
                    id={snapshotCheckboxId}
                    type="checkbox"
                    checked={saveSnapshotToCharts}
                    disabled={saving}
                    onChange={e => setSaveSnapshotToCharts(e.target.checked)}
                    className="h-4 w-4 rounded border-white/25 accent-cyan-400"
                  />
                  <label
                    htmlFor={snapshotCheckboxId}
                    className="text-xs text-slate-300 cursor-pointer"
                  >
                    Also save an extra copy in Saved Charts
                  </label>
                </div>
                {saveSnapshotToCharts && (
                  <div>
                    <label
                      htmlFor={snapshotNameId}
                      className="block text-[11px] text-slate-400 mb-1"
                    >
                      Saved Chart Name (optional)
                    </label>
                    <input
                      id={snapshotNameId}
                      type="text"
                      value={snapshotChartName}
                      disabled={saving}
                      onChange={e => setSnapshotChartName(e.target.value)}
                      placeholder="e.g. Rectified Natal Chart"
                      className="w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={saving}
                  className="px-4 py-2.5 rounded-lg border border-white/15 bg-white/[0.03] hover:bg-white/[0.08] text-xs font-mono uppercase tracking-wider text-slate-300 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-lg bg-cyan-400 hover:brightness-110 text-slate-950 font-mono text-xs font-bold uppercase tracking-wider shadow-[0_0_15px_rgba(0,229,255,0.25)] disabled:opacity-50"
                >
                  {saving ? 'Recalculating…' : 'Save & Recalculate Chart'}
                </button>
              </div>
            </form>
          ) : (
            <div className="mt-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-400">
                  Switch your active profile blueprint to any saved natal chart, or snapshot your
                  current edits.
                </p>
                <button
                  type="button"
                  onClick={handleSaveCurrentAsChart}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-400/10 px-3 py-1.5 font-mono text-[11px] text-cyan-200 hover:bg-cyan-400/20 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Save Current as New Chart
                </button>
              </div>

              {loadingCharts && savedCharts.length === 0 ? (
                <div className="py-8 text-center text-xs font-mono text-slate-400">
                  Loading saved charts…
                </div>
              ) : savedCharts.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 text-center text-sm text-slate-400">
                  No saved natal charts yet. Saving your profile chart will create your primary
                  chart automatically.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {savedCharts.map(chart => {
                    const chartDate = new Date(chart.birthDate)
                    const dateLabel = Number.isNaN(chartDate.getTime())
                      ? 'Unknown date'
                      : `${chartDate.getUTCFullYear()}-${String(chartDate.getUTCMonth() + 1).padStart(2, '0')}-${String(chartDate.getUTCDate()).padStart(2, '0')}`
                    const isBusy = chartBusyId === chart.id
                    return (
                      <div
                        key={chart.id}
                        className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          chart.isPrimary
                            ? 'border-cyan-400/40 bg-cyan-400/[0.06]'
                            : 'border-white/10 bg-white/[0.02]'
                        }`}
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-sm text-white truncate">
                              {chart.chartName}
                            </span>
                            {chart.isPrimary && (
                              <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-mono uppercase bg-cyan-400/20 text-cyan-200 border border-cyan-400/30">
                                <Star className="h-3 w-3" aria-hidden="true" />
                                Primary
                              </span>
                            )}
                            <span className="rounded px-2 py-0.5 text-[10px] font-mono uppercase bg-white/5 text-slate-300 border border-white/10">
                              {chart.dominantElement}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono text-slate-400">
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="h-3 w-3" aria-hidden="true" />
                              {dateLabel}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" aria-hidden="true" />
                              {chart.birthTime}
                            </span>
                            <span className="inline-flex items-center gap-1 truncate">
                              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                              {chart.birthLocation.name}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleActivateSavedChart(chart)}
                            className="px-3 py-1.5 rounded-lg bg-cyan-400/15 hover:bg-cyan-400/25 border border-cyan-400/40 text-cyan-200 font-mono text-[11px] font-semibold uppercase tracking-wider disabled:opacity-50"
                          >
                            {isBusy ? 'Applying…' : 'Use for My Profile'}
                          </button>
                          {!chart.isPrimary && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDeleteSavedChart(chart.id)}
                              aria-label={`Delete ${chart.chartName}`}
                              className="p-2 rounded-lg border border-white/10 text-slate-400 hover:text-rose-300 hover:border-rose-500/40 hover:bg-rose-950/30 disabled:opacity-50"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          <BirthTimeRectifierModal
            open={rectifierOpen}
            onClose={() => setRectifierOpen(false)}
            title="Rectify Birth Time"
            initialBirthDate={date}
            initialLocation={
              latitude !== null && longitude !== null
                ? {
                    name: locationName,
                    lat: latitude,
                    lon: longitude,
                  }
                : undefined
            }
            mode="embed"
            autoScan={Boolean(date && latitude !== null && longitude !== null)}
            onApply={result => {
              setTime(result.workingTime)
              setRectifiedMeta(result)
              setFieldErrors(prev => ({ ...prev, time: undefined }))
            }}
          />
        </div>
      )}
    </dialog>
  )
}
