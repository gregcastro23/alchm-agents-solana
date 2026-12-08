'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Flame,
  Globe,
  Layers,
  MessageSquare,
  RefreshCw,
  Send,
  Sparkles,
  Zap,
} from 'lucide-react'
import NatalWheelSvg, { type WheelBody } from '@/components/charts/natal-wheel-svg'
import { useSolarReturnCouncil } from '@/hooks/useSolarReturnCouncil'
import { DailyPlanetaryCouncil } from './daily-planetary-council'
import { ModeSwitcher } from './council-mode-switcher'
import { SolarReturnCouncilTurnSchema } from '@/lib/agents/council/solar-return-edition-schema'
import {
  COUNCIL_PLANETS,
  type CouncilPlanet,
  type CouncilSpeakerKey,
  type ShiftedRuler,
  type SolarReturnCouncilEdition,
  type SolarReturnCouncilTurn,
  type SolarReturnPlacementContext,
  type SolarReturnPlanetPlacement,
  type YearOverYearTelemetry,
} from '@/lib/agents/council/solar-return-types'

const CYCLE_PRESETS: ReadonlyArray<{ years: number; label: string; badge?: string }> = [
  { years: 1, label: '1Y Ago' },
  { years: 2, label: '2Y Ago' },
  { years: 3, label: '3Y Ago' },
  { years: 5, label: '5Y Ago' },
  { years: 7, label: '7Y', badge: 'Saturn Sq' },
  { years: 12, label: '12Y', badge: 'Jupiter Return' },
  { years: 19, label: '19Y', badge: 'Metonic' },
  { years: 29, label: '29Y', badge: 'Saturn Return' },
]

const MAX_YEARS_BACK = 50

const SPEAKER_STYLE: Record<CouncilSpeakerKey, { glyph: string; color: string }> = {
  gregory: { glyph: '✦', color: 'var(--violet)' },
  sun: { glyph: '☉', color: '#fbbf24' },
  moon: { glyph: '☽', color: '#cbd5e1' },
  mercury: { glyph: '☿', color: '#7bd1fa' },
  venus: { glyph: '♀', color: '#f472b6' },
  mars: { glyph: '♂', color: '#fb923c' },
  jupiter: { glyph: '♃', color: '#c084fc' },
  saturn: { glyph: '♄', color: '#a3b8a2' },
  uranus: { glyph: '♅', color: '#67e8f9' },
  neptune: { glyph: '♆', color: '#93c5fd' },
  pluto: { glyph: '♇', color: '#fda4af' },
}

const PLANET_GLYPH: Record<CouncilPlanet, string> = {
  Sun: '☉',
  Moon: '☽',
  Mercury: '☿',
  Venus: '♀',
  Mars: '♂',
  Jupiter: '♃',
  Saturn: '♄',
  Uranus: '♅',
  Neptune: '♆',
  Pluto: '♇',
}

