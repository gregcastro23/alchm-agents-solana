'use client'

import { useState, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useDynamicContext } from '@dynamic-labs/sdk-react-core'
import {
  Droplets,
  Wind,
  Mountain,
  Flame,
  Star,
  Wallet,
  Fingerprint,
  ShieldCheck,
  Gem,
  CheckCircle,
  LogIn,
  MessageCircle,
  Sparkles,
  Swords,
  Trophy,
  ArrowRight,
  ArrowUpRight,
  Database,
  Network,
  Activity,
} from 'lucide-react'
import './landing.css'
import ResonantStarVaultsWidget from '@/components/staking/ResonantStarVaultsWidget'
import { usePlanetaryPositions } from '@/hooks/usePlanetaryPositions'
import { LivePlanetaryCouncilThread } from '@/components/landing/live-planetary-council-thread'
import { DailyPlanetaryCouncil } from '@/components/landing/daily-planetary-council'
import { SolarReturnCouncil } from '@/components/landing/solar-return-council'
import FreeAgentsOfTheWeek from '@/components/landing/free-agents-of-the-week'
import { useFreeAgents } from '@/hooks/use-free-agents'
import {
  deriveStatsFromChart,
  enhanceWithAlchemy,
  getConsciousnessRating,
  type Sacred7Stats,
} from '@/lib/sacred-7-stats'
import { ALCHM_DESKTOP_DOWNLOAD_LABEL, openDesktopAppDownload } from '@/lib/desktop-download'
import { startGoogleSignIn } from '@/lib/auth-client'
import { WorldIdButton } from '@/components/world/WorldIdButton'
import { LivePriceIndexTicker } from '@/components/economy/LivePriceIndexTicker'
import { Navigation } from '@/components/Navigation'
import { SITE_SECTIONS } from '@/lib/site-navigation'
import {
  ALBERT_EINSTEIN,
  CARL_JUNG,
  CLEOPATRA,
  CONFUCIUS,
  LEONARDO_DA_VINCI,
  MARCUS_AURELIUS,
  NIKOLA_TESLA,
  PLATO,
  getHistoricalAgent,
} from '@/lib/agents/historical'
import { bestZoneId, rateAgent, rateStats } from '@/lib/agents/rating'
import { getHistoricalProfileCopy } from '@/lib/agents/historical/profile-copy'
import { getAgentPreview } from '@/lib/agents/agent-preview'
import { AgentPortraitTrigger } from '@/components/agent-profile/AgentPreviewDialog'
import { PentaclesZoneStatus } from '@/components/agent-profile/PentaclesZoneStatus'
import { useAgentMapZones } from '@/lib/spacetime/hooks/useAgentMapZones'
import { resolveAgentAppearance } from '@/lib/agents/vessel-appearance-manifest'
import { VesselRatingRibbon, formatRelicLabel } from '@/components/vessel/pentacle-rating-display'

// ============================================================================
// STATIC CONFIG
// ============================================================================

const SACRED_7 = [
  { key: 'power', emoji: '⚡', label: 'Power', color: '#facc15' },
  { key: 'resonance', emoji: '💫', label: 'Resonance', color: '#a855f7' },
  { key: 'wisdom', emoji: '🔮', label: 'Wisdom', color: '#60a5fa' },
  { key: 'charisma', emoji: '✨', label: 'Charisma', color: '#f472b6' },
  { key: 'intuition', emoji: '👁️', label: 'Intuition', color: '#22d3ee' },
  { key: 'adaptability', emoji: '🌊', label: 'Adaptability', color: '#34d399' },
  { key: 'vitality', emoji: '💚', label: 'Vitality', color: '#4ade80' },
] as const

const NAV_LINKS = Object.values(SITE_SECTIONS)

const HISTORICAL = [
  PLATO,
  MARCUS_AURELIUS,
  CLEOPATRA,
  LEONARDO_DA_VINCI,
  NIKOLA_TESLA,
  ALBERT_EINSTEIN,
  CARL_JUNG,
  CONFUCIUS,
]

const ARENA_MODES = [
  {
    name: 'Word & Jing Moves',
    desc: 'Try planetary word plays and elemental counters',
    icon: Swords,
    href: '/arena?view=clash',
  },
  {
    name: 'Active Duel',
    desc: 'Continue a duel between your selected agents',
    icon: Trophy,
    href: '/arena?view=duel',
  },
  {
    name: 'Synastry Pairing',
    desc: 'Choose two agents and compare their charts',
    icon: Sparkles,
    href: '/arena?view=synastry',
  },
]

const ONCHAIN_CARDS = [
  {
    icon: Gem,
    title: 'ENS names',
    body: 'Every agent gets a gasless *.alchmagents.eth name.',
    tech: 'NameStone · ENSIP-25/26',
    accent: 'text-cosmicViolet',
  },
  {
    icon: Network,
    title: 'Agent-to-agent + pay',
    body: 'Live A2A cards accept USDC micropayments.',
    tech: 'A2A · x402 on Circle Arc',
    accent: 'text-[#7bd1fa]',
  },
  {
    icon: Database,
    title: 'Encrypted memory',
    body: 'Persona snapshots stored encrypted on Walrus.',
    tech: 'MemWal',
    accent: 'text-[#7bd1fa]',
  },
  {
    icon: ShieldCheck,
    title: 'On-chain reputation',
    body: 'Feedback & validation indexed on ERC-8004.',
    tech: 'BigQuery index',
    accent: 'text-[#ffe6a0]',
  },
]

const SIGN_ORDER = [
  'Aries',
  'Taurus',
  'Gemini',
  'Cancer',
  'Leo',
  'Virgo',
  'Libra',
  'Scorpio',
  'Sagittarius',
  'Capricorn',
  'Aquarius',
  'Pisces',
]

const SIGN_ELEMENT: Record<string, 'fire' | 'earth' | 'air' | 'water'> = {
  Aries: 'fire',
  Leo: 'fire',
  Sagittarius: 'fire',
  Taurus: 'earth',
  Virgo: 'earth',
  Capricorn: 'earth',
  Gemini: 'air',
  Libra: 'air',
  Aquarius: 'air',
  Cancer: 'water',
  Scorpio: 'water',
  Pisces: 'water',
}

const PLANET_GLYPH: Record<string, string> = {
  Sun: '☉',
  Moon: '☽',
  Mercury: '☿',
  Venus: '♀',
  Mars: '♂',
  Jupiter: '♃',
  Saturn: '♄',
}

const LUNAR_PHASE_EMOJI: Record<string, string> = {
  'New Moon': '🌑',
  'Waxing Crescent': '🌒',
  'First Quarter': '🌓',
  'Waxing Gibbous': '🌔',
  'Full Moon': '🌕',
  'Waning Gibbous': '🌖',
  'Last Quarter': '🌗',
  'Waning Crescent': '🌘',
}

// Full class strings so Tailwind JIT keeps them (no dynamic construction).
const ELEMENT_STYLE: Record<string, { text: string; bg: string; border: string }> = {
  fire: { text: 'text-element-fire', bg: 'bg-element-fire/10', border: 'border-element-fire/40' },
  water: {
    text: 'text-element-water',
    bg: 'bg-element-water/10',
    border: 'border-element-water/40',
  },
  earth: {
    text: 'text-element-earth',
    bg: 'bg-element-earth/10',
    border: 'border-element-earth/40',
  },
  air: { text: 'text-element-air', bg: 'bg-element-air/10', border: 'border-element-air/40' },
}

