'use client'

import { useMemo } from 'react'
import Link from 'next/link'
import { Box } from 'lucide-react'
import { AgentPortrait } from '@/components/agent-profile/AgentPortrait'
import { AgentPreviewDialog } from '@/components/agent-profile/AgentPreviewDialog'
import { ZONE_AGENTS_ID } from '@/components/staking/PentacleZoneAgents'
import type { ZoneAgentRoster } from '@/lib/pentacles/agent-map-roster'
import { starAltitude } from '@/lib/staking/visibility'
import { eclipticToHorizontal } from '@/lib/staking/astro'
import {
  ALL_ZONE_IDS,
  SPIRE_LABELS,
  SPIRE_TIPS,
  diskToScreen,
  zoneKind,
  zonePolygon,
  zoneScreenPath,
} from '@/lib/staking/pentacle-geometry'
import { ELEMENT_COLOR, PLANET_ELEMENT, PLANET_GLYPH } from '@/lib/staking/ui'
import type { ObserverLocation, StakeableStar, YieldRateBreakdown } from '@/lib/staking/types'
import type { PlanetSky, StarActivation } from '@/lib/staking/zone-pools'
import type { LiveZone } from '@/lib/spacetime/hooks/useLiveZones'

const CX = 300
const CY = 300
const R = 268

interface PentacleSkyMapProps {
  stars: StakeableStar[]
  zones: LiveZone[]
  yields: Map<number, YieldRateBreakdown>
  observer: ObserverLocation | null
  now: Date
  planetsSky: PlanetSky[]
  zoneBoost: Map<number, number>
  ascDeg: number
  activations: StarActivation[]
  selectedHipId: number | null
  selectedZoneId: number | null
  agentsByZone: ReadonlyMap<number, ZoneAgentRoster>
  onSelectStar: (hipId: number) => void
  onSelectZone: (zoneId: number) => void
  onInspectZone: (zoneId: number) => void
}

function altAzToScreen(altDeg: number, azDeg: number): [number, number] {
  const r = ((90 - altDeg) / 90) * R
  const t = (azDeg * Math.PI) / 180
  return [CX + r * Math.sin(t), CY - r * Math.cos(t)]
}

function magToRadius(mag: number): number {
  return Math.max(1.6, Math.min(7.5, 5.2 - mag))
}

