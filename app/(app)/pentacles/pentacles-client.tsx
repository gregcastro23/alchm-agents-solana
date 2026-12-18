'use client'

import { useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, Box } from 'lucide-react'
import useLiveEphemeris from '@/lib/spacetime/hooks/useLiveEphemeris'
import useLiveStars from '@/lib/spacetime/hooks/useLiveStars'
import useLiveZones from '@/lib/spacetime/hooks/useLiveZones'
import { useAgentMapZones } from '@/lib/spacetime/hooks/useAgentMapZones'
import PentacleSkyMap from '@/components/staking/PentacleSkyMap'
import { PentacleZoneAgents } from '@/components/staking/PentacleZoneAgents'
import { PENTACLES_COURT_URL } from '@/components/agent-profile/AgentPreviewDialog'
import type { AgentPreview } from '@/lib/agents/agent-preview'
import { groupPentaclesZoneAgents } from '@/lib/pentacles/agent-map-roster'
import StarStakePanel from '@/components/staking/StarStakePanel'
import ZonePoolsPanel from '@/components/staking/ZonePoolsPanel'
import ZonePoolLP from '@/components/staking/ZonePoolLP'
import CosmicWallet from '@/components/staking/CosmicWallet'
import SwapEssenceModal from '@/components/staking/SwapEssenceModal'
import ZoneDetailCard from '@/components/staking/ZoneDetailCard'
import ShootingStarToasts from '@/components/staking/ShootingStarToasts'
import PentaclesNetworkStatus from '@/components/staking/PentaclesNetworkStatus'
import useEsmsBalances from '@/lib/staking/useEsmsBalances'
import ConnectNav from './connect/ConnectNav'
import { VesselRatingRibbon } from '@/components/vessel/pentacle-rating-display'
import { rateStats, evaluateSeals, earnedSeals, type CoreStats } from '@/lib/agents/rating'
import { computeYieldRate } from '@/lib/staking/yield-rate'
import { deriveSky } from '@/lib/staking/zone-pools'
import { zoneForAltAz } from '@/lib/staking/pentacle-geometry'
import { starAltitude } from '@/lib/staking/visibility'
import { ALL_ELEMENTS, ELEMENT_COLOR, ESMS_LABEL } from '@/lib/staking/ui'
import type {
  Element,
  LivePlanet,
  NatalAffinity,
  ObserverLocation,
  PlanetName,
  StakeableStar,
  YieldRateBreakdown,
} from '@/lib/staking/types'

const DEFAULT_OBSERVER: ObserverLocation = { lat: 40.7128, lon: -74.006 } // NYC (EthGlobal)