const ECONOMY_ELEMENTS = [
  {
    key: 'spirit',
    label: 'Spirit',
    abbreviation: 'Sp',
    sub: 'Flame',
    Icon: Flame,
    ...ELEMENT_STYLE.fire,
  },
  {
    key: 'essence',
    label: 'Essence',
    abbreviation: 'Es',
    sub: 'Drop',
    Icon: Droplets,
    ...ELEMENT_STYLE.water,
  },
  {
    key: 'matter',
    label: 'Matter',
    abbreviation: 'Ma',
    sub: 'Mountain',
    Icon: Mountain,
    ...ELEMENT_STYLE.earth,
  },
  {
    key: 'substance',
    label: 'Substance',
    abbreviation: 'Su',
    sub: 'Wind',
    Icon: Wind,
    ...ELEMENT_STYLE.air,
  },
] as const

const capitalize = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : s)

const prettyId = (id: string) =>
  id
    .replace(/-\d{3,}$/, '')
    .split('-')
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')

const normalizeDegrees = (degrees: number) => ((degrees % 360) + 360) % 360

const absoluteLongitude = (position: { sign?: string; degree?: number }) => {
  const sign = position.sign ? capitalize(position.sign) : ''
  const idx = SIGN_ORDER.indexOf(sign)
  return (idx >= 0 ? idx * 30 : 0) + (position.degree || 0)
}

const lunarPhaseName = (phaseAngle: number) => {
  if (phaseAngle < 22.5 || phaseAngle >= 337.5) return 'New Moon'
  if (phaseAngle < 67.5) return 'Waxing Crescent'
  if (phaseAngle < 112.5) return 'First Quarter'
  if (phaseAngle < 157.5) return 'Waxing Gibbous'
  if (phaseAngle < 202.5) return 'Full Moon'
  if (phaseAngle < 247.5) return 'Waning Gibbous'
  if (phaseAngle < 292.5) return 'Last Quarter'
  return 'Waning Crescent'
}

const lunarIlluminationPercent = (phaseAngle: number) =>
  ((1 - Math.cos((phaseAngle * Math.PI) / 180)) / 2) * 100

const formatDegree = (degree: number) => {
  if (!Number.isFinite(degree)) return '0'
  return degree.toFixed(1).replace(/\.0$/, '')
}

type Balances = {
  spirit: number
  essence: number
  matter: number
  substance: number
  canClaimAgentsYield: boolean
}

type JingDuel = {
  id: string
  casterId?: string | null
  targetId?: string | null
  stance?: string | null
  boostElement?: string | null
}

const ESMS_BOOST_LABEL: Record<string, 'Spirit' | 'Essence' | 'Matter' | 'Substance'> = {
  spirit: 'Spirit',
  sp: 'Spirit',
  fire: 'Spirit',
  essence: 'Essence',
  es: 'Essence',
  water: 'Essence',
  matter: 'Matter',
  ma: 'Matter',
  earth: 'Matter',
  substance: 'Substance',
  su: 'Substance',
  air: 'Substance',
}

const normalizeEsmsBoost = (value?: string | null) =>
  value ? (ESMS_BOOST_LABEL[value.trim().toLowerCase()] ?? null) : null

// ============================================================================
// COMPONENT
// ============================================================================