export default function PentacleSkyMap({
  stars,
  zones,
  yields,
  observer,
  now,
  planetsSky = [],
  zoneBoost = new Map(),
  ascDeg,
  activations = [],
  selectedHipId,
  selectedZoneId,
  agentsByZone,
  onSelectStar,
  onSelectZone,
  onInspectZone,
}: PentacleSkyMapProps) {
  const zoneById = useMemo(() => new Map((zones ?? []).map(z => [z.zoneId, z])), [zones])
  const maxControl = useMemo(
    () => Math.max(1, ...(zones ?? []).map(z => Math.abs(z.control))),
    [zones]
  )
  const activatedIds = useMemo(() => new Set((activations ?? []).map(a => a.hipId)), [activations])
  const occupiedZones = useMemo(
    () => Array.from(agentsByZone).filter(([, roster]) => roster.seated.length > 0),
    [agentsByZone]
  )

  const placedStars = useMemo(() => {
    return stars.map(star => {
      let alt = 90
      let az = 0
      let visible = true
      if (observer) {
        const r = starAltitude(star.ra, star.dec, observer.lat, observer.lon, now)
        alt = r.altitudeDeg
        az = r.azimuthDeg
        visible = r.visible
      }
      const [x, y] = visible ? altAzToScreen(alt, az) : altAzToScreen(0, az)
      return { star, x: visible ? x : x, y, alt, visible }
    })
  }, [stars, observer, now])

  const ascScreen = useMemo(() => {
    if (!observer || !Number.isFinite(ascDeg)) return null
    const h = eclipticToHorizontal(ascDeg, observer, now)
    const [x, y] = altAzToScreen(Math.max(0, h.altDeg), h.azDeg)
    return { x, y, az: h.azDeg }
  }, [observer, ascDeg, now])

  const skyMap = (
    <svg
      viewBox="0 0 600 600"
      width="100%"
      style={{ maxWidth: 600, display: 'block', margin: '0 auto' }}
    >
      <defs>
        <radialGradient id="sky" cx="50%" cy="42%" r="65%">
          <stop offset="0%" stopColor="#161a3a" />
          <stop offset="60%" stopColor="#0b0d20" />
          <stop offset="100%" stopColor="#05060f" />
        </radialGradient>
        <filter id="glow" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="3.2" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <circle cx={CX} cy={CY} r={R} fill="url(#sky)" stroke="#2b2f55" strokeWidth={1.5} />
      <circle cx={CX} cy={CY} r={R * 0.66} fill="none" stroke="#1c2046" strokeWidth={1} />
      <circle cx={CX} cy={CY} r={R * 0.33} fill="none" stroke="#1c2046" strokeWidth={1} />

      {/* 11 canonical zones — tinted by owning planet's element + control, brightened by live boost. */}
      {ALL_ZONE_IDS.map(zoneId => {
        const z = zoneById.get(zoneId)
        const element = z?.owner ? PLANET_ELEMENT[z.owner] : null
        const fill = element ? ELEMENT_COLOR[element] : '#3a3f6b'
        const boost = zoneBoost.get(zoneId) ?? 1
        const ctrlOpacity = z ? 0.1 + 0.3 * (Math.abs(z.control) / maxControl) : 0.05
        const opacity = Math.min(0.6, ctrlOpacity + (boost - 1) * 0.18)
        const selected = zoneId === selectedZoneId
        return (
          <path
            key={zoneId}
            d={zoneScreenPath(zoneId, CX, CY, R)}
            fill={fill}
            fillOpacity={opacity}
            aria-current={selected ? 'true' : undefined}
            aria-controls={ZONE_AGENTS_ID}
            aria-label={`Select zone ${zoneId} · ${zoneKind(zoneId)}`}
            role="button"
            tabIndex={0}
            stroke={selected ? '#ffffff' : boost > 1.05 ? '#ffe9a8' : '#7a80c8'}
            strokeOpacity={selected ? 0.9 : boost > 1.05 ? 0.85 : 0.4}
            strokeWidth={boost > 1.05 || selected ? 1.6 : zoneKind(zoneId) === 'Crown' ? 1.2 : 0.7}
            style={{ cursor: 'pointer' }}
            onClick={() => onSelectZone(zoneId)}
            onKeyDown={event => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                onInspectZone(zoneId)
              }
            }}
          >
            <title>
              {`Zone ${zoneId} · ${zoneKind(zoneId)}${z?.owner ? ` · ${z.owner} (control ${z.control})` : ''}${boost > 1.05 ? ` · boost ×${boost.toFixed(2)}` : ''}`}
            </title>
          </path>
        )
      })}

      {/* Spire azimuth labels. */}
      {SPIRE_TIPS.map((tip, i) => {
        const [x, y] = diskToScreen(tip[0] * 1.06, tip[1] * 1.06, CX, CY, R)
        return (
          <text key={i} x={x} y={y + 3} textAnchor="middle" fontSize={10} fill="#6b72a8">
            {SPIRE_LABELS[i]}
          </text>
        )
      })}

      {/* Ascendant marker + rising line. */}
      {ascScreen && (
        <g>
          <line
            x1={CX}
            y1={CY}
            x2={ascScreen.x}
            y2={ascScreen.y}
            stroke="#ffd76a"
            strokeOpacity={0.5}
            strokeDasharray="3 4"
            strokeWidth={1.2}
          />
          <circle cx={ascScreen.x} cy={ascScreen.y} r={4} fill="#ffd76a" />
          <text
            x={ascScreen.x}
            y={ascScreen.y - 8}
            textAnchor="middle"
            fontSize={10}
            fill="#ffd76a"
          >
            ASC
          </text>
        </g>
      )}

      {/* Planets in their zones. */}
      {planetsSky.map(p => {
        if (p.zoneId < 0) return null
        const [x, y] = altAzToScreen(p.altDeg, p.azDeg)
        const color = ELEMENT_COLOR[p.element]
        return (
          <g key={p.planet}>
            <circle
              cx={x}
              cy={y}
              r={9}
              fill="#0b0d20"
              stroke={color}
              strokeWidth={1.4}
              opacity={0.92}
            />
            <text x={x} y={y + 4} textAnchor="middle" fontSize={12} fill={color}>
              {PLANET_GLYPH[p.planet]}
            </text>
          </g>
        )
      })}

      {/* Stars. */}
      {placedStars.map(({ star, x, y, alt, visible }) => {
        const selected = star.hipId === selectedHipId
        const activated = activatedIds.has(star.hipId)
        const color = ELEMENT_COLOR[star.element]
        const rad = magToRadius(star.magnitude)
        const apy = yields.get(star.hipId)?.apyPct ?? 0
        return (
          <g
            key={star.hipId}
            style={{ cursor: 'pointer' }}
            opacity={visible ? 1 : 0.26}
            onClick={() => onSelectStar(star.hipId)}
          >
            {activated && (
              <circle cx={x} cy={y} r={rad + 9} fill="none" stroke="#fff3b0" strokeWidth={1.6}>
                <animate
                  attributeName="r"
                  values={`${rad + 5};${rad + 12};${rad + 5}`}
                  dur="1.6s"
                  repeatCount="indefinite"
                />
                <animate
                  attributeName="stroke-opacity"
                  values="0.9;0.2;0.9"
                  dur="1.6s"
                  repeatCount="indefinite"
                />
              </circle>
            )}
            {selected && (
              <circle cx={x} cy={y} r={rad + 6} fill="none" stroke="#ffffff" strokeWidth={1.4} />
            )}
            <circle cx={x} cy={y} r={rad} fill={color} filter={visible ? 'url(#glow)' : undefined}>
              <title>
                {`${star.name} · ${star.element} → ${['Spirit', 'Essence', 'Matter', 'Substance'][star.esmsId]} · ${visible ? `${alt.toFixed(0)}° up` : 'set'}${activated ? ' · ON ASCENDANT' : ''} · ~${apy.toFixed(0)}% APY`}
              </title>
            </circle>
            {(selected || activated || star.magnitude < 0.6) && visible && (
              <text
                x={x + rad + 4}
                y={y + 4}
                fontSize={10}
                fill={activated ? '#fff3b0' : '#aeb4e8'}
              >
                {star.name}
              </text>
            )}
          </g>
        )
      })}

      <circle cx={CX} cy={CY} r={2} fill="#8b91d8" />
    </svg>
  )

  return (
    <div className="relative mx-auto max-w-[600px]">
      {skyMap}
      <div
        className="pointer-events-none absolute inset-0"
        role="group"
        aria-label="Seated agents by zone"
      >
        {occupiedZones.map(([zoneId, roster]) => {
          const [first, ...others] = roster.seated
          if (!first) return null
          const vertices = zonePolygon(zoneId)
          const [cx, cy] = diskToScreen(
            vertices.reduce((sum, [x]) => sum + x, 0) / vertices.length,
            vertices.reduce((sum, [, y]) => sum + y, 0) / vertices.length,
            CX,
            CY,
            R
          )
          const name = first.agent?.name ?? first.handle
          const selected = selectedZoneId === zoneId
          const marker = (
            <>
              <AgentPortrait
                src={first.agent?.portraitUrl}
                name={name}
                className={`h-10 w-10 rounded-full border-2 object-cover shadow-md shadow-black/70 sm:h-11 sm:w-11 ${selected ? 'border-amber-200' : 'border-violet-300/80'}`}
              />
              <span
                className={`absolute left-1/2 top-full z-10 mt-0.5 -translate-x-1/2 rounded bg-[#090b17]/95 px-1.5 py-0.5 text-center text-[10px] font-medium leading-tight text-white shadow-sm group-hover:block group-focus-visible:block sm:block ${selected || occupiedZones.length <= 4 ? 'block' : 'hidden'}`}
                style={{ width: 'max-content', maxWidth: '5.25rem' }}
              >
                {name}
              </span>
            </>
          )
          return (
            <div
              key={zoneId}
              className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 hover:z-30 focus-within:z-30 ${selected ? 'z-20' : 'z-10'}`}
              style={{ left: `${cx / 6}%`, top: `${cy / 6}%` }}
            >
              {first.agent ? (
                <Link
                  href={`/agent/${encodeURIComponent(first.agent.id)}`}
                  aria-label={`View ${name}’s profile`}
                  className="group relative block rounded-full focus-visible:outline focus-visible:outline-offset-2 focus-visible:outline-amber-200"
                  prefetch={false}
                >
                  {marker}
                </Link>
              ) : (
                <button
                  type="button"
                  aria-label={`Inspect ${name} in zone ${zoneId}`}
                  aria-controls={ZONE_AGENTS_ID}
                  className="group relative block rounded-full"
                  onClick={() => onInspectZone(zoneId)}
                >
                  {marker}
                </button>
              )}
              {first.agent?.modelUrl && (
                <AgentPreviewDialog key={first.agent.id} agent={first.agent} initialMedia="model">
                  <button
                    type="button"
                    aria-label={`Preview 3D model of ${name}`}
                    title="3D avatar preview"
                    className="absolute -left-3 -top-1 grid h-6 w-6 place-items-center rounded-full border border-violet-300/60 bg-[#211743] text-violet-100 hover:bg-violet-700 focus-visible:outline focus-visible:outline-offset-2 focus-visible:outline-amber-200"
                  >
                    <Box aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                </AgentPreviewDialog>
              )}
              {!!others.length && (
                <button
                  type="button"
                  onClick={() => onInspectZone(zoneId)}
                  aria-label={`Show all ${roster.seated.length} agents in zone ${zoneId}`}
                  aria-controls={ZONE_AGENTS_ID}
                  className="absolute -right-3 -top-1 grid h-6 min-w-6 place-items-center rounded-full border border-violet-300/60 bg-[#211743] px-1 text-[10px] font-bold text-white hover:bg-violet-700"
                >
                  +{others.length}
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