export default function PentaclesClient({
  initialZoneId,
  agentRoster,
}: {
  initialZoneId: number | null
  agentRoster: readonly AgentPreview[]
}) {
  const { stars, isLive: starsLive } = useLiveStars()
  const { zones } = useLiveZones()
  const { planetaryPositions } = useLiveEphemeris()
  const liveAgentZones = useAgentMapZones()
  const placements = liveAgentZones.state === 'ready' ? liveAgentZones.placements : null
  const agentsByZone = useMemo(
    () => groupPentaclesZoneAgents(placements?.values() ?? [], agentRoster),
    [placements, agentRoster]
  )

  const [observer, setObserver] = useState<ObserverLocation | null>(DEFAULT_OBSERVER)
  const [geoState, setGeoState] = useState<'idle' | 'ok' | 'denied'>('idle')
  const [natalElement, setNatalElement] = useState<Element | ''>('')
  const [selectedHipId, setSelectedHipId] = useState<number | null>(null)
  const [selectedZoneId, setSelectedZoneId] = useState(initialZoneId)
  const [now, setNow] = useState<Date>(() => new Date(0))
  const [swapOpen, setSwapOpen] = useState(false)

  const esms = useEsmsBalances()

  // Tick the sky every 15s so visibility, ascendant + activations stay live.
  useEffect(() => {
    setNow(new Date())
    const id = setInterval(() => setNow(new Date()), 15_000)
    return () => clearInterval(id)
  }, [])

  // Render immediately with the NYC fallback; upgrade to real geolocation if granted.
  useEffect(() => {
    if (!('geolocation' in navigator)) {
      setGeoState('denied')
      return
    }
    navigator.geolocation.getCurrentPosition(
      pos => {
        setObserver({ lat: pos.coords.latitude, lon: pos.coords.longitude })
        setGeoState('ok')
      },
      () => setGeoState('denied'),
      { timeout: 6000 }
    )
  }, [])

  const planets = useMemo<LivePlanet[]>(
    () =>
      planetaryPositions.map(p => ({
        planet: p.planet as PlanetName,
        sign: p.sign,
        degree: p.degree,
        retrograde: p.retrograde,
      })),
    [planetaryPositions]
  )

  const natal = useMemo<NatalAffinity | null>(
    () => (natalElement ? { dominantElement: natalElement } : null),
    [natalElement]
  )

  const sky = useMemo(
    () => deriveSky(stars, planets, observer, now),
    [stars, planets, observer, now]
  )

  const yields = useMemo(() => {
    const map = new Map<number, YieldRateBreakdown>()
    for (const star of stars) {
      const base = computeYieldRate({ star, planets, natal, observer, at: now })
      let boost = 1
      if (observer) {
        const a = starAltitude(star.ra, star.dec, observer.lat, observer.lon, now)
        boost = sky.zoneBoost.get(zoneForAltAz(a.altitudeDeg, a.azimuthDeg)) ?? 1
      }
      map.set(star.hipId, {
        ...base,
        zoneBoost: boost,
        dailyRatePerUsdc: base.dailyRatePerUsdc * boost,
        apyPct: base.apyPct * boost,
      })
    }
    return map
  }, [stars, planets, natal, observer, now, sky])

  const selected = useMemo<StakeableStar | null>(
    () => stars.find(s => s.hipId === selectedHipId) ?? null,
    [stars, selectedHipId]
  )

  const leaderboard = useMemo(
    () =>
      [...stars]
        .map(s => ({ star: s, y: yields.get(s.hipId) }))
        .filter(e => e.y?.visible)
        .sort((a, b) => (b.y?.apyPct ?? 0) - (a.y?.apyPct ?? 0))
        .slice(0, 6),
    [stars, yields]
  )

  const skyVesselRating = useMemo(() => {
    const activeCount = sky.activations.length
    const poolCount = sky.pools.length
    const topApy = leaderboard[0]?.y?.apyPct ?? 12
    const stats: CoreStats = {
      power: Math.min(99, Math.max(60, Math.round(72 + topApy * 0.55 + activeCount * 3))),
      resonance: Math.min(99, Math.max(62, Math.round(74 + poolCount * 2.5 + activeCount * 2))),
      wisdom: Math.min(99, Math.max(60, Math.round(71 + planets.length * 1.8))),
      charisma: Math.min(99, Math.max(58, Math.round(70 + (selected ? 10 : 4) + activeCount * 2))),
      intuition: Math.min(
        99,
        Math.max(62, Math.round(73 + (natalElement ? 8 : 3) + poolCount * 2))
      ),
      adaptability: Math.min(99, Math.max(60, Math.round(70 + sky.zones.size * 1.4))),
      vitality: Math.min(99, Math.max(62, Math.round(75 + leaderboard.length * 2.5))),
    }
    const esmsBalances = esms.balances
      ? {
          spirit: Math.max(25, Math.round(esms.balances.spirit)),
          essence: Math.max(25, Math.round(esms.balances.essence)),
          matter: Math.max(25, Math.round(esms.balances.matter)),
          substance: Math.max(25, Math.round(esms.balances.substance)),
        }
      : { spirit: 34, essence: 32, matter: 28, substance: 30 }
    const seals = earnedSeals(evaluateSeals({ stats, esmsBalances }))
    const rated = rateStats(stats)
    return { stats, seals, ...rated }
  }, [sky, leaderboard, planets.length, selected, natalElement, esms.balances])

  const getStarPvr = (star: StakeableStar, apyPct = 12) => {
    const magBoost = Math.max(0, Math.round((2.5 - star.magnitude) * 6))
    const stats: CoreStats = {
      power: Math.min(99, 68 + magBoost + Math.round(apyPct * 0.45)),
      resonance: Math.min(99, 70 + magBoost + (star.esmsId === 1 ? 8 : 3)),
      wisdom: Math.min(99, 67 + magBoost + (star.esmsId === 3 ? 8 : 3)),
      charisma: Math.min(99, 69 + magBoost + (star.esmsId === 0 ? 8 : 3)),
      intuition: Math.min(99, 68 + magBoost + Math.round(apyPct * 0.35)),
      adaptability: Math.min(99, 66 + ((star.hipId % 19) + 4)),
      vitality: Math.min(99, 70 + magBoost + (star.esmsId === 2 ? 8 : 3)),
    }
    return rateStats(stats).ovr
  }

  const handleScrollToLP = () => {
    if (selectedZoneId === null && sky.zones.size > 0) {
      const activeZone = Array.from(sky.zones.values()).find(z => z.pools.length > 0)
      setSelectedZoneId(activeZone ? activeZone.zoneId : 0)
    }
    const el = document.getElementById('zone-pool-lp-section')
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' })
    }
  }

  const inspectZone = (zoneId: number) => {
    setSelectedZoneId(zoneId)
    requestAnimationFrame(() => document.getElementById('zone-agents-title')?.focus())
  }

  return (
    <div style={{ maxWidth: 1180, margin: '0 auto', padding: '24px 18px', color: '#e7e9ff' }}>
      <header style={{ marginBottom: 16 }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 16,
          }}
        >
          <div>
            <h1 style={{ fontSize: 28, fontWeight: 800, margin: 0 }}>Pentacle Star Vaults</h1>
            <p style={{ color: '#9aa0d8', margin: '6px 0 0', maxWidth: 680 }}>
              Stake USDC on a star and earn <strong>elemental essence</strong> while it is risen.
              The 11 zones host <strong>element-pair pools</strong> set by the planets&apos; live
              aspects, and stars crossing your <strong>ascendant</strong> burst-boost the zone they
              sit in. Settles on Circle Arc.
            </p>
          </div>
          <VesselRatingRibbon
            ovr={skyVesselRating.ovr}
            archetype={skyVesselRating.archetype}
            seals={skyVesselRating.seals}
            compact
          />
        </div>
        <PentaclesNetworkStatus />
        <ConnectNav />
      </header>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
        <div id="pentacles-map" className="scroll-mt-24" style={{ flex: '1 1 520px', minWidth: 0 }}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-headline-md text-xl text-ivory-text">Pentacles map</h2>
            <a
              href={PENTACLES_COURT_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-violet-300/30 bg-violet-400/10 px-2.5 py-1.5 text-sm text-violet-100 hover:bg-violet-400/20"
            >
              <Box aria-hidden="true" className="h-4 w-4" /> 3D Agent Court
              <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
            </a>
          </div>
          <PentacleSkyMap
            stars={stars}
            zones={zones}
            yields={yields}
            observer={observer}
            now={now}
            planetsSky={sky.planetsSky}
            zoneBoost={sky.zoneBoost}
            ascDeg={sky.ascDeg}
            activations={sky.activations}
            selectedHipId={selectedHipId}
            selectedZoneId={selectedZoneId}
            agentsByZone={agentsByZone}
            onSelectStar={setSelectedHipId}
            onSelectZone={setSelectedZoneId}
            onInspectZone={inspectZone}
          />
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 8, fontSize: 12 }}>
            {ALL_ELEMENTS.map(el => (
              <span
                key={el}
                style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#aeb4e8' }}
              >
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    background: ELEMENT_COLOR[el],
                  }}
                />
                {el} → {ESMS_LABEL[['Fire', 'Water', 'Earth', 'Air'].indexOf(el) as 0 | 1 | 2 | 3]}
              </span>
            ))}
          </div>
          <div style={{ marginTop: 6, fontSize: 11.5, color: '#6b72a8' }}>
            {starsLive ? 'Live star_node feed' : 'Bright-star catalog'} ·{' '}
            {geoState === 'ok' ? 'using your location' : `using New York (${geoState})`} ·{' '}
            {planets.length > 0
              ? `${planets.length} planets transiting`
              : 'awaiting live ephemeris'}{' '}
            · {sky.activations.length} on ascendant
          </div>
          <PentacleZoneAgents
            zones={agentsByZone}
            selectedZone={selectedZoneId}
            state={liveAgentZones.state}
            refreshing={liveAgentZones.state === 'ready' && liveAgentZones.refreshing}
            onClear={() => setSelectedZoneId(null)}
            onRetry={liveAgentZones.retry}
          />
        </div>

        <div
          style={{
            flex: '1 1 320px',
            minWidth: 'min(100%, 300px)',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
          }}
        >
          <CosmicWallet
            onOpenSwap={() => setSwapOpen(true)}
            onScrollToLP={handleScrollToLP}
            balances={esms.balances}
            loading={esms.loading}
            connected={esms.connected}
            address={esms.address}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <label style={{ fontSize: 13, color: '#9aa0d8' }}>Your dominant element:</label>
            <select
              value={natalElement}
              onChange={e => setNatalElement(e.target.value as Element | '')}
              style={{
                background: 'rgba(0,0,0,0.3)',
                color: '#fff',
                border: '1px solid rgba(122,128,200,0.3)',
                borderRadius: 8,
                padding: '5px 10px',
                fontSize: 13,
              }}
            >
              <option value="">— none —</option>
              {ALL_ELEMENTS.map(el => (
                <option key={el} value={el}>
                  {el}
                </option>
              ))}
            </select>
          </div>

          <StarStakePanel
            star={selected}
            breakdown={selected ? (yields.get(selected.hipId) ?? null) : null}
            ctx={{ observer, planets, natal }}
          />

          <ZonePoolsPanel
            pools={sky.pools}
            zones={sky.zones}
            activations={sky.activations}
            selectedZoneId={selectedZoneId}
            stars={stars}
          />

          <ZoneDetailCard
            zone={
              selectedZoneId === null
                ? null
                : (sky.zones.get(selectedZoneId) ?? {
                    zoneId: selectedZoneId,
                    boost: 1,
                    pools: [],
                    planets: [],
                  })
            }
            liveZone={zones.find(z => z.zoneId === selectedZoneId) ?? null}
            onProvide={handleScrollToLP}
          />

          <div id="zone-pool-lp-section">
            <ZonePoolLP
              zone={selectedZoneId != null ? (sky.zones.get(selectedZoneId) ?? null) : null}
              ctx={{ observer, planets }}
            />
          </div>

          <div
            style={{
              background: 'rgba(14,16,38,0.6)',
              border: '1px solid rgba(122,128,200,0.22)',
              borderRadius: 16,
              padding: 14,
            }}
          >
            <div
              style={{
                fontSize: 12,
                color: '#9aa0d8',
                textTransform: 'uppercase',
                letterSpacing: 0.5,
                marginBottom: 8,
              }}
            >
              Brightest yields (risen now)
            </div>
            {leaderboard.length === 0 && (
              <div style={{ fontSize: 13, color: '#6b72a8' }}>No stars risen.</div>
            )}
            {leaderboard.map(({ star, y }) => {
              const starPvr = getStarPvr(star, y?.apyPct ?? 12)
              return (
                <button
                  key={star.hipId}
                  onClick={() => setSelectedHipId(star.hipId)}
                  style={{
                    width: '100%',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    background:
                      star.hipId === selectedHipId ? 'rgba(122,128,200,0.16)' : 'transparent',
                    border: 'none',
                    borderRadius: 8,
                    padding: '7px 8px',
                    color: '#dfe2ff',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span
                      style={{
                        width: 9,
                        height: 9,
                        borderRadius: '50%',
                        background: ELEMENT_COLOR[star.element],
                      }}
                    />
                    {star.name}
                    <span style={{ fontSize: 11, color: '#9aa0d8' }}>
                      {ESMS_LABEL[star.esmsId]}
                    </span>
                    <span
                      style={{
                        fontSize: 10,
                        fontFamily: 'var(--font-mono), monospace',
                        color: '#ffd76a',
                        border: '1px solid rgba(255,215,106,0.35)',
                        background: 'rgba(255,215,106,0.08)',
                        padding: '1px 5px',
                        borderRadius: 999,
                      }}
                    >
                      PVR {starPvr}
                    </span>
                    {(y?.zoneBoost ?? 1) > 1.05 && (
                      <span style={{ fontSize: 10, color: '#ffe9a8' }}>★boost</span>
                    )}
                  </span>
                  <span style={{ fontWeight: 700 }}>{(y?.apyPct ?? 0).toFixed(0)}%</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
      <SwapEssenceModal
        isOpen={swapOpen}
        onClose={() => setSwapOpen(false)}
        skyPools={sky.pools}
        observer={observer}
        planets={planets}
        balances={esms.balances}
        refreshBalances={esms.refresh}
      />
      <ShootingStarToasts />
    </div>
  )
}