function formatUtc(isoString: string): string {
  const date = new Date(isoString)
  if (isNaN(date.getTime())) return isoString
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function toWheelPositions(
  placements: Record<CouncilPlanet, SolarReturnPlanetPlacement>
): Record<string, WheelBody> {
  const out: Record<string, WheelBody> = {}
  for (const planet of COUNCIL_PLANETS) {
    const p = placements[planet]
    if (!p) continue
    out[planet] = {
      sign: p.sign,
      degree: p.degree,
      exactLongitude: p.longitude,
      isRetrograde: p.retrograde,
    }
  }
  return out
}

function DualSolarReturnWheels({
  telemetry,
  yearsAgo,
  anchorDate,
  onAskPlanet,
}: {
  telemetry: YearOverYearTelemetry
  yearsAgo: number
  anchorDate: string
  onAskPlanet?: (planet: CouncilPlanet) => void
}) {
  const [selectedPlanet, setSelectedPlanet] = useState<string | null>(null)
  const [showLedger, setShowLedger] = useState(false)

  const returnWheel = useMemo(
    () => toWheelPositions(telemetry.returnSky.positions),
    [telemetry.returnSky.positions]
  )
  const referenceWheel = useMemo(
    () => toWheelPositions(telemetry.referenceSky.positions),
    [telemetry.referenceSky.positions]
  )

  const returnYear = new Date(telemetry.returnSky.iso).getUTCFullYear()
  const refYear = new Date(telemetry.referenceSky.iso).getUTCFullYear()
  const activePlanetKey =
    selectedPlanet && COUNCIL_PLANETS.includes(selectedPlanet as CouncilPlanet)
      ? (selectedPlanet as CouncilPlanet)
      : null
  const selectedReturnPos = activePlanetKey ? telemetry.returnSky.positions[activePlanetKey] : null
  const selectedRefPos = activePlanetKey ? telemetry.referenceSky.positions[activePlanetKey] : null

  return (
    <div className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-headline-sm text-base text-amber-300 flex items-center gap-2">
            <Compass className="h-4 w-4 text-amber-400" />
            Solar Return Zodiac Wheels ({returnYear} vs {refYear})
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Click any planetary glyph on either wheel to compare its exact degree, retrograde
            motion, and sign dignity across cycles.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowLedger(prev => !prev)}
          aria-expanded={showLedger}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 font-mono text-[11px] text-secondary-foreground hover:border-amber-400/50 hover:text-foreground"
        >
          <span>{showLedger ? 'Hide 10-Planet Table' : 'View 10-Planet Table'}</span>
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${showLedger ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-amber-500/25 bg-background/90 p-4 flex flex-col items-center">
          <div className="w-full flex items-center justify-between text-xs mb-2">
            <span className="font-mono uppercase tracking-wider text-amber-300">
              {yearsAgo === 1 ? '1-Year Return Wheel' : `${yearsAgo}-Year Return (${returnYear})`}
            </span>
            <span className="font-mono text-[11px] text-muted-foreground">
              {formatUtc(telemetry.returnSky.iso)} UTC
            </span>
          </div>
          <NatalWheelSvg
            positions={returnWheel}
            size={268}
            selectedPlanet={selectedPlanet}
            onSelectPlanet={setSelectedPlanet}
            className="max-w-[268px] w-full h-auto"
          />
        </div>

        <div className="rounded-xl border border-cosmicViolet/25 bg-background/90 p-4 flex flex-col items-center">
          <div className="w-full flex items-center justify-between text-xs mb-2">
            <span className="font-mono uppercase tracking-wider text-cosmicViolet">
              {anchorDate ? `Anchor Sky (${refYear})` : `Current Sky (${refYear})`}
            </span>
            <span className="font-mono text-[11px] text-muted-foreground">
              {formatUtc(telemetry.referenceSky.iso)} UTC
            </span>
          </div>
          <NatalWheelSvg
            positions={referenceWheel}
            size={268}
            selectedPlanet={selectedPlanet}
            onSelectPlanet={setSelectedPlanet}
            className="max-w-[268px] w-full h-auto"
          />
        </div>
      </div>

      {activePlanetKey && selectedReturnPos && selectedRefPos && (
        <div className="rounded-xl border border-amber-400/35 bg-amber-500/[0.06] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-base text-amber-300">{PLANET_GLYPH[activePlanetKey]}</span>
            <span className="font-semibold text-foreground">{`${activePlanetKey} Cycle Shift`}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
            <span className="text-amber-200">
              {`${returnYear}: ${selectedReturnPos.sign} ${selectedReturnPos.degree.toFixed(1)}°${selectedReturnPos.retrograde ? ' ℞' : ''} (${selectedReturnPos.dignity})`}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-amber-400" />
            <span className="text-cosmicViolet">
              {`${refYear}: ${selectedRefPos.sign} ${selectedRefPos.degree.toFixed(1)}°${selectedRefPos.retrograde ? ' ℞' : ''} (${selectedRefPos.dignity})`}
            </span>
            {onAskPlanet && (
              <button
                type="button"
                onClick={() => onAskPlanet(activePlanetKey)}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-400/15 px-2.5 py-1 font-sans text-[11px] font-medium text-amber-200 hover:bg-amber-400/25"
              >
                <MessageSquare className="h-3 w-3" />
                <span>{`Ask ${activePlanetKey} about this shift`}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {showLedger && (
        <div className="overflow-x-auto rounded-xl border border-border/60 bg-background">
          <table className="w-full text-left font-mono text-xs">
            <thead>
              <tr className="border-b border-border/50 text-[10px] uppercase tracking-wider text-muted-foreground">
                <th className="px-3 py-2">Body</th>
                <th className="px-3 py-2 text-amber-300">{returnYear} Solar Return</th>
                <th className="px-3 py-2 text-cosmicViolet">{refYear} Reference</th>
                <th className="px-3 py-2">Sign Shift</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/30">
              {COUNCIL_PLANETS.map(planet => {
                const ret = telemetry.returnSky.positions[planet]
                const ref = telemetry.referenceSky.positions[planet]
                const shifted = ret.sign !== ref.sign
                return (
                  <tr
                    key={planet}
                    onClick={() => setSelectedPlanet(prev => (prev === planet ? null : planet))}
                    className="cursor-pointer hover:bg-white/[0.03]"
                  >
                    <td className="px-3 py-2 font-semibold text-foreground">
                      {`${PLANET_GLYPH[planet]} ${planet} Body`}
                    </td>
                    <td className="px-3 py-2 text-amber-200/90 tabular-nums">
                      {`${ret.sign} ${ret.degree.toFixed(1)}°${ret.retrograde ? ' ℞' : ''} · ${ret.dignity}`}
                    </td>
                    <td className="px-3 py-2 text-foreground tabular-nums">
                      {`${ref.sign} ${ref.degree.toFixed(1)}°${ref.retrograde ? ' ℞' : ''} · ${ref.dignity}`}
                    </td>
                    <td className="px-3 py-2">
                      {shifted ? (
                        <span className="rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] text-amber-200">
                          {`${ret.sign} → ${ref.sign}`}
                        </span>
                      ) : (
                        <span className="text-[10px] text-muted-foreground">Same Sign</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function HeroEchoCard({
  telemetry,
  yearsAgo = 1,
  anchorDate = '',
}: {
  telemetry: YearOverYearTelemetry
  yearsAgo?: number
  anchorDate?: string
}) {
  const { solarAlignment, returnSky, referenceSky } = telemetry
  const deltaLabel = `Δ < ${Math.max(0.001, solarAlignment.deltaArcminutes).toFixed(3)}'`
  const returnYear = new Date(returnSky.iso).getUTCFullYear()

  return (
    <div className="relative overflow-hidden rounded-2xl border border-amber-500/30 bg-gradient-to-b from-[#14120a] to-[#070709] p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-300">
          <span className="text-amber-400">☉</span>
          <span>Solar Return Conclave</span>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-lg border border-border/80 bg-card px-3 py-1 text-xs text-secondary-foreground">
          <Compass className="h-3.5 w-3.5 text-amber-400" />
          <span className="font-mono text-foreground">
            {solarAlignment.degree}° {solarAlignment.minute}&apos; {solarAlignment.sign}
          </span>
          <span className="text-amber-400/80">· Exact Match ({deltaLabel})</span>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-border/50 bg-[#0c0f12]/80 p-3">
          <p className="flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-amber-400/90">
            <Clock className="h-3.5 w-3.5" />{' '}
            {yearsAgo === 1
              ? '1 Year Ago (Historical Return)'
              : `${yearsAgo} Years Ago (${returnYear} Solar Return)`}
          </p>
          <p className="mt-1 font-headline-sm text-sm text-foreground">
            {formatUtc(returnSky.iso)} UTC
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Epoch coordinate alignment · {returnSky.quality}
          </p>
        </div>

        <div className="rounded-xl border border-border/50 bg-[#0c0f12]/80 p-3">
          <p className="flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-cosmicViolet">
            <Globe className="h-3.5 w-3.5" />{' '}
            {anchorDate ? `Anchor Sky (${anchorDate})` : 'Today (Reference Sky)'}
          </p>
          <p className="mt-1 font-headline-sm text-sm text-foreground">
            {formatUtc(referenceSky.iso)} UTC
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Current celestial baseline · {referenceSky.quality}
          </p>
        </div>
      </div>
    </div>
  )
}

function ShiftedRulersBadges({ rulers }: { rulers: ShiftedRuler[] }) {
  return (
    <div className="space-y-2">
      <h4 className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#7bd1fa]">
        <Zap className="h-3.5 w-3.5" /> Shifted Fast Rulers (Year-over-Year)
      </h4>
      <div className="flex flex-wrap gap-2">
        {rulers.map(ruler => {
          const glyph = PLANET_GLYPH[ruler.planet]
          return (
            <div
              key={ruler.planet}
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs ${
                ruler.shifted
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                  : 'border-border/60 bg-background/60 text-muted-foreground'
              }`}
            >
              <span className="font-semibold text-amber-400">
                {glyph} {ruler.planet}
              </span>
              {ruler.shifted ? (
                <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                  <span>{ruler.fromSign}</span>
                  <ArrowRight className="h-3 w-3 text-amber-400" />
                  <span className="text-cosmicViolet">{ruler.toSign}</span>
                </span>
              ) : (
                <span className="text-[11px] text-muted-foreground">
                  {ruler.fromSign} (Stationary)
                </span>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function ElementalSpectrumGauges({ telemetry }: { telemetry: YearOverYearTelemetry }) {
  const elements = [
    {
      key: 'fire',
      label: 'Fire',
      color: '#fb923c',
      ret: telemetry.returnSky.elements.percentages.fire,
      ref: telemetry.referenceSky.elements.percentages.fire,
    },
    {
      key: 'water',
      label: 'Water',
      color: '#7bd1fa',
      ret: telemetry.returnSky.elements.percentages.water,
      ref: telemetry.referenceSky.elements.percentages.water,
    },
    {
      key: 'earth',
      label: 'Earth',
      color: 'var(--violet)',
      ret: telemetry.returnSky.elements.percentages.earth,
      ref: telemetry.referenceSky.elements.percentages.earth,
    },
    {
      key: 'air',
      label: 'Air',
      color: '#cbd5e1',
      ret: telemetry.returnSky.elements.percentages.air,
      ref: telemetry.referenceSky.elements.percentages.air,
    },
  ]

  return (
    <div className="space-y-3">
      <h4 className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-cosmicViolet">
        <Flame className="h-3.5 w-3.5" /> Elemental Quad-Spectrum Contrast
      </h4>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {elements.map(el => (
          <div key={el.key} className="rounded-xl border border-border/50 bg-card p-3 text-xs">
            <div className="flex items-center justify-between font-medium">
              <span style={{ color: el.color }}>{el.label}</span>
              <span className="font-mono text-[11px] text-muted-foreground">
                {Math.round(el.ret * 100)}% return → {Math.round(el.ref * 100)}% today
              </span>
            </div>
            <div className="mt-2 space-y-1">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1b2018]">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.round(el.ret * 100)}%`,
                    backgroundColor: el.color,
                    opacity: 0.6,
                  }}
                />
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1b2018]">
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${Math.round(el.ref * 100)}%`, backgroundColor: el.color }}
                />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function ThermodynamicShiftCard({ telemetry }: { telemetry: YearOverYearTelemetry }) {
  const { thermodynamicDeltas, esmsDeltas } = telemetry
  const heatSign = thermodynamicDeltas.heat >= 0 ? '+' : ''
  const reactSign = thermodynamicDeltas.reactivity >= 0 ? '+' : ''

  return (
    <div className="rounded-xl border border-border/60 bg-card p-4 text-xs">
      <h4 className="flex items-center gap-2 font-mono uppercase tracking-wider text-amber-300">
        <Layers className="h-3.5 w-3.5" /> Thermodynamic & ESMS Balance Deltas
      </h4>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-lg bg-background p-2.5">
          <p className="text-[10px] text-muted-foreground">Heat Delta</p>
          <p className="mt-0.5 font-mono text-sm text-foreground">
            {heatSign}
            {thermodynamicDeltas.heat.toFixed(2)}
          </p>
        </div>
        <div className="rounded-lg bg-background p-2.5">
          <p className="text-[10px] text-muted-foreground">Reactivity</p>
          <p className="mt-0.5 font-mono text-sm text-foreground">
            {reactSign}
            {thermodynamicDeltas.reactivity.toFixed(2)}
          </p>
        </div>
        <div className="rounded-lg bg-background p-2.5">
          <p className="text-[10px] text-muted-foreground">Spirit / Essence</p>
          <p className="mt-0.5 font-mono text-sm text-foreground">
            {esmsDeltas.spirit >= 0 ? '+' : ''}
            {esmsDeltas.spirit.toFixed(1)} / {esmsDeltas.essence >= 0 ? '+' : ''}
            {esmsDeltas.essence.toFixed(1)}
          </p>
        </div>
        <div className="rounded-lg bg-background p-2.5">
          <p className="text-[10px] text-muted-foreground">Matter / Substance</p>
          <p className="mt-0.5 font-mono text-sm text-foreground">
            {esmsDeltas.matter >= 0 ? '+' : ''}
            {esmsDeltas.matter.toFixed(1)} / {esmsDeltas.substance >= 0 ? '+' : ''}
            {esmsDeltas.substance.toFixed(1)}
          </p>
        </div>
      </div>
    </div>
  )
}

function DualSkyComparisonStrip({ telemetry }: { telemetry: YearOverYearTelemetry }) {
  const [open, setOpen] = useState(true)

  return (
    <div className="rounded-2xl border border-border/80 bg-background/60 p-4 sm:p-5">
      <button
        type="button"
        onClick={() => setOpen(prev => !prev)}
        aria-expanded={open}
        aria-controls="dual-sky-comparison-details"
        aria-label="Toggle Year-over-Year Dual Sky Telemetry details"
        className="flex w-full items-center justify-between text-left text-sm text-secondary-foreground hover:text-foreground"
      >
        <span className="flex items-center gap-2 font-headline-sm text-base text-[#7bd1fa]">
          <Sparkles className="h-4 w-4 text-amber-400" />
          Year-over-Year Dual Sky Telemetry
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`h-4 w-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          id="dual-sky-comparison-details"
          className="mt-4 space-y-4 border-t border-border/60 pt-4"
        >
          <ShiftedRulersBadges rulers={telemetry.shiftedRulers} />
          <ElementalSpectrumGauges telemetry={telemetry} />
          <ThermodynamicShiftCard telemetry={telemetry} />
        </div>
      )}
    </div>
  )
}

function resolveTurnPlacementContext(
  turn: SolarReturnCouncilTurn,
  telemetry?: YearOverYearTelemetry
): SolarReturnPlacementContext | null {
  if (turn.placementContext) return turn.placementContext
  if (!telemetry || turn.speakerKey === 'gregory') return null
  const planet = COUNCIL_PLANETS.find(p => p.toLowerCase() === turn.speakerKey)
  if (!planet) return null
  const ret = telemetry.returnSky.positions[planet]
  const ref = telemetry.referenceSky.positions[planet]
  if (!ret || !ref) return null
  const aspect = telemetry.returnAspects?.find(a => a.bodyA === planet || a.bodyB === planet)
  const highlightAspect = aspect
    ? `${aspect.aspectName} ${aspect.bodyA === planet ? aspect.bodyB : aspect.bodyA}`
    : undefined
  const lunarPhase =
    planet === 'Moon' && telemetry.returnLunar && telemetry.referenceLunar
      ? `${telemetry.returnLunar.phase} → ${telemetry.referenceLunar.phase}`
      : undefined
  return {
    returnSign: ret.sign,
    referenceSign: ref.sign,
    returnRetrograde: ret.retrograde,
    referenceRetrograde: ref.retrograde,
    returnDignity: ret.dignity,
    referenceDignity: ref.dignity,
    highlightAspect,
    lunarPhase,
  }
}

function TurnCard({
  turn,
  telemetry,
}: {
  turn: SolarReturnCouncilTurn
  telemetry?: YearOverYearTelemetry
}) {
  const [expanded, setExpanded] = useState(false)
  const style = SPEAKER_STYLE[turn.speakerKey] || SPEAKER_STYLE.gregory
  const isHost = turn.speakerKey === 'gregory'
  const placementCtx = useMemo(
    () => resolveTurnPlacementContext(turn, telemetry),
    [turn, telemetry]
  )

  const hostRoleBadge =
    turn.role === 'opening'
      ? 'Opening Inception'
      : turn.role === 'integration'
        ? 'Midway Integration'
        : turn.role === 'closing'
          ? 'Conclave Synthesis'
          : 'Host'

  const motionBadge = placementCtx
    ? placementCtx.returnRetrograde && !placementCtx.referenceRetrograde
      ? '℞ → Direct'
      : !placementCtx.returnRetrograde && placementCtx.referenceRetrograde
        ? 'Direct → ℞'
        : placementCtx.returnRetrograde
          ? '℞ Station'
          : null
    : null

  return (
    <li
      className={`grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-3 gap-y-2 rounded-xl transition-colors sm:gap-x-4 ${
        isHost
          ? 'border border-cosmicViolet/20 bg-cosmicViolet/[0.03] p-4 sm:p-5'
          : 'border border-border/40 bg-card/80 p-4'
      }`}
    >
      <span
        aria-hidden="true"
        className="flex h-10 w-10 items-center justify-center rounded-xl border bg-background text-xl"
        style={{ color: style.color, borderColor: `${style.color}50` }}
      >
        {style.glyph}
      </span>

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="font-headline-sm text-sm font-semibold" style={{ color: style.color }}>
            {turn.speakerName}
          </span>

          {isHost && (
            <span className="rounded bg-cosmicViolet/10 px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider text-cosmicViolet">
              {hostRoleBadge}
            </span>
          )}

          {placementCtx && (
            <span
              data-testid={`placement-chip-${turn.id}`}
              className="inline-flex items-center gap-1 rounded border border-amber-400/25 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-200"
            >
              {placementCtx.returnSign === placementCtx.referenceSign
                ? `${placementCtx.returnSign} (Continuous)`
                : `${placementCtx.returnSign} → ${placementCtx.referenceSign}`}
            </span>
          )}

          {placementCtx && (
            <span className="rounded border border-border/60 bg-background px-2 py-0.5 font-mono text-[10px] text-secondary-foreground">
              {placementCtx.returnDignity === placementCtx.referenceDignity
                ? placementCtx.returnDignity
                : `${placementCtx.returnDignity} → ${placementCtx.referenceDignity}`}
            </span>
          )}

          {motionBadge && (
            <span className="rounded border border-purple-400/30 bg-purple-500/10 px-1.5 py-0.5 font-mono text-[10px] text-purple-200">
              {motionBadge}
            </span>
          )}

          {placementCtx?.highlightAspect && (
            <span className="rounded border border-[#7bd1fa]/30 bg-[#7bd1fa]/10 px-2 py-0.5 font-mono text-[10px] text-[#7bd1fa]">
              {placementCtx.highlightAspect}
            </span>
          )}

          {placementCtx?.lunarPhase && (
            <span className="rounded border border-slate-400/30 bg-slate-500/10 px-2 py-0.5 font-mono text-[10px] text-slate-200">
              {placementCtx.lunarPhase}
            </span>
          )}

          <span className="text-[10px] text-muted-foreground">
            {turn.provenance.source === 'grounded_briefing'
              ? 'Astronomical briefing'
              : 'Council voice'}
          </span>
        </div>

        <p className="mt-2 max-w-[82ch] whitespace-pre-wrap font-body-md text-sm leading-7 text-foreground">
          {turn.text}
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setExpanded(prev => !prev)}
            aria-expanded={expanded}
            aria-controls={`evidence-${turn.id}`}
            aria-label={`Toggle claim evidence for ${turn.speakerName}`}
            className="inline-flex items-center gap-1 rounded border border-border/60 bg-background px-2 py-1 text-[11px] text-secondary-foreground hover:border-[#7bd1fa]/60"
          >
            <span>Core claim</span>
            <ChevronDown
              aria-hidden="true"
              className={`h-3 w-3 transition-transform ${expanded ? 'rotate-180' : ''}`}
            />
          </button>

          {turn.coverageIds.map(topic => (
            <span
              key={topic}
              className="rounded bg-[#424936]/30 px-2 py-0.5 text-[10px] text-muted-foreground"
            >
              #{topic}
            </span>
          ))}
        </div>

        {expanded && (
          <div
            id={`evidence-${turn.id}`}
            className="mt-2.5 rounded-lg border border-[#7bd1fa]/30 bg-[#7bd1fa]/[0.04] p-3 text-xs leading-relaxed text-secondary-foreground"
          >
            <p className="font-medium text-[#7bd1fa]">Substantive Claim:</p>
            <p className="mt-0.5 text-foreground">{turn.newClaim}</p>
          </div>
        )}
      </div>
    </li>
  )
}

export { ModeSwitcher }

interface SolarChatExchange {
  question: string
  targetDelegate: CouncilSpeakerKey | null
  turns: SolarReturnCouncilTurn[]
}

function buildStarterPrompts(
  edition: SolarReturnCouncilEdition,
  yearsAgo: number
): Array<{ label: string; question: string; delegate?: CouncilSpeakerKey }> {
  const { telemetry } = edition
  const returnYear = new Date(telemetry.returnSky.iso).getUTCFullYear()
  const refYear = new Date(telemetry.referenceSky.iso).getUTCFullYear()
  const moonShift = telemetry.shiftedRulers.find(r => r.planet === 'Moon')
  const topAspect = telemetry.returnAspects?.[0]

  const prompts: Array<{ label: string; question: string; delegate?: CouncilSpeakerKey }> = []

  if (moonShift?.shifted) {
    prompts.push({
      label: `Moon: ${moonShift.fromSign} → ${moonShift.toSign}`,
      question: `How does Moon shifting from ${moonShift.fromSign} to ${moonShift.toSign} change my daily emotional rhythm?`,
      delegate: 'moon',
    })
  } else {
    const moonSign = telemetry.returnSky.positions.Moon.sign
    const phase = telemetry.returnLunar?.phase ?? 'return'
    prompts.push({
      label: `Moon in ${moonSign}`,
      question: `How does the ${phase} Moon in ${moonSign} shape my inner grounding across this cycle?`,
      delegate: 'moon',
    })
  }

  if (topAspect) {
    prompts.push({
      label: `${topAspect.bodyA} ${topAspect.aspectName} ${topAspect.bodyB}`,
      question: `What does ${topAspect.bodyA} holding a ${topAspect.aspectName.toLowerCase()} with ${topAspect.bodyB} ask of me between ${returnYear} and ${refYear}?`,
      delegate: topAspect.bodyA.toLowerCase() as CouncilSpeakerKey,
    })
  } else {
    prompts.push({
      label: `${telemetry.solarAlignment.sign} Solar Axis`,
      question: `How do I align my ${telemetry.solarAlignment.sign} solar return priorities with today's sky?`,
      delegate: 'sun',
    })
  }

  prompts.push({
    label: yearsAgo === 1 ? 'Carry Forward vs Release' : `${yearsAgo}Y Cycle Audit`,
    question: `What commitments from ${returnYear} are ready to mature or be released in ${refYear}?`,
    delegate: 'saturn',
  })

  return prompts
}

function SolarReturnChatPanel({
  edition,
  anchorDate,
  yearsAgo,
  selectedDelegate,
  onSelectDelegate,
  chatSectionRef,
}: {
  edition: SolarReturnCouncilEdition
  anchorDate: string
  yearsAgo: number
  selectedDelegate: CouncilSpeakerKey | null
  onSelectDelegate: (key: CouncilSpeakerKey | null) => void
  chatSectionRef?: React.RefObject<HTMLDivElement | null>
}) {
  const [question, setQuestion] = useState('')
  const [exchanges, setExchanges] = useState<SolarChatExchange[]>([])
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const requestRef = useRef<AbortController | null>(null)

  useEffect(() => {
    setExchanges([])
    setError(null)
    setSending(false)
    return () => requestRef.current?.abort()
  }, [edition.id])

  const starterPrompts = useMemo(() => buildStarterPrompts(edition, yearsAgo), [edition, yearsAgo])

  const submitQuestion = async (rawText: string, overrideDelegate?: CouncilSpeakerKey | null) => {
    const text = rawText.trim()
    if (!text || sending) return
    const activeDelegate = overrideDelegate !== undefined ? overrideDelegate : selectedDelegate

    const controller = new AbortController()
    requestRef.current = controller
    setSending(true)
    setError(null)

    try {
      const response = await fetch('/api/agents/council-solar-return/question', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          date: anchorDate || edition.date,
          yearsAgo,
          question: text,
          targetDelegate: activeDelegate ?? undefined,
          recentTurns: exchanges
            .flatMap(ex => ex.turns)
            .slice(-6)
            .map(t => ({
              id: t.id,
              speakerKey: t.speakerKey,
              speakerName: t.speakerName,
              text: t.text,
              newClaim: t.newClaim,
              speechAct: t.speechAct,
            })),
        }),
      })

      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(
          payload.error ||
            payload.message ||
            'The Solar Return Council could not answer right now. Please try again.'
        )
      }

      const parsedTurns = SolarReturnCouncilTurnSchema.array()
        .min(1)
        .max(6)
        .safeParse(payload.turns)
      if (!parsedTurns.success) {
        throw new Error('The council returned an unreadable reply. Please try again.')
      }

      if (controller.signal.aborted) return
      setExchanges(prev => [
        ...prev,
        {
          question: text,
          targetDelegate: activeDelegate,
          turns: parsedTurns.data as SolarReturnCouncilTurn[],
        },
      ])
      setQuestion('')
    } catch (reason) {
      if (!controller.signal.aborted) {
        setError(
          reason instanceof Error
            ? reason.message
            : 'Unable to reach the Solar Return Council right now.'
        )
      }
    } finally {
      if (requestRef.current === controller) {
        setSending(false)
        requestRef.current = null
      }
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    void submitQuestion(question)
  }

  return (
    <div
      ref={chatSectionRef}
      className="rounded-xl border border-border/70 bg-card p-4 sm:p-5 space-y-4"
    >
      <div>
        <h4 className="font-headline-sm text-sm text-[#7bd1fa]">
          Inquire into the Solar Return Conclave
        </h4>
        <p className="mt-1 text-xs text-muted-foreground">
          Address the whole circle or pick a specific planetary delegate to hear how this{' '}
          {yearsAgo === 1 ? '1-year' : `${yearsAgo}-year`} placement shift answers your question.
        </p>
      </div>

      {/* Delegate targeting pills */}
      <div
        className="flex flex-wrap items-center gap-1.5"
        role="group"
        aria-label="Target planetary delegate"
      >
        <button
          type="button"
          onClick={() => onSelectDelegate(null)}
          aria-pressed={selectedDelegate === null}
          className={`rounded-full border px-2.5 py-1 font-mono text-[11px] transition-colors ${
            selectedDelegate === null
              ? 'border-cosmicViolet bg-cosmicViolet/15 font-semibold text-cosmicViolet'
              : 'border-border/70 bg-background text-secondary-foreground hover:border-cosmicViolet/40'
          }`}
        >
          ✦ All Council
        </button>
        {COUNCIL_PLANETS.map(planet => {
          const key = planet.toLowerCase() as CouncilSpeakerKey
          const style = SPEAKER_STYLE[key]
          const active = selectedDelegate === key
          return (
            <button
              key={planet}
              type="button"
              onClick={() => onSelectDelegate(active ? null : key)}
              aria-pressed={active}
              aria-label={`Ask ${planet}`}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                active
                  ? 'border-amber-400 bg-amber-400/20 font-semibold text-amber-200'
                  : 'border-border/70 bg-background text-secondary-foreground hover:border-amber-400/40'
              }`}
            >
              <span style={{ color: style.color }}>{style.glyph}</span>
              <span>{planet}</span>
            </button>
          )
        })}
      </div>

      {/* Contextual starter prompts */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground mr-1">
          Try:
        </span>
        {starterPrompts.map(starter => (
          <button
            key={starter.label}
            type="button"
            disabled={sending}
            onClick={() => {
              if (starter.delegate) onSelectDelegate(starter.delegate)
              setQuestion(starter.question)
              void submitQuestion(starter.question, starter.delegate ?? selectedDelegate)
            }}
            className="rounded-lg border border-[#7bd1fa]/25 bg-[#7bd1fa]/[0.05] px-2.5 py-1 text-[11px] text-secondary-foreground hover:border-[#7bd1fa]/60 hover:text-foreground disabled:opacity-50"
          >
            {starter.label}
          </button>
        ))}
      </div>

      {/* Live multi-turn exchanges */}
      {exchanges.length > 0 && (
        <div className="space-y-4 border-t border-border/50 pt-4" aria-live="polite">
          {exchanges.map((exchange, idx) => (
            <div key={`${idx}-${exchange.question.slice(0, 16)}`} className="space-y-3">
              <div className="rounded-lg border border-amber-400/30 bg-amber-400/[0.05] p-3 text-xs text-foreground">
                <span className="font-mono text-[10px] uppercase tracking-wider text-amber-300 block mb-1">
                  {exchange.targetDelegate
                    ? `Your question to ${exchange.targetDelegate.charAt(0).toUpperCase() + exchange.targetDelegate.slice(1)}`
                    : 'Your question to the Solar Return Council'}
                </span>
                <p>{exchange.question}</p>
              </div>
              <ol className="space-y-2.5" aria-label="Solar Return Follow-Up Replies">
                {exchange.turns.map(turn => (
                  <TurnCard key={turn.id} turn={turn} telemetry={edition.telemetry} />
                ))}
              </ol>
            </div>
          ))}
        </div>
      )}

      {sending && (
        <div className="flex items-center gap-2 rounded-lg border border-border/50 bg-background px-3 py-2.5 text-xs text-amber-200">
          <RefreshCw className="h-3.5 w-3.5 animate-spin text-amber-400" />
          <span>
            Convening{' '}
            {selectedDelegate
              ? `${selectedDelegate.charAt(0).toUpperCase() + selectedDelegate.slice(1)} and council delegates`
              : 'the Solar Return delegates'}
            …
          </span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          type="text"
          value={question}
          onChange={e => setQuestion(e.target.value)}
          placeholder="Ask about your year-over-year elemental shift..."
          aria-label="Private question for the Solar Return Council"
          disabled={sending}
          className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground placeholder-muted-foreground focus:border-amber-400 focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={sending || !question.trim()}
          aria-label="Submit question to Solar Return Council"
          className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3.5 py-2 text-xs font-semibold text-[#050506] hover:bg-amber-300 disabled:opacity-50"
        >
          <Send className="h-3 w-3" />
          <span>{sending ? 'Sending…' : 'Ask'}</span>
        </button>
      </form>
    </div>
  )
}

export interface SolarReturnCouncilProps {
  initialEdition?: SolarReturnCouncilEdition | null
  defaultMode?: 'live' | 'solar-return'
  onModeSelect?: (mode: 'live' | 'solar-return') => void
  compact?: boolean
  onOpenCouncil?: () => void
}

export function SolarReturnCouncil({
  initialEdition,
  defaultMode = 'solar-return',
  onModeSelect,
  compact = false,
  onOpenCouncil,
}: SolarReturnCouncilProps) {
  const [activeMode, setActiveMode] = useState<'live' | 'solar-return'>(defaultMode)
  const [yearsAgo, setYearsAgo] = useState<number>(1)
  const [anchorDate, setAnchorDate] = useState<string>('')
  const [selectedDelegate, setSelectedDelegate] = useState<CouncilSpeakerKey | null>(null)
  const [voicedOverride, setVoicedOverride] = useState<SolarReturnCouncilEdition | null>(null)
  const [voicing, setVoicing] = useState(false)
  const chatSectionRef = useRef<HTMLDivElement | null>(null)

  const { state, refresh } = useSolarReturnCouncil({
    date: anchorDate || undefined,
    yearsAgo,
  })

  useEffect(() => {
    setVoicedOverride(null)
  }, [anchorDate, yearsAgo])

  const useInitial = Boolean(initialEdition && yearsAgo === 1 && !anchorDate)
  const baseEdition = useInitial ? initialEdition : state.edition
  const edition =
    voicedOverride && baseEdition && voicedOverride.id === baseEdition.id
      ? voicedOverride
      : baseEdition
  const loading = !useInitial && state.loading
  const error = !useInitial ? state.error : null
  const isBriefingOnly = Boolean(
    edition && edition.turns.every(t => t.provenance.source === 'grounded_briefing')
  )

  const refYear = useMemo(() => {
    if (anchorDate) {
      const parsed = new Date(`${anchorDate}T12:00:00Z`)
      if (!isNaN(parsed.getTime())) return parsed.getUTCFullYear()
    }
    if (edition?.referenceIso) {
      const parsed = new Date(edition.referenceIso)
      if (!isNaN(parsed.getTime())) return parsed.getUTCFullYear()
    }
    return new Date().getUTCFullYear()
  }, [anchorDate, edition?.referenceIso])

  const handleModeChange = (next: 'live' | 'solar-return') => {
    setActiveMode(next)
    onModeSelect?.(next)
  }

  const handleAskPlanet = (planet: CouncilPlanet) => {
    const key = planet.toLowerCase() as CouncilSpeakerKey
    setSelectedDelegate(key)
    chatSectionRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
  }

  const handleChannelVoice = async () => {
    if (!edition || voicing) return
    setVoicing(true)
    try {
      const res = await fetch('/api/agents/council-solar-return', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: anchorDate || edition.date,
          yearsAgo,
        }),
      })
      if (res.ok) {
        const json = await res.json()
        if (json?.edition) {
          setVoicedOverride(json.edition)
        }
      }
    } catch {
      // Non-fatal; keep showing placement-specific briefing
    } finally {
      setVoicing(false)
    }
  }

  if (activeMode === 'live') {
    return (
      <DailyPlanetaryCouncil
        compact={compact}
        onOpenCouncil={onOpenCouncil}
        activeCouncilMode="live"
        onCouncilModeChange={handleModeChange}
      />
    )
  }

  return (
    <section
      id="solar-return-council"
      aria-label="Solar Return Historical Planetary Council"
      className="rounded-3xl border border-border bg-background p-4 text-foreground sm:p-6 lg:p-8"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <ModeSwitcher mode={activeMode} onModeChange={handleModeChange} />
        <div className="flex flex-wrap items-center gap-2">
          {isBriefingOnly && (
            <button
              type="button"
              onClick={() => void handleChannelVoice()}
              disabled={voicing || loading}
              aria-label="Channel Live Council Voice"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-400/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-400/20 disabled:opacity-50"
            >
              <Sparkles className={`h-3 w-3 ${voicing ? 'animate-pulse' : ''}`} />
              <span>{voicing ? 'Channeling…' : 'Channel Live Voice'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
            aria-label="Refresh Solar Return Council Edition"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs text-secondary-foreground hover:text-foreground disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Multi-Year Solar Return Time Machine Controls */}
      <div className="mt-4 rounded-2xl border border-amber-500/25 bg-card p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setYearsAgo(prev => Math.min(MAX_YEARS_BACK, prev + 1))}
              disabled={yearsAgo >= MAX_YEARS_BACK || loading}
              aria-label="Step back one solar return year"
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground hover:border-amber-400/60 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5 text-amber-400" />
              <span>Older Year</span>
            </button>

            <label className="inline-flex items-center gap-2 rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-1.5 font-mono text-xs text-amber-200">
              <span>Cycle:</span>
              <select
                aria-label="Select Solar Return years back"
                value={yearsAgo}
                onChange={e => setYearsAgo(Number(e.target.value))}
                className="bg-transparent font-semibold text-amber-300 focus:outline-none"
              >
                {Array.from({ length: MAX_YEARS_BACK }, (_, i) => i + 1).map(yr => (
                  <option key={yr} value={yr} className="bg-card text-foreground">
                    {`-${yr} ${yr === 1 ? 'Year' : 'Years'} (${refYear - yr})`}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => setYearsAgo(prev => Math.max(1, prev - 1))}
              disabled={yearsAgo <= 1 || loading}
              aria-label="Step forward one solar return year"
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground hover:border-amber-400/60 disabled:opacity-40"
            >
              <span>Newer Year</span>
              <ChevronRight className="h-3.5 w-3.5 text-amber-400" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-secondary-foreground">
              <Calendar className="h-3.5 w-3.5 text-cosmicViolet" />
              <span className="font-mono text-[11px]">Anchor Date:</span>
              <input
                type="date"
                aria-label="Anchor date for Solar Return lookup"
                value={anchorDate}
                max={new Date().toISOString().slice(0, 10)}
                onChange={e => setAnchorDate(e.target.value)}
                className="bg-transparent font-mono text-xs text-foreground focus:outline-none"
              />
            </label>
            {(anchorDate || yearsAgo !== 1) && (
              <button
                type="button"
                onClick={() => {
                  setAnchorDate('')
                  setYearsAgo(1)
                }}
                className="rounded-lg border border-border px-2.5 py-1.5 font-mono text-[11px] text-cosmicViolet hover:border-cosmicViolet/50"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            Cycle Jumps:
          </span>
          {CYCLE_PRESETS.map(preset => {
            const active = yearsAgo === preset.years
            return (
              <button
                key={preset.years}
                type="button"
                onClick={() => setYearsAgo(preset.years)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                  active
                    ? 'border-amber-400 bg-amber-400/20 font-semibold text-amber-200'
                    : 'border-border/70 bg-background text-secondary-foreground hover:border-amber-400/40 hover:text-foreground'
                }`}
              >
                <span>{preset.label}</span>
                {preset.badge && (
                  <span className="text-[9px] text-amber-300/80">· {preset.badge}</span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      <div id="council-panel" className="mt-6 space-y-6">
        {edition ? (
          <>
            <HeroEchoCard
              telemetry={edition.telemetry}
              yearsAgo={edition.yearsAgo ?? yearsAgo}
              anchorDate={anchorDate}
            />

            <DualSolarReturnWheels
              telemetry={edition.telemetry}
              yearsAgo={edition.yearsAgo ?? yearsAgo}
              anchorDate={anchorDate}
              onAskPlanet={handleAskPlanet}
            />

            <div>
              <h2 className="font-headline-sm text-2xl text-foreground sm:text-3xl">
                {edition.title}
              </h2>
              <p className="mt-2 max-w-4xl text-sm leading-relaxed text-secondary-foreground">
                {edition.summary}
              </p>
            </div>

            <DualSkyComparisonStrip telemetry={edition.telemetry} />

            <div className="space-y-4">
              <h3 className="font-headline-sm text-base text-[#7bd1fa]">
                Round Table Historical Deliberation
              </h3>
              <ol className="space-y-3" aria-label="Solar Return Conclave Conversation">
                {edition.turns.map(turn => (
                  <TurnCard key={turn.id} turn={turn} telemetry={edition.telemetry} />
                ))}
              </ol>
            </div>

            <SolarReturnChatPanel
              edition={edition}
              anchorDate={anchorDate}
              yearsAgo={edition.yearsAgo ?? yearsAgo}
              selectedDelegate={selectedDelegate}
              onSelectDelegate={setSelectedDelegate}
              chatSectionRef={chatSectionRef}
            />
          </>
        ) : loading ? (
          <div className="flex items-center gap-3 py-12 text-sm text-muted-foreground">
            <RefreshCw className="h-4 w-4 animate-spin text-amber-400" />
            <span>
              Resolving {yearsAgo}-Year Solar Return ephemeris ({refYear - yearsAgo}) and convening
              delegates…
            </span>
          </div>
        ) : (
          <div role="alert" className="py-8 text-sm text-amber-200">
            {error || 'Solar return historical council is currently unavailable.'}
          </div>
        )}
      </div>
    </section>
  )
}