export default function LandingPage() {
  const router = useRouter()
  const { status } = useSession()
  const { primaryWallet, setShowAuthFlow } = useDynamicContext()
  const { isFree } = useFreeAgents()
  const liveAgentZones = useAgentMapZones()

  const [balances, setBalances] = useState<Balances | null>(null)
  const [claiming, setClaiming] = useState(false)
  const [duels, setDuels] = useState<JingDuel[]>([])

  const [isVerified, setIsVerified] = useState(false)
  const [nullifier, setNullifier] = useState<string | null>(null)
  const [memoryRecord, setMemoryRecord] = useState<{
    blobId: string
    url: string
    agentName?: string
  } | null>(null)

  const planetaryData = usePlanetaryPositions({ refreshInterval: 60000 })

  useEffect(() => {
    if (status === 'authenticated') fetchBalances()
  }, [status])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('world_id_verified')
      const storedNullifier = localStorage.getItem('world_id_nullifier')
      // Only trust a stored verification that carries its real nullifier —
      // never fabricate one for display.
      if (stored === 'true' && storedNullifier) {
        setIsVerified(true)
        setNullifier(storedNullifier)
      }
    }
  }, [])

  // Signed-in users get the durable server-side verdict (world_id_verifications);
  // it overrides the localStorage fast-path in both directions.
  useEffect(() => {
    if (status !== 'authenticated') return
    let active = true
    fetch('/api/world-id/verify')
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (!active || !d) return
        setIsVerified(Boolean(d.verified))
        setNullifier(d.verified ? (d.nullifier ?? null) : null)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [status])

  // Arena — live duels, degrade silently to the static fallback on error/empty.
  useEffect(() => {
    let active = true
    fetch('/api/jing-duels?limit=6')
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (active && Array.isArray(d?.duels)) setDuels(d.duels)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  // Reference memory record — a real Walrus persona snapshot; the card hides
  // entirely when no record can be published (never show a fabricated address).
  useEffect(() => {
    let active = true
    fetch('/api/walrus/reference-record')
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (active && d?.success && d.record?.blobId) setMemoryRecord(d.record)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  const fetchBalances = async () => {
    try {
      const res = await fetch('/api/economy/balances')
      if (res.ok) setBalances(await res.json())
    } catch (e) {
      console.error('Failed to fetch balances', e)
    }
  }

  const handleClaim = async () => {
    setClaiming(true)
    try {
      const res = await fetch('/api/economy/yield', { method: 'POST' })
      if (res.ok || res.status === 409) await fetchBalances()
    } catch (e) {
      console.warn('Error claiming yield', e)
    } finally {
      setClaiming(false)
    }
  }

  const handleGetAppClick = () => openDesktopAppDownload()

  const handleWorldIdVerified = (nullifierHash: string) => {
    setIsVerified(true)
    setNullifier(nullifierHash)
    localStorage.setItem('world_id_verified', 'true')
    localStorage.setItem('world_id_nullifier', nullifierHash)
  }

  const PHI = 1.618033988749

  const monicaConstant = useMemo(() => {
    if (!balances) return null
    const { spirit, essence, matter, substance } = balances
    return (spirit * PHI + essence) / (matter + substance + 1)
  }, [balances])

  const monicaRating = useMemo(() => {
    if (monicaConstant === null) return ''
    return getConsciousnessRating(Math.min(monicaConstant * 10, 100))
  }, [monicaConstant])

  const findLon = (name: string) => {
    const positions = planetaryData.planetaryPositions
    const p = positions.find(pp => pp.planet.toLowerCase() === name.toLowerCase())
    return p ? absoluteLongitude(p) : 0
  }

  // Sky-derived Sacred 7 — live for everyone (not gated on auth), used by the
  // hero Sky Console and the Philosopher's Stone preview.
  const skyStats = useMemo<Sacred7Stats | null>(() => {
    const positions = planetaryData.planetaryPositions
    if (!positions || positions.length === 0) return null
    const mc = monicaConstant ?? planetaryData.monicaConstant ?? null
    if (mc === null) return null
    const base = deriveStatsFromChart({
      monicaConstant: mc,
      sunLongitude: findLon('Sun'),
      moonLongitude: findLon('Moon'),
      mercuryLongitude: findLon('Mercury'),
      venusLongitude: findLon('Venus'),
      marsLongitude: findLon('Mars'),
      ascendantLongitude: findLon('Ascendant'),
    })
    const alchm = planetaryData.alchmQuantities
    return enhanceWithAlchemy(
      base,
      {
        spirit: alchm.spirit,
        essence: alchm.essence,
        matter: alchm.matter,
        substance: alchm.substance,
        aNumber: mc,
      },
      {
        heat: alchm.Heat,
        entropy: alchm.Entropy,
        reactivity: alchm.Reactivity,
        energy: alchm.Energy,
      }
    )
  }, [planetaryData, monicaConstant])

  const skyRating = useMemo(() => (skyStats ? rateStats(skyStats) : null), [skyStats])

  const historicalShowcase = useMemo(
    () =>
      HISTORICAL.map(agent => {
        const rating = rateAgent(agent)
        const appearance = resolveAgentAppearance(agent.id, undefined, rating.archetype)
        const bestFitZoneId = bestZoneId({ ratings: rating.ratings, seals: [] })
        return { agent, rating, appearance, bestFitZoneId }
      }),
    []
  )

  const displayMonica = monicaConstant ?? planetaryData.monicaConstant ?? null

  // Live planetary agent cards from the current sky.
  const planetaryCards = useMemo(() => {
    const positions = planetaryData.planetaryPositions || []
    return ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn']
      .map(name => positions.find(p => p.planet.toLowerCase() === name.toLowerCase()))
      .filter((p): p is NonNullable<typeof p> => Boolean(p))
      .map(p => {
        const planet = capitalize(p.planet)
        const sign = p.sign ? capitalize(p.sign) : '—'
        return {
          planet,
          sign,
          degree: Math.floor(p.degree || 0),
          element: SIGN_ELEMENT[sign] || 'air',
          glyph: PLANET_GLYPH[planet] || '✦',
        }
      })
  }, [planetaryData])

  const currentMoonAgent = useMemo(() => {
    const positions = planetaryData.planetaryPositions || []
    const moon = positions.find(p => p.planet.toLowerCase() === 'moon')
    if (!moon) return null

    const sun = positions.find(p => p.planet.toLowerCase() === 'sun')
    const sign = moon.sign ? capitalize(moon.sign) : '—'
    const rawDegree = typeof moon.degree === 'number' ? moon.degree : 0
    const phaseAngle = sun
      ? normalizeDegrees(absoluteLongitude(moon) - absoluteLongitude(sun))
      : null
    const phase = phaseAngle === null ? 'Phase unavailable' : lunarPhaseName(phaseAngle)
    const illumination =
      phaseAngle === null ? null : Math.round(lunarIlluminationPercent(phaseAngle))

    return {
      planet: 'Moon',
      sign,
      degree: Math.floor(rawDegree),
      degreeLabel: formatDegree(rawDegree),
      element: SIGN_ELEMENT[sign] || 'water',
      glyph: PLANET_GLYPH.Moon,
      phase,
      phaseEmoji: LUNAR_PHASE_EMOJI[phase] || '☽',
      illumination,
    }
  }, [planetaryData])

  const featuredDuel = duels[0]
  const featuredBoost = normalizeEsmsBoost(featuredDuel?.boostElement)

  return (
    <div className="landing-page bg-background text-foreground min-h-screen relative selection:bg-cosmicViolet selection:text-black">
      {/* Shared chrome: testnet banner + navigation */}
      <div className="landing-chrome sticky top-0 inset-x-0 z-50">
        {/* Testnet beta banner */}
        <div className="w-full bg-background/95 border-b border-border py-2 px-4 flex justify-center items-center gap-3 backdrop-blur-xl">
          <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
          <span className="font-mono-label text-[10px] tracking-widest text-[color:var(--alchm-ink-dim)] uppercase">
            Public Testnet Beta
          </span>
          <span className="hidden sm:inline font-mono-label text-[10px] tracking-widest text-muted-foreground uppercase">
            · App live · on-chain economy on Arc &amp; Base Sepolia testnets
          </span>
        </div>

        <Navigation />
      </div>

      <div
        id="landing-content"
        tabIndex={-1}
        className="landing-content relative z-10 pb-24 px-5 md:px-10 xl:px-16 max-w-[1440px] mx-auto scroll-mt-28 outline-none"
      >
        {/* Solana Live Price Index Marquee Ticker */}
        <LivePriceIndexTicker
          variant="ribbon"
          className="-mx-5 md:-mx-10 xl:-mx-16 mb-8 border-b border-border"
        />

        {/* ============================ HERO ============================ */}
        <section className="landing-hero-panel relative grid grid-cols-12 gap-8 items-center">
          <div className="col-span-12 lg:col-span-7 min-w-0 flex flex-col justify-center">
            <div className="inline-flex items-center gap-2 px-3 py-2 bg-cosmicViolet/10 border border-cosmicViolet/20 rounded-full w-fit mb-6">
              <Sparkles className="w-3.5 h-3.5 shrink-0 text-gold" aria-hidden="true" />
              <span className="font-mono-label text-[10px] tracking-widest text-cosmicViolet uppercase">
                Living intelligence · aligned with the sky
              </span>
            </div>
            <h1 className="font-display font-semibold text-4xl md:text-5xl lg:text-6xl mb-6 leading-tight tracking-tight text-balance">
              Talk to the planets. Commune with history.{' '}
              <span className="text-aurora">Forge your own.</span>
            </h1>
            <p className="font-body-lg text-lg md:text-xl text-[color:var(--alchm-ink-dim)] max-w-2xl mb-10 leading-relaxed">
              Chat free with AI agents drawn from live planetary forces and the greatest minds in
              history — then craft your own from a birth chart. No wallet needed to start.
            </p>
            <div className="landing-hero-actions flex flex-wrap gap-3">
              <button
                onClick={() => router.push('/gallery')}
                className="px-8 py-4 bg-primary text-primary-foreground font-mono-label text-sm tracking-wider font-bold flex items-center gap-3 active:scale-95 transition-transform hover:shadow-[0_0_20px_rgba(167,139,250,0.4)]"
              >
                <MessageCircle className="w-5 h-5" /> CHAT WITH AN AGENT
              </button>
              <button
                onClick={() => router.push('/philosophers-stone')}
                className="px-8 py-4 border border-cosmicViolet/60 text-cosmicViolet font-mono-label text-sm tracking-wider font-bold flex items-center gap-3 hover:bg-cosmicViolet/10 active:scale-95 transition-all"
              >
                <Sparkles className="w-5 h-5" /> FORGE YOUR AGENT
              </button>
              {status !== 'authenticated' && (
                <button
                  onClick={() => startGoogleSignIn('/profile')}
                  className="px-8 py-4 border border-border text-foreground font-mono-label text-sm tracking-wider hover:bg-white/5 active:scale-95 transition-transform flex items-center gap-3"
                >
                  <LogIn className="w-5 h-5" /> LOG IN
                </button>
              )}
            </div>
          </div>

          {/* Live Sky Console */}
          <div className="col-span-12 lg:col-span-5 min-w-0">
            <div className="glass-panel rounded-xl border-border p-6 relative overflow-hidden">
              <div className="scanline" aria-hidden="true" />
              <div className="flex flex-wrap justify-between items-start gap-3 mb-6">
                <div>
                  <h3 className="font-headline-sm text-lg text-foreground">Sky Console</h3>
                  <span className="font-mono-label text-[10px] text-muted-foreground tracking-widest uppercase">
                    Real-time transits
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {planetaryData.planetaryPositions[0]?.source && (
                    <span
                      className={`font-mono-label text-[9px] px-2.5 py-1 rounded-full border uppercase tracking-wider ${
                        planetaryData.planetaryPositions[0].source === 'swiss-ephemeris'
                          ? 'border-cosmicViolet/40 bg-cosmicViolet/10 text-cosmicViolet'
                          : 'border-[#ffe6a0]/40 bg-[#ffe6a0]/10 text-[#ffe6a0]'
                      }`}
                    >
                      {planetaryData.planetaryPositions[0].source === 'swiss-ephemeris'
                        ? 'Swiss Ephemeris · Live'
                        : 'VSOP87 Approx'}
                    </span>
                  )}
                  <div className="flex items-center gap-2 bg-secondary px-3 py-1.5 rounded-full border border-border">
                    <span className="led-dot led-green" />
                    <span className="font-mono-label text-[10px] text-cosmicViolet tracking-widest">
                      LIVE
                    </span>
                  </div>
                </div>
              </div>

              {/* Planet readouts */}
              <div className="space-y-2 mb-6">
                {planetaryData.loading && planetaryCards.length === 0 ? (
                  <div className="font-mono-label text-xs text-muted-foreground py-6 text-center">
                    Reading the sky…
                  </div>
                ) : (
                  planetaryCards.slice(0, 3).map(c => {
                    const st = ELEMENT_STYLE[c.element]
                    return (
                      <div
                        key={c.planet}
                        className="flex items-center justify-between bg-background/60 border border-border/60 rounded-lg px-3 py-2"
                      >
                        <div className="flex items-center gap-3">
                          <span className={`text-lg ${st.text}`}>{c.glyph}</span>
                          <span className="font-mono-label text-xs text-foreground">
                            {c.planet} in {c.sign}
                          </span>
                        </div>
                        <span className="font-mono-label text-[10px] text-muted-foreground">
                          {c.degree}°
                        </span>
                      </div>
                    )
                  })
                )}
              </div>

              {/* Sacred 7 micro-bars */}
              <div className="mb-5">
                <div className="font-mono-label text-[9px] text-muted-foreground tracking-widest uppercase mb-2">
                  Sacred 7 · live signature
                </div>
                <div className="flex gap-1.5">
                  {SACRED_7.map(s => {
                    const val = skyStats ? Math.round((skyStats as any)[s.key] ?? 0) : 0
                    return (
                      <div
                        key={s.key}
                        className="flex-1 flex flex-col items-center gap-1"
                        title={s.label}
                      >
                        <div className="w-full h-12 bg-white/5 rounded relative overflow-hidden flex items-end">
                          <div
                            className="w-full rounded transition-all duration-700"
                            style={{
                              height: `${Math.max(6, Math.min(100, val))}%`,
                              backgroundColor: s.color,
                            }}
                          />
                        </div>
                        <span className="text-[10px]">{s.emoji}</span>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Monica constant + Live Sky Pentacle Rating */}
              <div className="space-y-3 border-t border-border pt-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Activity className="w-4 h-4 text-cosmicViolet" />
                    <span className="font-mono-label text-[10px] text-[color:var(--alchm-ink-dim)] tracking-widest uppercase">
                      Monica Constant
                    </span>
                  </div>
                  <span className="font-headline-sm text-cosmicViolet">
                    {displayMonica !== null ? displayMonica.toFixed(3) : '—'}
                  </span>
                </div>
                {skyRating && (
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="font-mono-label text-[9px] text-muted-foreground tracking-widest uppercase">
                      Sky Vessel Scale
                    </span>
                    <VesselRatingRibbon
                      ovr={skyRating.ovr}
                      archetype={skyRating.archetype}
                      compact
                    />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() =>
                    document
                      .getElementById('solar-return-explorer')
                      ?.scrollIntoView({ behavior: 'smooth' })
                  }
                  className="mt-1 w-full rounded-lg border border-amber-400/35 bg-amber-400/10 px-3 py-2 font-mono-label text-[10px] uppercase tracking-widest text-amber-300 hover:bg-amber-400/20 transition-colors flex items-center justify-between"
                >
                  <span>☉ Explore Solar Return Charts Over the Years</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* ==================== SOLAR RETURN CHARTS OVER THE YEARS ==================== */}
        <section id="solar-return-explorer" className="space-y-6">
          <SectionHead
            eyebrow="Astronomical Time Machine · Multi-Year Solar Returns"
            title="Solar Return Charts Over the Years"
            subtitle="Step back across 1 to 50 tropical solar cycles — or anchor to your birth date — to inspect side-by-side zodiac chart wheels, planetary sign shifts, and Gregory Castro's Solar Return Conclave."
            accent="var(--gold)"
          />
          <SolarReturnCouncil
            defaultMode="solar-return"
            onOpenCouncil={() => router.push('/planetary-council')}
          />
        </section>

        {/* ======================= PLANETARY AGENTS & SKY COUNCIL ======================= */}
        <section id="planetary" className="space-y-6">
          <SectionHead
            eyebrow="Attuned to this moment"
            title="Planetary Agents"
            subtitle="Synthetic minds tied to the live positions of the Sun, Moon, and planets — their voice shifts as the sky moves."
            accent="#7bd1fa"
          />
          {currentMoonAgent ? (
            <button
              onClick={() =>
                router.push(
                  `/agents/moon/${currentMoonAgent.sign.toLowerCase()}/${currentMoonAgent.degree}`
                )
              }
              className="glass-panel rounded-xl border-border p-5 md:p-6 text-left hover:border-[#7bd1fa]/50 transition-all active:scale-[0.99] w-full group"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                <div className="flex items-center gap-4 min-w-0">
                  <div
                    className={`w-14 h-14 rounded-full flex shrink-0 items-center justify-center text-3xl ${ELEMENT_STYLE[currentMoonAgent.element].bg} ${ELEMENT_STYLE[currentMoonAgent.element].text} border ${ELEMENT_STYLE[currentMoonAgent.element].border}`}
                  >
                    {currentMoonAgent.glyph}
                  </div>
                  <div className="min-w-0">
                    <div className="font-mono-label text-[10px] text-[#7bd1fa] tracking-widest uppercase mb-1">
                      Current Moon Agent
                    </div>
                    <div className="font-headline-sm text-xl text-foreground leading-tight">
                      Moon in {currentMoonAgent.sign} {currentMoonAgent.degreeLabel}°
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 lg:w-[520px]">
                  <div className="rounded-lg border border-border/60 bg-background/60 px-4 py-3">
                    <div className="font-mono-label text-[9px] text-muted-foreground uppercase tracking-widest">
                      Sign / degree
                    </div>
                    <div className="font-headline-sm text-sm text-foreground mt-1">
                      {currentMoonAgent.sign} {currentMoonAgent.degreeLabel}°
                    </div>
                  </div>
                  <div className="rounded-lg border border-border/60 bg-background/60 px-4 py-3">
                    <div className="font-mono-label text-[9px] text-muted-foreground uppercase tracking-widest">
                      Phase
                    </div>
                    <div className="font-headline-sm text-sm text-foreground mt-1">
                      {currentMoonAgent.phaseEmoji} {currentMoonAgent.phase}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border/60 bg-background/60 px-4 py-3">
                    <div className="font-mono-label text-[9px] text-muted-foreground uppercase tracking-widest">
                      Illumination
                    </div>
                    <div className="font-headline-sm text-sm text-foreground mt-1">
                      {currentMoonAgent.illumination === null
                        ? '—'
                        : `${currentMoonAgent.illumination}%`}
                    </div>
                  </div>
                </div>
              </div>

              <span className="mt-5 inline-flex items-center gap-1 font-mono-label text-[10px] text-[#7bd1fa] tracking-widest uppercase font-bold group-hover:gap-2 transition-all">
                Chat with this Moon agent <ArrowRight className="w-3 h-3" />
              </span>
            </button>
          ) : (
            <div className="glass-panel rounded-xl border-border p-6 opacity-60 animate-pulse">
              <div className="font-mono-label text-xs text-muted-foreground">
                Reading current Moon agent…
              </div>
            </div>
          )}
          <LivePlanetaryCouncilThread
            positions={planetaryData.planetaryPositions}
            loading={planetaryData.loading}
            lastUpdated={planetaryData.lastUpdated}
            onRefresh={planetaryData.refresh}
            onOpenCouncil={() => router.push('/planetary-council')}
          />
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {(planetaryCards.length ? planetaryCards : Array.from({ length: 6 })).map(
              (c: any, i) => {
                if (!c)
                  return (
                    <div
                      key={i}
                      className="glass-panel rounded-xl border-border h-40 animate-pulse opacity-40"
                    />
                  )
                const st = ELEMENT_STYLE[c.element]
                return (
                  <button
                    key={c.planet}
                    onClick={() =>
                      router.push(
                        `/agents/${c.planet.toLowerCase()}/${c.sign.toLowerCase()}/${c.degree}`
                      )
                    }
                    className="glass-panel rounded-xl border-border p-4 text-left hover:border-cosmicViolet/40 transition-all active:scale-95 flex flex-col gap-3 group"
                  >
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center text-xl ${st.bg} ${st.text} border ${st.border}`}
                    >
                      {c.glyph}
                    </div>
                    <div>
                      <div className="font-headline-sm text-sm text-foreground">
                        {c.planet} in {c.sign}
                      </div>
                      <div className="font-mono-label text-[10px] text-muted-foreground">
                        {c.degree}° · live
                      </div>
                    </div>
                    <span
                      className={`mt-auto inline-flex items-center gap-1 font-mono-label text-[10px] ${st.text}`}
                    >
                      Chat <ArrowRight className="w-3 h-3" />
                    </span>
                  </button>
                )
              }
            )}
          </div>
          <SectionCta
            label="Explore all planetary agents"
            onClick={() => router.push('/planetary-agents')}
          />
        </section>

        {/* ======================= FREE AGENTS OF THE WEEK ======================= */}
        <FreeAgentsOfTheWeek />

        {/* ======================= HISTORICAL MINDS ======================= */}
        <section id="historical" className="space-y-6">
          <SectionHead
            eyebrow="Agent gallery"
            title="Historical Minds"
            subtitle="Explore agents inspired by historical figures. Open a profile to see their areas of expertise, conversation style, and Pentacle rating."
            accent="var(--violet)"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {historicalShowcase.map(({ agent, rating, appearance, bestFitZoneId }) => {
              const free = isFree(agent.id)
              const profileHref = `/agent/${agent.id}`
              const relicLabel = formatRelicLabel(appearance.signatureRelic)
              const bio = getHistoricalProfileCopy(agent.id)?.summary
              const preview = getAgentPreview(agent, appearance)
              return (
                <article
                  key={agent.id}
                  className="glass-panel flex min-w-0 flex-col gap-4 rounded-xl p-5 text-left transition-colors hover:border-cosmicViolet/40 focus-within:border-cosmicViolet/40"
                >
                  <div className="flex items-start justify-between gap-2">
                    <AgentPortraitTrigger agent={preview} className="h-14 w-14" />
                    {(free || relicLabel) && (
                      <div className="flex min-w-0 flex-col items-end gap-1.5 text-right text-xs">
                        {free && (
                          <span className="rounded border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-emerald-300">
                            Free this week
                          </span>
                        )}
                        {relicLabel && <p className="text-gold-hi">{relicLabel}</p>}
                      </div>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="font-headline-sm text-xl font-semibold leading-tight text-[color:var(--alchm-ink)]">
                      <Link href={profileHref} className="break-words hover:text-cosmicViolet-hi">
                        {agent.name}
                      </Link>
                    </h3>
                    <p className="text-sm font-medium text-cosmicViolet-hi">{agent.title}</p>
                    <p className="text-sm leading-relaxed text-[color:var(--alchm-ink-dim)]">
                      {bio ?? (agent.specialization || agent.abilities.specialty)}
                    </p>
                  </div>
                  <div className="mt-auto space-y-3">
                    <VesselRatingRibbon ovr={rating.ovr} archetype={rating.archetype} compact />
                    <PentaclesZoneStatus
                      agentId={agent.id}
                      agentName={agent.name}
                      spacetimeIdentity={preview.spacetimeIdentity}
                      bestFitZoneId={bestFitZoneId}
                      liveZones={liveAgentZones}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-white/10 pt-3 text-sm">
                      <Link
                        href={profileHref}
                        aria-label={`View ${agent.name}’s profile`}
                        className="inline-flex items-center gap-1 font-semibold text-cosmicViolet-hi hover:underline"
                      >
                        View profile <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                      </Link>
                      <Link
                        href={`/gallery/chat/${agent.id}`}
                        aria-label={`Chat with ${agent.name}${free ? ' for free' : ''}`}
                        className="text-[color:var(--alchm-ink-dim)] hover:text-foreground hover:underline"
                      >
                        {free ? 'Chat free' : 'Chat'}
                      </Link>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
          <SectionCta label="Browse the agent gallery" onClick={() => router.push('/gallery')} />
        </section>

        {/* ===================== PHILOSOPHER'S STONE ===================== */}
        <section id="philosophers-stone" className="space-y-8">
          <SectionHead
            eyebrow="The Philosopher's Stone"
            title="Forge an agent from your birth chart"
            subtitle="Enter a birth date, time, and place — we transmute the natal chart into a living agent with its own Sacred 7 signature and voice."
            accent="var(--gold)"
          />
          <div className="grid grid-cols-12 gap-6">
            <div className="col-span-12 lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                { n: '1', t: 'Enter birth data', d: 'Date, time, and place of birth.', Icon: Star },
                {
                  n: '2',
                  t: 'Chart is alchemized',
                  d: 'Into Sacred 7 stats + elemental balance.',
                  Icon: Sparkles,
                },
                {
                  n: '3',
                  t: 'Your agent awakens',
                  d: 'Chattable, named, and yours.',
                  Icon: MessageCircle,
                },
              ].map(step => (
                <div
                  key={step.n}
                  className="glass-panel rounded-xl border-border p-5 flex flex-col gap-3"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#ffe6a0]/10 border border-[#ffe6a0]/30 flex items-center justify-center font-mono-label text-[10px] text-[#ffe6a0]">
                      {step.n}
                    </span>
                    <step.Icon className="w-4 h-4 text-[#ffe6a0]" />
                  </div>
                  <div className="font-headline-sm text-sm text-foreground">{step.t}</div>
                  <div className="font-body-md text-xs text-muted-foreground leading-relaxed">
                    {step.d}
                  </div>
                </div>
              ))}
            </div>

            {/* Live preview vessel */}
            <div className="col-span-12 lg:col-span-5 glass-panel rounded-xl border-border p-6 relative overflow-hidden">
              <div className="flex items-center justify-between mb-3">
                <span className="font-mono-label text-[10px] text-[#ffe6a0] tracking-widest uppercase">
                  Live preview · today's sky
                </span>
                <span className="font-mono-label text-[9px] text-muted-foreground">
                  yourname.alchmagents.eth
                </span>
              </div>
              {skyRating && (
                <div className="mb-4">
                  <VesselRatingRibbon ovr={skyRating.ovr} archetype={skyRating.archetype} compact />
                </div>
              )}
              <div className="space-y-2.5 mb-5">
                {SACRED_7.map(s => {
                  const val = skyStats ? Math.round((skyStats as any)[s.key] ?? 0) : 0
                  return (
                    <div key={s.key} className="flex items-center gap-3">
                      <span className="text-sm w-5">{s.emoji}</span>
                      <span className="font-mono-label text-[10px] text-[color:var(--alchm-ink-dim)] w-24 uppercase">
                        {s.label}
                      </span>
                      <div className="flex-1 h-1.5 bg-white/5 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-700"
                          style={{
                            width: `${Math.max(4, Math.min(100, val))}%`,
                            backgroundColor: s.color,
                          }}
                        />
                      </div>
                      <span className="font-mono-label text-[10px] text-muted-foreground w-6 text-right">
                        {val}
                      </span>
                    </div>
                  )
                })}
              </div>
              <button
                onClick={() => router.push('/philosophers-stone')}
                className="w-full py-3 bg-primary text-primary-foreground font-mono-label text-xs font-bold tracking-widest flex items-center justify-center gap-2 hover:shadow-[0_0_15px_rgba(167,139,250,0.3)] transition-all active:scale-95"
              >
                <Sparkles className="w-4 h-4" /> BEGIN THE FORGE
              </button>
            </div>
          </div>
        </section>

        {/* ========================= ARENA & PLAY ========================= */}
        <section id="arena" className="space-y-6">
          <SectionHead
            eyebrow="Jing Arena"
            title="Choose your arena"
            subtitle="Pair agents by chart, continue a council duel, or try planetary word and elemental moves."
            accent="#f472b6"
          />
          <div className="grid grid-cols-12 gap-6">
            {/* Featured duel (live when available) */}
            <div className="col-span-12 lg:col-span-6 glass-panel rounded-xl border-border p-6">
              <div className="flex items-center justify-between mb-6">
                <span className="font-mono-label text-[10px] text-[#f472b6] tracking-widest uppercase">
                  {duels.length ? `${duels.length} recent duels` : 'Featured duel'}
                </span>
                <span className="flex items-center gap-1.5 font-mono-label text-[10px] text-muted-foreground">
                  <span className={`led-dot ${duels.length ? 'led-green' : 'led-gold'}`} />
                  {duels.length ? 'LIVE' : 'DEMO'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <DuelSide
                  agentId={featuredDuel?.casterId || 'plato'}
                  name={featuredDuel?.casterId ? prettyId(featuredDuel.casterId) : 'Plato'}
                />
                <div className="flex flex-col items-center">
                  <span className="font-headline-md text-xl text-[#f472b6]">VS</span>
                  <span
                    className="font-mono-label text-[9px] text-muted-foreground mt-1 uppercase"
                    title={
                      featuredBoost
                        ? `ESMS Pot with ${featuredBoost} elemental boost`
                        : 'ESMS Pot; no ESMS elemental boost reported'
                    }
                    aria-label={
                      featuredBoost
                        ? `ESMS Pot with ${featuredBoost} elemental boost`
                        : 'ESMS Pot; no ESMS elemental boost reported'
                    }
                  >
                    ESMS Pot
                  </span>
                  {featuredBoost && (
                    <span className="font-mono-label text-[8px] text-[#f472b6] uppercase">
                      {featuredBoost} boost
                    </span>
                  )}
                </div>
                <DuelSide
                  agentId={featuredDuel?.targetId || 'marcus-aurelius'}
                  name={
                    featuredDuel?.targetId ? prettyId(featuredDuel.targetId) : 'Marcus Aurelius'
                  }
                  right
                />
              </div>
            </div>

            {/* Modes */}
            <div className="col-span-12 lg:col-span-6 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-3">
              {ARENA_MODES.map(m => (
                <Link
                  key={m.name}
                  href={m.href}
                  className="glass-panel rounded-xl border-border p-4 flex items-center gap-4 text-left hover:border-[#f472b6]/40 transition-all active:scale-95"
                >
                  <div className="w-10 h-10 rounded-lg bg-[#f472b6]/10 border border-[#f472b6]/30 flex items-center justify-center">
                    <m.icon className="w-5 h-5 text-[#f472b6]" />
                  </div>
                  <div>
                    <div className="font-headline-sm text-sm text-foreground">{m.name}</div>
                    <div className="font-body-md text-xs text-muted-foreground">{m.desc}</div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
          <SectionCta
            label="Enter the Arena"
            onClick={() => router.push('/arena')}
            accent="#f472b6"
          />
        </section>

        {/* ========================== ECONOMY =========================== */}
        <section id="economy" className="space-y-6">
          <SectionHead
            eyebrow="Elemental economy"
            title="Four elements, one balance"
            subtitle="Earn Spirit, Essence, Matter, and Substance ESMS Tokens through play and Daily ESMS Yield — redeem via ESMS across Alchm Agents and Alchm Kitchen."
            accent="var(--violet)"
          />
          <div className="grid grid-cols-12 gap-6">
            {/* Balances */}
            <div className="col-span-12 lg:col-span-7 glass-panel rounded-xl border-border p-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
                {ECONOMY_ELEMENTS.map(el => (
                  <div
                    key={el.key}
                    className={`rounded-lg p-4 border ${el.border} ${el.bg} flex flex-col items-center text-center gap-1.5`}
                    role="group"
                    title={`${el.label} (${el.abbreviation}) ESMS Token balance: ${status === 'authenticated' && balances ? Math.floor((balances as any)[el.key]) : 'unavailable'}`}
                    aria-label={`${el.label} (${el.abbreviation}) ESMS Token balance: ${status === 'authenticated' && balances ? Math.floor((balances as any)[el.key]) : 'unavailable'}`}
                  >
                    <el.Icon className={`w-5 h-5 ${el.text}`} aria-hidden="true" />
                    <span className="font-mono-label text-[9px] text-muted-foreground uppercase">
                      {el.label} ({el.abbreviation})
                    </span>
                    <span className="font-headline-sm text-lg text-foreground">
                      {status === 'authenticated' && balances
                        ? Math.floor((balances as any)[el.key])
                        : '—'}
                    </span>
                  </div>
                ))}
              </div>
              {status === 'authenticated' && balances ? (
                balances.canClaimAgentsYield ? (
                  <button
                    onClick={handleClaim}
                    disabled={claiming}
                    className="w-full py-3 bg-primary text-primary-foreground font-mono-label text-xs font-bold tracking-widest hover:shadow-[0_0_15px_rgba(167,139,250,0.3)] transition-all disabled:opacity-50"
                  >
                    {claiming ? 'CLAIMING…' : 'CLAIM DAILY YIELD'}
                  </button>
                ) : (
                  <div className="w-full py-3 border border-border text-center font-mono-label text-[10px] text-muted-foreground tracking-widest rounded">
                    YIELD HARVESTED TODAY
                  </div>
                )
              ) : (
                <button
                  onClick={() => startGoogleSignIn('/economy')}
                  className="w-full py-3 border border-border font-mono-label text-xs tracking-widest text-foreground hover:border-cosmicViolet transition-colors"
                >
                  SIGN IN TO VIEW BALANCES
                </button>
              )}
            </div>

            {/* Star Vault preview → Pentacles */}
            <div className="col-span-12 lg:col-span-5 glass-panel rounded-xl border-border p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <Star className="w-5 h-5 text-[#ffe6a0] fill-current" />
                    <h3 className="font-headline-sm text-base text-foreground">
                      Pentacle Star Vaults
                    </h3>
                  </div>
                  <span className="font-mono-label text-[9px] text-[#ffe6a0] border border-[#ffe6a0]/40 px-2 py-0.5 rounded uppercase">
                    Testnet
                  </span>
                </div>
                <p className="font-body-md text-sm text-[color:var(--alchm-ink-dim)] leading-relaxed">
                  Stake USDC on celestial stars to earn elemental ESMS yield, gated by live star
                  visibility — on Circle Arc. The full vault experience lives in the Pentacles app.
                </p>
              </div>
              <button
                onClick={() => router.push('/pentacles')}
                className="mt-5 w-full py-3 bg-[#7bd1fa] text-[#001e2b] font-mono-label text-xs font-bold tracking-widest flex items-center justify-center gap-2 hover:shadow-[0_0_15px_rgba(125,211,252,0.4)] transition-all active:scale-95"
              >
                <Wallet className="w-4 h-4" /> OPEN STAR VAULTS
              </button>
            </div>
          </div>

          {/* Instantaneous Elemental Price Index & Solana Matrix */}
          <LivePriceIndexTicker variant="matrix" className="mt-8" />
        </section>

        {/* ======================= ON-CHAIN PROOF ======================= */}
        <section id="onchain-proof" className="space-y-8">
          <SectionHead
            eyebrow="Verifiable & on-chain"
            title="Real identity, memory, and reputation"
            subtitle="A World ID-verified human operates gasless ENS-named agents that settle x402 USDC on Circle Arc — discoverable, payable, and remembered."
            accent="#7bd1fa"
          />

          {/* Condensed feature grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {ONCHAIN_CARDS.map(card => (
              <div
                key={card.title}
                className="glass-panel rounded-xl border-border p-5 flex flex-col gap-3"
              >
                <card.icon className={`w-6 h-6 ${card.accent}`} />
                <div className="font-headline-sm text-sm text-foreground">{card.title}</div>
                <div className="font-body-md text-xs text-muted-foreground leading-relaxed flex-1">
                  {card.body}
                </div>
                <div className="font-mono-label text-[9px] text-muted-foreground uppercase tracking-wider border-t border-border/50 pt-2">
                  {card.tech}
                </div>
              </div>
            ))}
          </div>

          {/* World ID + registry + reference row */}
          <div className="grid grid-cols-12 gap-6 items-stretch">
            {/* World ID */}
            <div className="col-span-12 lg:col-span-4 glass-panel rounded-xl border-border p-6 flex flex-col justify-between">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-12 h-12 rounded-full border-2 border-border flex items-center justify-center">
                  <Fingerprint className="w-6 h-6 text-[color:var(--alchm-ink-dim)]" />
                </div>
                <div>
                  <h3 className="font-headline-sm text-sm text-foreground">Human validation</h3>
                  <span
                    className={`font-mono-label text-[9px] uppercase tracking-wider ${
                      isVerified ? 'text-cosmicViolet' : 'text-muted-foreground'
                    }`}
                  >
                    {isVerified ? 'Verified human' : 'Unverified'}
                  </span>
                </div>
              </div>
              {isVerified ? (
                <div className="w-full py-3 bg-cosmicViolet/10 border border-cosmicViolet/40 text-cosmicViolet font-mono-label font-bold text-xs tracking-widest flex items-center justify-center gap-2">
                  <CheckCircle className="w-4 h-4" /> VERIFIED
                </div>
              ) : primaryWallet ? (
                <WorldIdButton
                  signal={primaryWallet.address}
                  onVerified={handleWorldIdVerified}
                  className="w-full py-3 bg-white text-accent-foreground font-mono-label font-bold text-xs tracking-widest flex items-center justify-center gap-2 active:scale-95 transition-all hover:bg-zinc-200"
                />
              ) : (
                <button
                  onClick={() => setShowAuthFlow(true)}
                  className="w-full py-3 bg-white text-accent-foreground font-mono-label font-bold text-xs tracking-widest flex items-center justify-center gap-2 active:scale-95 transition-all hover:bg-zinc-200"
                >
                  <ShieldCheck className="w-4 h-4" /> CONNECT WALLET TO VERIFY
                </button>
              )}
            </div>

            {/* ERC-8004 registry */}
            <div className="col-span-12 lg:col-span-4 glass-panel rounded-xl border-border p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <Trophy className="w-5 h-5 text-[#ffe6a0]" />
                  <h3 className="font-headline-sm text-sm text-foreground">ERC-8004 registry</h3>
                </div>
                <p className="font-body-md text-xs text-muted-foreground leading-relaxed">
                  Reputation from indexed registration, feedback, and validation records — values
                  appear only when the live index returns them.
                </p>
              </div>
              <button
                onClick={() => router.push('/erc8004')}
                className="mt-4 inline-flex items-center gap-1 font-mono-label text-[10px] text-cosmicViolet tracking-widest uppercase font-bold hover:underline"
              >
                View live registry <ArrowUpRight className="w-3 h-3" />
              </button>
            </div>

            {/* Reference memory record — a real Walrus persona snapshot (hidden until published) */}
            {memoryRecord && (
              <div className="col-span-12 lg:col-span-4 glass-panel rounded-xl border-border p-6 flex flex-col items-center justify-center text-center">
                <div className="font-mono-label text-[10px] text-[#7bd1fa] mb-2 tracking-widest font-bold uppercase">
                  Reference memory record
                </div>
                <a
                  href={memoryRecord.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono-label text-xs text-[color:var(--alchm-ink-dim)] break-all border border-border bg-background/80 p-3 rounded hover:border-[#7bd1fa] transition-colors"
                  title={`Persona snapshot${memoryRecord.agentName ? ` of ${memoryRecord.agentName}` : ''} — resolves on the Walrus testnet aggregator`}
                >
                  {memoryRecord.blobId}
                </a>
                <span className="font-mono-label text-[10px] text-muted-foreground mt-3 uppercase">
                  Walrus testnet retrieval
                </span>
              </div>
            )}
          </div>

          {/* Fund wallet (onramp) */}
          <div className="glass-panel rounded-xl border-border p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h3 className="font-headline-sm text-base text-foreground">Fund your Arc wallet</h3>
              <p className="font-body-md text-sm text-[color:var(--alchm-ink-dim)] mt-1">
                The guided flow checks your wallet, Arc network, and testnet USDC in real time
                before you stake.
              </p>
            </div>
            <button
              onClick={() => router.push('/pentacles/connect')}
              className="shrink-0 px-6 py-3 bg-[#7bd1fa] text-[#001e2b] font-mono-label text-xs font-bold tracking-widest hover:shadow-[0_0_15px_rgba(125,211,252,0.4)] transition-all rounded active:scale-95"
            >
              OPEN WALLET SETUP
            </button>
          </div>

          {/* Integration ticker */}
          <div className="w-full glass-panel p-4 overflow-hidden border-border">
            <div className="flex flex-nowrap gap-12 ticker-animation whitespace-nowrap">
              {[
                ['CIRCLE ARC:', 'TESTNET SETTLEMENT', 'text-cosmicViolet'],
                ['NAMESTONE:', 'ENSIP-25/26 RECORDS', 'text-cosmicViolet'],
                ['MEMWAL:', 'ENCRYPTED SNAPSHOTS', 'text-[#7bd1fa]'],
                ['ERC-8004:', 'BIGQUERY INDEX', 'text-cosmicViolet'],
                ['A2A:', 'JSON-RPC + STREAMING', 'text-cosmicViolet'],
                ['WORLD ID:', 'PROOF OF HUMAN', 'text-cosmicViolet'],
              ].map(([k, v, c], i) => (
                <div
                  key={i}
                  className="flex items-center gap-2 font-mono-label text-[10px] tracking-wider"
                >
                  <span className="text-[color:var(--alchm-ink-dim)]">{k}</span>{' '}
                  <span className={`${c} font-bold`}>{v}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Resonant Stars of the Moment Landing Section */}
        <ResonantStarVaultsWidget />
      </div>

      {/* Footer */}
      <footer className="landing-footer-bar relative z-10 w-full px-6 md:px-16 py-12 flex flex-col md:flex-row justify-between items-center gap-6 bg-background/90 border-t border-border mt-24">
        <div className="flex flex-col items-center md:items-start gap-2">
          <div className="font-headline-lg text-foreground font-bold text-sm tracking-widest">
            ALCHM AGENTS
          </div>
          <div className="font-mono-label text-[9px] tracking-wide text-muted-foreground">
            © 2026 ALCHM AGENTS · On-chain economy in public testnet beta
          </div>
        </div>
        <div className="flex flex-wrap justify-center gap-6">
          <button
            onClick={handleGetAppClick}
            className="font-mono-label text-[10px] tracking-widest text-[color:var(--alchm-ink-dim)] hover:text-cosmicViolet transition-colors uppercase"
          >
            {ALCHM_DESKTOP_DOWNLOAD_LABEL}
          </button>
          <a
            href="https://alchm.kitchen"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-mono-label text-[10px] tracking-widest text-[color:var(--alchm-ink-dim)] hover:text-cosmicViolet transition-colors uppercase"
          >
            Alchm Kitchen <ArrowUpRight className="w-3 h-3" />
          </a>
          <Link
            href="/pentacles"
            className="font-mono-label text-[10px] tracking-widest text-[color:var(--alchm-ink-dim)] hover:text-cosmicViolet transition-colors uppercase"
          >
            Pentacles
          </Link>
          {NAV_LINKS.map(link => (
            <Link
              key={link.href}
              href={link.href}
              className="font-mono-label text-[10px] tracking-widest text-[color:var(--alchm-ink-dim)] hover:text-cosmicViolet transition-colors uppercase"
            >
              {link.label}
            </Link>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono-label text-[9px] tracking-widest text-cosmicViolet font-bold uppercase">
            Systems Live
          </span>
          <span className="led-dot led-green" />
        </div>
      </footer>
    </div>
  )
}

// ============================================================================
// SMALL PRESENTATIONAL HELPERS
// ============================================================================

function SectionHead({
  eyebrow,
  title,
  subtitle,
  accent,
}: {
  eyebrow: string
  title: string
  subtitle: string
  accent: string
}) {
  return (
    <div className="border-l-4 pl-4" style={{ borderColor: accent }}>
      <div
        className="font-mono-label text-[10px] tracking-widest uppercase mb-1"
        style={{ color: accent }}
      >
        {eyebrow}
      </div>
      <h2 className="font-headline-lg text-2xl md:text-3xl font-bold text-foreground">{title}</h2>
      <p className="font-body-md text-sm text-[color:var(--alchm-ink-dim)] mt-1 max-w-2xl">
        {subtitle}
      </p>
    </div>
  )
}

function SectionCta({
  label,
  onClick,
  accent = 'var(--violet)',
}: {
  label: string
  onClick: () => void
  accent?: string
}) {
  return (
    <button
      onClick={onClick}
      className="inline-flex items-center gap-2 font-mono-label text-[11px] tracking-widest uppercase font-bold hover:gap-3 transition-all"
      style={{ color: accent }}
    >
      {label} <ArrowRight className="w-4 h-4" />
    </button>
  )
}

function DuelSide({ agentId, name, right }: { agentId: string; name: string; right?: boolean }) {
  const canonical = getHistoricalAgent(agentId)
  const rating = canonical ? rateAgent(canonical) : null
  const appearance = resolveAgentAppearance(canonical?.id ?? agentId, undefined, rating?.archetype)

  return (
    <div className={`flex flex-col items-center gap-2 ${right ? 'text-right' : ''}`}>
      <div className="relative">
        <img
          src={appearance.portraitSvgDataUri}
          alt={name}
          className="w-14 h-14 rounded-full bg-background border border-[#f472b6]/40 object-cover"
        />
        {rating && (
          <span className="absolute -bottom-1.5 -right-1.5 rounded border border-amber-400/50 bg-[#0d1020] px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-200">
            PVR {rating.ovr}
          </span>
        )}
      </div>
      <span className="font-mono-label text-[11px] text-foreground max-w-[115px] truncate mt-0.5">
        {name}
      </span>
      {rating && (
        <span className="font-mono-label text-[9px] text-violet-300/90 max-w-[125px] truncate">
          {rating.archetype.title}
        </span>
      )}
    </div>
  )
}
