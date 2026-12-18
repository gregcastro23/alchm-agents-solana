import { notFound } from 'next/navigation'
import Link from 'next/link'
import type { Metadata } from 'next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  ArrowLeft,
  ArrowUpRight,
  Download,
  Monitor,
  MessageCircle,
  Utensils,
  Network,
  Terminal,
} from 'lucide-react'
import { classifyAgent } from '@/lib/agents/agent-type-model'
import { getSpriteView } from '@/lib/agents/sprite-view'
import { SkySpriteProfile } from '@/components/agent-profile/SkySpriteProfile'
import { AgentPortraitTrigger } from '@/components/agent-profile/AgentPreviewDialog'
import { loadAgentProfile, loadAgentProfileMetadata } from '@/lib/agents/agent-profile.server'
import { AgentActivity } from '@/components/agent-profile/AgentActivity'
import { AgentConsciousnessDetails } from '@/components/agent-profile/AgentConsciousnessDetails'
import { AgentPentaclesZone } from '@/components/agent-profile/PentaclesZoneStatus'
import { getHistoricalProfileCopy } from '@/lib/agents/historical/profile-copy'
import { getAgentPreview } from '@/lib/agents/agent-preview'
import { bestZoneId, rateAgent } from '@/lib/agents/rating'
import type { CraftedAgent, Element } from '@/lib/agent-types'
import {
  resolveAgentAppearance,
  VESSEL_RELIC_LABELS,
} from '@/lib/agents/vessel-appearance-manifest'
import { VesselProgressionDisplay } from '@/components/vessel/vessel-progression-display'
import { AgentRatingCard } from '@/components/vessel/agent-rating-card'
import { ExportMuseSoulButton } from '@/components/muse/ExportMuseSoulButton'
import { deriveSacredStats } from '@/lib/agents/persona/derive-sacred-stats'
import { generatePersonalityTraits } from '@/lib/agents/sacred-stats-prompt-generator'
import {
  buildHistoricalAgentSoulMd,
  buildMuseConnectorSetupPrompt,
} from '@/lib/mcp/museSoulGenerator'

// Rendered per request, never from the static/ISR cache. A forged vessel is a person's private
// data, and who may see its chart is decided from the session cookie (see
// `lib/agents/agent-profile.server.ts`). A statically generated or revalidated page is one HTML
// shared by every viewer, so it can carry nothing viewer-specific; and calling `auth()` from a
// route that is also prerendered fails every non-prebuilt id at runtime with
// DYNAMIC_SERVER_USAGE (observed on Next 15.5 with `revalidate` + `generateStaticParams`).
// The cost is that the roster and sky-sprite profiles are no longer CDN-cached.
export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const meta = await loadAgentProfileMetadata(id)
  if (!meta) return { title: 'Agent profile not found' }
  return {
    ...meta,
    openGraph: { ...meta, type: 'profile' },
    twitter: { ...meta, card: 'summary' },
  }
}

const ELEMENT_TINT: Record<Element, string> = {
  Fire: 'from-orange-500/30 to-red-500/10',
  Water: 'from-blue-500/30 to-cyan-500/10',
  Air: 'from-sky-400/30 to-indigo-500/10',
  Earth: 'from-emerald-500/30 to-lime-500/10',
}

import { OmnichainSealPanel } from '@/components/alchemy/OmnichainSealPanel'
import { getTarotRecommendations } from '@/lib/thermodynamics-to-tarot'
import { ELEMENT_METADATA } from '@/lib/element-metadata'

const SUIT_METADATA: Record<string, { icon: string; color: string; border: string; text: string }> =
  {
    wands: {
      icon: 'bolt',
      color: 'text-spirit-fire',
      border: 'border-spirit-fire/30',
      text: 'text-spirit-fire',
    },
    cups: {
      icon: 'water_drop',
      color: 'text-essence-water',
      border: 'border-essence-water/30',
      text: 'text-essence-water',
    },
    swords: {
      icon: 'swords',
      color: 'text-substance-air',
      border: 'border-substance-air/30',
      text: 'text-substance-air',
    },
    pentacles: {
      icon: 'stars',
      border: 'border-matter-earth/30',
      color: 'text-matter-earth',
      text: 'text-matter-earth',
    },
    major_arcana: {
      icon: 'auto_awesome',
      color: 'text-bright-gold',
      border: 'border-primary-gold/30',
      text: 'text-primary-gold',
    },
  }

function getCardNumberLabel(card: any): string {
  if (card.majorArcana) {
    return 'XXII'
  }
  if (card.court) return card.court.toUpperCase()
  if (card.number === 1) return 'ACE'
  const numberNames = ['', 'ACE', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X']
  return numberNames[card.number] || String(card.number)
}

// Stored JSON is untrusted: a forged vessel's `traits` is an object on the live forge path and a
// string[] on the other, and `.map` on the object threw before anything else on the page rendered.
function asList<T = any>(value: unknown): T[] | undefined {
  return Array.isArray(value) ? (value as T[]) : undefined
}

// A stored chart can be malformed; a missing degree prints a dash instead of taking the page down.
function formatDegree(degree: unknown): string {
  return typeof degree === 'number' && Number.isFinite(degree) ? degree.toFixed(1) : '—'
}

function getZodiacSign(degrees: number): string {
  const signs = [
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
  const index = Math.floor((degrees % 360) / 30)
  return signs[index] || 'Aries'
}

export default async function AgentProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  // Sky sprites (planetary degree / moon) render a lightweight celestial view —
  // not the full historical profile (no economy/leveling sections). This also
  // resolves /agent/<degree> instead of 404ing through resolveAnyAgent.
  if (classifyAgent(id).isSprite) {
    const spriteView = await getSpriteView(id)
    if (spriteView) return <SkySpriteProfile view={spriteView} />
  }

  // The server decides how much of the agent this viewer may be told, before anything is
  // serialised: `view.agent` is the whole agent only for a public figure, the vessel's creator or
  // an admin, and an allow-list projection otherwise. Never read the agent from anywhere else.
  const view = await loadAgentProfile(id)
  if (!view) notFound()
  const { agent, progression, restricted } = view
  const historicalCopy = view.access === 'public' ? getHistoricalProfileCopy(agent.id) : undefined
  const chatHref = `/gallery/chat/${agent.id}`
  const overview = agent.synthesis || agent.personality?.core?.essence
  const specialty = agent.specialization || agent.abilities?.specialty
  const teachingStyle = agent.abilities?.teachingStyle
  const wisdomDomains =
    asList<unknown>(agent.abilities?.wisdomDomains)?.filter(
      (domain): domain is string => typeof domain === 'string' && domain.trim().length > 0
    ) ?? []

  const accent = agent.appearance?.color || '#7c3aed'
  const tint =
    ELEMENT_TINT[agent.consciousness?.dominantElement as Element] ||
    'from-violet-500/30 to-fuchsia-500/10'

  const planets = agent.consciousness?.natalChart?.planets ?? {}

  // Activity surfaces come with the view (`loadAgentProfile`): action events and artifacts the agent
  // authored, and its balances. Conversations are not among them, for any viewer.
  const { actions, artifacts, balances } = view
  const alch = agent.consciousness?.alchemicalElements || {
    spirit: 0.5,
    essence: 0.5,
    matter: 0.5,
    substance: 0.5,
  }
  const tarotResult = getTarotRecommendations({
    heat: (alch.essence || 0.5) * 100,
    entropy: (alch.matter || 0.5) * 100,
    reactivity: (alch.substance || 0.5) * 100,
    energy: (alch.spirit || 0.5) * 100,
  })
  const recommendedCards = tarotResult.cardRecommendations || []

  // Resolve Rising Sign. Only from a chart the viewer may see: a restricted view carries the Sun
  // sign and nothing else, and must not name a rising sign (or fall back to Aries) at all.
  const ascDegree =
    agent.consciousness?.natalChart?.ascendant || agent.consciousness?.natalChart?.houses?.ASC || 0
  const risingSign = restricted ? null : getZodiacSign(ascDegree)

  const element = agent.consciousness?.dominantElement || 'Air'
  const meta = ELEMENT_METADATA[element as keyof typeof ELEMENT_METADATA] || ELEMENT_METADATA.Air
  const agentMonica = agent.consciousness?.monicaConstant ?? null
  const vesselAppearance = resolveAgentAppearance(agent.id)
  const preview = getAgentPreview(agent, vesselAppearance, !restricted)
  const relicLabel = vesselAppearance.signatureRelic
    ? (VESSEL_RELIC_LABELS[vesselAppearance.signatureRelic] ??
      vesselAppearance.signatureRelic.replace(/_/g, ' '))
    : null

  // Privacy invariant: only derive/serialize natal chart & SOUL.md when !restricted
  const museExportBundle = !restricted
    ? (() => {
        const sunPlanet = (planets as Record<string, { sign?: string; degree?: number }>).Sun
        const moonPlanet = (planets as Record<string, { sign?: string; degree?: number }>).Moon
        const sunLabel = sunPlanet?.sign
          ? `Sun ${sunPlanet.sign}${typeof sunPlanet.degree === 'number' ? ` ${sunPlanet.degree.toFixed(1)}°` : ''}`
          : 'Sun unknown'
        const moonLabel = moonPlanet?.sign
          ? `Moon ${moonPlanet.sign}${typeof moonPlanet.degree === 'number' ? ` ${moonPlanet.degree.toFixed(1)}°` : ''}`
          : 'Moon unknown'
        const risingLabel = risingSign ? `Rising ${risingSign}` : 'Rising unknown'
        const bigThree = `${sunLabel} · ${moonLabel} · ${risingLabel}`
        const traitList = asList<string>(agent.personality?.traits)
        let toneRules = traitList?.slice(0, 3) ?? []
        if (toneRules.length === 0) {
          try {
            const derived = generatePersonalityTraits(deriveSacredStats(agent))
            toneRules = [...derived.primary.slice(0, 2), derived.style]
          } catch {
            toneRules = []
          }
        }
        const canonicalSlug = agent.id.replace(/-\d+$/, '')
        return {
          soulMd: buildHistoricalAgentSoulMd({
            id: agent.id,
            slug: canonicalSlug,
            name: agent.name,
            title: agent.title,
            era: agent.era || agent.historicalEra,
            dominantElement: element,
            bigThree,
            quote: agent.quotes?.[0],
            toneRules,
          }),
          setupPrompt: buildMuseConnectorSetupPrompt({
            mode: 'historical',
            name: agent.name,
            agentSlug: canonicalSlug,
          }),
          filename: `SOUL-${canonicalSlug}.md`,
        }
      })()
    : null

  return (
    <div className="cosmic-page relative min-h-screen text-foreground font-body-md overflow-x-hidden">
      <div className="container relative z-10 py-xxl max-w-container-max mx-auto px-margin-mobile md:px-margin-desktop space-y-gutter">
        {/* Back navigation */}
        <div className="flex items-center border-b border-border-gold pb-3">
          <Link
            href="/gallery"
            className="flex items-center gap-2 text-sm text-muted-text transition-colors hover:text-primary-gold"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            <span>Back to agent gallery</span>
          </Link>
        </div>

        {/* Hero Section */}
        <section className="glass-panel grid items-start gap-5 rounded-lg border border-border-gold p-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-6 sm:p-6 lg:grid-cols-[auto_minmax(0,1fr)_auto]">
          {/* Portrait with Element glow */}
          <div className="relative justify-self-center sm:justify-self-start">
            <div className="rounded-full" style={{ boxShadow: `0 0 20px -2px ${meta.glowColor}` }}>
              <AgentPortraitTrigger
                agent={preview}
                onProfile
                className={`block h-32 w-32 sm:h-40 sm:w-40 ${meta.glow}`}
              />
            </div>
            <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-full border border-border-gold bg-[#0b0e19] px-2.5 py-0.5 font-mono-label text-[10px] font-bold uppercase tracking-wider text-bright-gold">
              {element}
            </div>
          </div>

          {/* Details */}
          <div className="min-w-0 text-center sm:text-left">
            <h1 className="mb-2 break-words font-hero-title text-4xl leading-tight text-primary-gold sm:text-hero-title">
              {agent.name}
            </h1>
            <p className="mb-3 break-words text-lg text-ivory-text">
              {agent.title || 'Agent Codex'}
            </p>
            <div className="mb-3 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <Badge
                variant="outline"
                className="border-border-gold text-bright-gold font-mono-label text-[10px] uppercase bg-black/40"
              >
                {agent.era || agent.historicalEra || 'Modern'}
              </Badge>
              <Badge
                variant="outline"
                className="border-border-gold text-bright-gold font-mono-label text-[10px] uppercase bg-black/40"
              >
                {agent.consciousness?.dominantModality || 'Fixed'}
              </Badge>
              {relicLabel && (
                <Badge
                  variant="outline"
                  className="border-amber-400/45 text-amber-200 font-mono-label text-[10px] uppercase bg-amber-400/10"
                >
                  Relic · {relicLabel}
                </Badge>
              )}
            </div>
            {/* Two-Level Progression Badges */}
            <div className="mb-4 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <VesselProgressionDisplay progression={progression} variant="card-badge" />
            </div>

            {historicalCopy && (
              <div className="mb-4 flex justify-center sm:justify-start">
                <AgentPentaclesZone
                  agentId={agent.id}
                  agentName={agent.name}
                  spacetimeIdentity={preview.spacetimeIdentity}
                  bestFitZoneId={bestZoneId({ ratings: rateAgent(agent).ratings, seals: [] })}
                />
              </div>
            )}

            {agent.quotes && agent.quotes.length > 0 && (
              <blockquote className="mx-auto max-w-2xl border-l-2 border-primary-gold/40 py-1 pl-4 text-left text-sm italic leading-relaxed text-muted-text sm:mx-0">
                &ldquo;{agent.quotes[0]}&rdquo;
              </blockquote>
            )}
          </div>

          {/* Interactive Channel trigger */}
          <div className="flex min-w-0 flex-col gap-2 sm:col-span-2 lg:col-span-1">
            <Button
              asChild
              size="lg"
              className="bg-primary-gold hover:bg-primary-gold/80 text-background font-mono-label text-xs uppercase tracking-wider h-[44px]"
            >
              <Link href={chatHref}>Chat with this agent</Link>
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button
                asChild
                variant="outline"
                size="sm"
                className="border-violet-400/40 text-violet-100 hover:border-violet-400 font-mono-label text-[10px] uppercase bg-violet-500/15 h-[36px] px-2"
              >
                <Link href={`/vault/${agent.id}`}>
                  <MessageCircle className="w-3.5 h-3.5 mr-1" />
                  Quick Commune
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="sm"
                className="border-amber-400/40 text-amber-100 hover:border-amber-400 font-mono-label text-[10px] uppercase bg-amber-500/10 h-[36px]"
              >
                <a
                  href={`https://alchm.kitchen/recipes?agent=${encodeURIComponent(agent.id)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Utensils className="w-3.5 h-3.5 mr-1" />
                  Kitchen ↗
                </a>
              </Button>
            </div>
            <div className="flex gap-2">
              <Button
                asChild
                variant="outline"
                size="sm"
                className="flex-1 border-border-gold text-bright-gold hover:border-primary-gold font-mono-label text-[10px] uppercase bg-[#12141f]/40 h-[36px] px-2"
              >
                <a
                  href={`alchm://install?agent=${encodeURIComponent(agent.id)}&url=${encodeURIComponent(`https://cdn.alchm.kitchen/models/alchm-agent-${element.toLowerCase()}-8b.gguf`)}`}
                >
                  <Monitor className="w-3.5 h-3.5 mr-1" />
                  Desktop App
                </a>
              </Button>
              <Button
                asChild
                variant="outline"
                size="sm"
                className="flex-1 border-border-gold text-bright-gold hover:border-primary-gold font-mono-label text-[10px] uppercase bg-[#12141f]/40 h-[36px] px-2"
              >
                <a
                  href={`https://cdn.alchm.kitchen/models/alchm-agent-${element.toLowerCase()}-8b.gguf`}
                  download
                >
                  <Download className="w-3.5 h-3.5 mr-1" />
                  .gguf Model
                </a>
              </Button>
            </div>
            {museExportBundle && (
              <ExportMuseSoulButton
                variant="historical"
                soulMd={museExportBundle.soulMd}
                setupPrompt={museExportBundle.setupPrompt}
                filename={museExportBundle.filename}
                agentLabel={agent.name}
                buttonLabel="Export SOUL.md for Meta Muse"
                buttonClassName="w-full border-amber-400/45 text-amber-100 hover:border-amber-300 font-mono-label text-[10px] uppercase bg-amber-500/15 h-[36px]"
              />
            )}
            <div className="flex items-center justify-between gap-2 pt-1 text-[10px] font-mono text-muted-text">
              <a
                href={`/a2a/${encodeURIComponent(agent.id)}/.well-known/agent-card.json`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 hover:text-primary-gold transition-colors"
              >
                <Network className="w-3 h-3" />
                A2A Card
              </a>
              <span>·</span>
              <Link
                href="/mcp"
                className="inline-flex items-center gap-1 hover:text-primary-gold transition-colors"
              >
                <Terminal className="w-3 h-3" />
                MCP Server
              </Link>
            </div>
          </div>
        </section>

        {(historicalCopy ||
          overview ||
          agent.monicaCreationStory ||
          specialty ||
          teachingStyle ||
          wisdomDomains.length > 0) && (
          <section
            aria-labelledby="agent-overview-heading"
            className="glass-panel rounded-lg border border-border-gold p-4 sm:p-6"
          >
            <h2 id="agent-overview-heading" className="font-headline-md text-2xl text-bright-gold">
              Agent overview
            </h2>
            {historicalCopy && (
              <div className="mt-3 max-w-3xl space-y-2">
                <p className="text-base leading-relaxed text-ivory-text">
                  {historicalCopy.summary} {historicalCopy.detail}
                </p>
                {historicalCopy.source && (
                  <a
                    href={historicalCopy.source}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-sm text-bright-gold hover:underline"
                  >
                    Biography source <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            )}
            {overview && (
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-text">{overview}</p>
            )}
            {(specialty || teachingStyle || wisdomDomains.length > 0) && (
              <dl className="mt-5 grid gap-x-6 gap-y-4 border-t border-border-gold/20 pt-5 sm:grid-cols-2">
                {specialty && (
                  <div>
                    <dt className="text-sm font-semibold text-muted-text">Specialty</dt>
                    <dd className="mt-1 text-sm text-ivory-text">{specialty}</dd>
                  </div>
                )}
                {teachingStyle && (
                  <div>
                    <dt className="text-sm font-semibold text-muted-text">Teaching style</dt>
                    <dd className="mt-1 text-sm text-ivory-text">{teachingStyle}</dd>
                  </div>
                )}
                {wisdomDomains.length > 0 && (
                  <div className="sm:col-span-2">
                    <dt className="text-sm font-semibold text-muted-text">Conversation topics</dt>
                    <dd>
                      <ul className="mt-2 flex flex-wrap gap-2">
                        {wisdomDomains.map((domain, index) => (
                          <li
                            key={index}
                            className="rounded-full border border-border-gold/25 bg-black/20 px-3 py-1 text-sm text-ivory-text"
                          >
                            {domain}
                          </li>
                        ))}
                      </ul>
                    </dd>
                  </div>
                )}
              </dl>
            )}
            {agent.monicaCreationStory && (
              <div className="mt-5 max-w-2xl border-l-2 border-border-gold/40 pl-4 text-sm leading-relaxed text-muted-text">
                <h3 className="font-semibold text-ivory-text">Creation story</h3>
                <p className="mt-1">{agent.monicaCreationStory}</p>
              </div>
            )}
          </section>
        )}

        {historicalCopy && (
          <section
            aria-labelledby="conversation-starters-heading"
            className="glass-panel rounded-lg border border-border-gold p-4 sm:p-6"
          >
            <h2
              id="conversation-starters-heading"
              className="font-headline-md text-2xl text-bright-gold"
            >
              Conversation starters
            </h2>
            <ul className="mt-4 grid gap-2 lg:grid-cols-3">
              {historicalCopy.starters.map((starter, index) => (
                <li key={starter}>
                  <Link
                    href={`${chatHref}?starter=${index}#chat-composer`}
                    className="flex h-full items-start justify-between gap-3 rounded-lg border border-border-gold bg-black/20 p-3 text-sm leading-relaxed text-ivory-text transition-colors hover:border-primary-gold hover:text-bright-gold"
                  >
                    {starter}
                    <ArrowUpRight aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Two-Level Vessel Progression System (Permanent Vessel Level & Dynamic Current Overall) */}
        <VesselProgressionDisplay
          progression={progression}
          variant="full"
          subjectName={agent.name}
          defaultExpanded={true}
        />

        {/* Pentacle Vessel Rating, read live by the client (GET /api/agents/rating). Not in a
            restricted view: that payload carries chart-derived fields (natal affinity, natal
            harmony) the projection withholds, so a stranger's page must not render it. The route
            still serves them to any caller; this only keeps the page from displaying them. */}
        {!restricted && <AgentRatingCard agentId={agent.id} />}

        {/* 3-Column Codex Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter relative z-10">
          {/* Column 1: Consciousness Profile */}
          <div className="glass-panel flex min-h-[480px] flex-col justify-between rounded-lg border border-border-gold p-4">
            <div>
              <span className="font-eyebrow text-eyebrow text-muted-text uppercase">
                Consciousness Profile
              </span>

              {/* Profile Table */}
              <div className="mt-3 space-y-2 border-t border-border-gold pt-3">
                <div className="flex justify-between items-center py-xs border-b border-border-gold/5 font-mono-data text-[12px]">
                  <span className="text-muted-text uppercase font-mono-label text-[10px]">
                    Vessel Level
                  </span>
                  <span className="text-bright-gold font-bold">
                    VL {progression.vesselLevel ?? 1} (Permanent)
                  </span>
                </div>
                <div className="flex justify-between items-center py-xs border-b border-border-gold/5 font-mono-data text-[12px]">
                  <span className="text-muted-text uppercase font-mono-label text-[10px]">
                    Current Overall
                  </span>
                  <span className="text-ivory-text font-semibold flex items-center gap-1">
                    {progression.currentOverall !== null ? (
                      <>
                        <span>{progression.currentOverall.toFixed(1)}</span>
                        <span
                          className={`text-[10px] ${
                            progression.transitDelta && progression.transitDelta > 0
                              ? 'text-emerald-400'
                              : progression.transitDelta && progression.transitDelta < 0
                                ? 'text-rose-400'
                                : 'text-zinc-400'
                          }`}
                        >
                          ({progression.transitDelta && progression.transitDelta > 0 ? '+' : ''}
                          {progression.transitDelta?.toFixed(1) ?? '±0.0'})
                        </span>
                      </>
                    ) : (
                      <span className="text-zinc-500">Unavailable</span>
                    )}
                  </span>
                </div>
                <div className="flex justify-between items-center py-xs border-b border-border-gold/5 font-mono-data text-[12px]">
                  <span className="text-muted-text uppercase font-mono-label text-[10px]">
                    Consciousness Tier
                  </span>
                  <span className="text-ivory-text">
                    {agent.consciousness?.level || 'Transcendent'}
                  </span>
                </div>
                <div className="flex justify-between items-center py-xs border-b border-border-gold/5 font-mono-data text-[12px]">
                  <span className="text-muted-text uppercase font-mono-label text-[10px]">
                    Alchemical Wisdom
                  </span>
                  <span className="text-ivory-text">
                    {Math.round(agent.sacredStats?.wisdom || 80)}%
                  </span>
                </div>
                <div className="flex justify-between items-center py-xs border-b border-border-gold/5 font-mono-data text-[12px]">
                  <span className="text-muted-text uppercase font-mono-label text-[10px]">
                    Intuition Velocity
                  </span>
                  <span className="text-ivory-text">
                    {Math.round(agent.sacredStats?.intuition || 85)}%
                  </span>
                </div>
                <div className="flex justify-between items-center py-xs font-mono-data text-[12px]">
                  <span className="text-muted-text uppercase font-mono-label text-[10px]">
                    Primary Specialty
                  </span>
                  <span className="max-w-[60%] text-right text-bright-gold">
                    {specialty || '—'}
                  </span>
                </div>
              </div>
            </div>

            <AgentConsciousnessDetails monicaConstant={agentMonica} actions={actions} />
          </div>

          {/* Column 2: Natal Placements */}
          <div className="glass-panel p-md flex flex-col items-center bg-[#12141f]/75 border border-border-gold rounded-lg shadow-[0_0_20px_rgba(216,180,106,0.01)] min-h-[480px]">
            <span className="font-eyebrow text-eyebrow text-muted-text uppercase self-start">
              Natal Chart Placements
            </span>

            {/* Stylized Zodiac circle */}
            <div className="relative w-64 h-64 rounded-full border border-border-gold/20 flex items-center justify-center bg-[#0b0e19]/30 my-lg relative">
              <div className="absolute inset-4 rounded-full border border-border-gold/5"></div>
              <div className="absolute inset-10 rounded-full border border-dashed border-border-gold/10"></div>

              <div className="absolute text-center flex flex-col items-center z-10 px-md">
                <span className="material-symbols-outlined text-4xl text-bright-gold leading-none float-anim">
                  {planets.Sun?.sign === 'Leo' ? 'wb_sunny' : 'stars'}
                </span>
                <span className="font-headline-md text-bright-gold mt-2 text-base leading-tight">
                  {restricted && !planets.Sun?.sign ? (
                    'Sun sign not recorded'
                  ) : (
                    <>Sun in {planets.Sun?.sign || 'Aries'}</>
                  )}
                </span>
                {risingSign !== null && (
                  <span className="font-mono-label text-[9px] text-muted-text uppercase tracking-widest mt-1">
                    Rising sign: {risingSign}
                  </span>
                )}
              </div>

              {/* Placement nodes plotted around circle (never for a restricted view) */}
              {!restricted &&
                Object.entries(planets)
                  .slice(0, 8)
                  .map(([planet, p]: [string, any], idx) => {
                    const angle = (idx * (360 / 8) * Math.PI) / 180
                    const x = 50 + 40 * Math.cos(angle)
                    const y = 50 + 40 * Math.sin(angle)
                    return (
                      <div
                        key={planet}
                        className="absolute w-2 h-2 rounded-full bg-border-gold hover:bg-primary-gold cursor-help transition-all shadow-[0_0_5px_rgba(216,180,106,0.4)]"
                        style={{
                          left: `${x}%`,
                          top: `${y}%`,
                          transform: 'translate(-50%, -50%)',
                        }}
                        title={`${planet}: ${p.sign} ${formatDegree(p.degree)}°`}
                      />
                    )
                  })}
            </div>

            {restricted ? (
              <p className="w-full border-t border-border-gold/10 pt-md font-mono-label text-[10px] uppercase tracking-wider text-muted-text">
                {view.viewerDegraded
                  ? 'Natal placements are shown to this vessel’s creator only. We could not confirm who is viewing, so only the Sun sign is shown.'
                  : 'Natal placements are shown to this vessel’s creator only. Only the Sun sign is public.'}
              </p>
            ) : (
              /* List of Placements */
              <div className="w-full space-y-xs overflow-y-auto max-h-[160px] custom-scrollbar pr-1 border-t border-border-gold/10 pt-md font-mono-data text-[11px] text-ivory-text/90">
                <div className="grid grid-cols-3 text-muted-text font-mono-label text-[9px] uppercase tracking-wider pb-xs border-b border-border-gold/5">
                  <span>PLANET</span>
                  <span>SIGN</span>
                  <span className="text-right">DEGREE / HOUSE</span>
                </div>
                {Object.entries(planets).map(([planet, p]: [string, any]) => (
                  <div
                    key={planet}
                    className="grid grid-cols-3 py-0.5 border-b border-border-gold/5 last:border-0 hover:bg-white/[0.02] px-0.5 rounded transition-all"
                  >
                    <span className="font-medium text-bright-gold">{planet}</span>
                    <span>{p.sign}</span>
                    <span className="text-right font-mono-data">
                      {formatDegree(p.degree)}° ({p.house || 1}H) {p.retrograde ? '℞' : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Column 3: Tarot Deck recommendations */}
          <div className="glass-panel p-md flex flex-col justify-between bg-[#12141f]/75 border border-border-gold rounded-lg shadow-[0_0_20px_rgba(216,180,106,0.01)] relative overflow-hidden min-h-[480px]">
            <div>
              <span className="font-eyebrow text-eyebrow text-muted-text uppercase">
                Tarot Suit Emphasis
              </span>

              {/* Stacked tarot cards */}
              <div className="space-y-sm mt-md relative z-10">
                {recommendedCards.map((card, idx) => {
                  const numLabel = getCardNumberLabel(card)
                  const suitMeta =
                    SUIT_METADATA[card.suit as keyof typeof SUIT_METADATA] ||
                    SUIT_METADATA.major_arcana
                  return (
                    <div
                      key={card.name}
                      className="relative w-full p-sm rounded-lg border border-border-gold/30 bg-[#0b0e19]/60 hover:border-primary-gold/60 transition-all duration-300 group hover:-translate-y-0.5 cursor-pointer shadow-[0_4px_12px_rgba(0,0,0,0.2)]"
                    >
                      <div className="flex justify-between items-start mb-xs">
                        <span className="font-mono-label text-[10px] text-muted-text font-bold">
                          {numLabel}
                        </span>
                        <span className={`material-symbols-outlined text-sm ${suitMeta.color}`}>
                          {suitMeta.icon}
                        </span>
                      </div>

                      <h4 className="font-headline-md text-bright-gold text-sm group-hover:text-primary-gold transition-colors leading-tight">
                        {card.name.toUpperCase()}
                      </h4>
                      <p className="text-[11px] text-muted-text mt-0.5 italic">
                        {card.reason.split(' - ')[0]}
                      </p>

                      <div className="mt-xs pt-xs border-t border-border-gold/5 flex justify-between items-center text-[9px] font-mono-label text-muted-text">
                        <span>MATCH RATE: {Math.round(card.relevance * 100)}%</span>
                        <span className="uppercase text-[8px] tracking-wider bg-black/40 px-1.5 py-0.5 rounded border border-border-gold/10">
                          {card.suit}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Alchemical elemental watermark */}
            <span className="material-symbols-outlined absolute -bottom-16 -right-16 text-[180px] text-border-gold/5 pointer-events-none select-none font-light z-0">
              {element === 'Air'
                ? 'air'
                : element === 'Water'
                  ? 'water_drop'
                  : element === 'Fire'
                    ? 'local_fire_department'
                    : 'stars'}
            </span>
          </div>
        </div>

        {/* Section: Core Beliefs & Personality */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-gutter relative z-10">
          {/* Core Beliefs */}
          <div className="glass-panel p-md bg-[#12141f]/75 border border-border-gold rounded-lg shadow-[0_0_20px_rgba(216,180,106,0.01)]">
            <span className="font-eyebrow text-eyebrow text-muted-text uppercase">
              Core Beliefs
            </span>
            <ul className="list-disc pl-5 space-y-sm text-ivory-text/90 text-sm mt-md">
              {agent.coreBeliefs?.map((b: string, i: number) => (
                <li key={i} className="marker:text-primary-gold/60">
                  {b}
                </li>
              )) || <li className="text-muted-text">No beliefs documented in repository</li>}
            </ul>
          </div>

          {/* Personality & Current Mood */}
          <div className="glass-panel p-md bg-[#12141f]/75 border border-border-gold rounded-lg shadow-[0_0_20px_rgba(216,180,106,0.01)] flex flex-col justify-between">
            <div>
              <span className="font-eyebrow text-eyebrow text-muted-text uppercase">
                Psychological Traits
              </span>
              <div className="flex flex-wrap gap-sm mt-md">
                {asList<string>(agent.personality?.traits)?.map((t: string, i: number) => (
                  <span
                    key={i}
                    className="px-2 py-0.5 rounded border border-border-gold/20 bg-[#0b0e19]/40 text-bright-gold font-mono-label text-[10px] uppercase"
                  >
                    {t}
                  </span>
                )) || <span className="text-muted-text text-sm">None registered</span>}
              </div>
            </div>

            {agent.personality?.currentMood && (
              <div className="mt-md pt-md border-t border-border-gold/10 font-mono-data text-xs text-muted-text flex items-center justify-between">
                <span>CONSCIOUSNESS STATUS:</span>
                <span className="text-bright-gold uppercase">{agent.personality.currentMood}</span>
              </div>
            )}
          </div>
        </section>

        {/* Section: Gifts, Shadows, and Challenges */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter relative z-10">
          {/* Gifts */}
          <div className="glass-panel p-md bg-[#12141f]/75 border border-border-gold rounded-lg shadow-[0_0_20px_rgba(216,180,106,0.01)] space-y-sm">
            <span className="font-eyebrow text-eyebrow text-muted-text uppercase">
              Alchemical Gifts
            </span>
            <div className="space-y-sm pt-sm">
              {asList(agent.personality?.gifts)?.map((g: any, i: number) => (
                <div key={i} className="p-xs bg-[#0b0e19]/40 border border-border-gold/10 rounded">
                  <h5 className="font-semibold text-primary-gold text-[11px] uppercase mb-0.5">
                    {g.type}
                  </h5>
                  <p className="text-[10px] text-muted-text leading-snug">{g.description}</p>
                  {g.expression && (
                    <p className="text-[9px] text-primary-gold/60 mt-1">
                      <span className="italic">Expression:</span> {g.expression}
                    </p>
                  )}
                </div>
              )) || <p className="text-muted-text text-xs">None listed</p>}
            </div>
          </div>

          {/* Shadows */}
          <div className="glass-panel p-md bg-[#12141f]/75 border border-border-gold rounded-lg shadow-[0_0_20px_rgba(216,180,106,0.01)] space-y-sm">
            <span className="font-eyebrow text-eyebrow text-muted-text uppercase">
              Astral Shadows
            </span>
            <div className="space-y-sm pt-sm">
              {asList(agent.personality?.shadows)?.map((s: any, i: number) => (
                <div key={i} className="p-xs bg-[#0b0e19]/40 border border-border-gold/10 rounded">
                  <h5 className="font-semibold text-red-400 text-[11px] uppercase mb-0.5">
                    {s.type}
                  </h5>
                  <p className="text-[10px] text-muted-text leading-snug">{s.description}</p>
                  {s.transformationPath && (
                    <p className="text-[9px] text-red-300/60 mt-1">
                      <span className="italic">Transformation:</span> {s.transformationPath}
                    </p>
                  )}
                </div>
              )) || <p className="text-muted-text text-xs">None listed</p>}
            </div>
          </div>

          {/* Challenges */}
          <div className="glass-panel p-md bg-[#12141f]/75 border border-border-gold rounded-lg shadow-[0_0_20px_rgba(216,180,106,0.01)] space-y-sm">
            <span className="font-eyebrow text-eyebrow text-muted-text uppercase">
              Growth Challenges
            </span>
            <div className="space-y-sm pt-sm">
              {asList(agent.personality?.challenges)?.map((c: any, i: number) => (
                <div key={i} className="p-xs bg-[#0b0e19]/40 border border-border-gold/10 rounded">
                  <h5 className="font-semibold text-orange-400 text-[11px] uppercase mb-0.5">
                    {c.type}
                  </h5>
                  <p className="text-[10px] text-muted-text leading-snug">{c.description}</p>
                  {c.growthOpportunity && (
                    <p className="text-[9px] text-orange-300/60 mt-1">
                      <span className="italic">Opportunity:</span> {c.growthOpportunity}
                    </p>
                  )}
                </div>
              )) || <p className="text-muted-text text-xs">None listed</p>}
            </div>
          </div>
        </section>

        {/* Section: Abilities & Specializations */}
        <section className="glass-panel p-lg bg-[#12141f]/75 border border-border-gold rounded-lg shadow-[0_0_30px_rgba(216,180,106,0.02)] relative z-10">
          <span className="font-eyebrow text-eyebrow text-muted-text uppercase">
            Cognitive Capabilities
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter mt-md text-sm">
            <div className="p-sm bg-[#0b0e19]/40 border border-border-gold/10 rounded">
              <span className="text-[9px] uppercase text-muted-text font-eyebrow">
                Specialty Domain
              </span>
              <p className="text-ivory-text font-medium mt-1">
                {agent.abilities?.specialty || agent.specialization || 'Alchemical Theory'}
              </p>
            </div>
            <div className="p-sm bg-[#0b0e19]/40 border border-border-gold/10 rounded">
              <span className="text-[9px] uppercase text-muted-text font-eyebrow">
                Teaching Philosophy
              </span>
              <p className="text-ivory-text font-medium mt-1">
                {agent.abilities?.teachingStyle || 'Wisdom Sharing'}
              </p>
            </div>
            <div className="p-sm bg-[#0b0e19]/40 border border-border-gold/10 rounded">
              <span className="text-[9px] uppercase text-muted-text font-eyebrow">
                Resonance Signature
              </span>
              <p className="text-ivory-text font-medium mt-1">
                {agent.abilities?.resonanceType || 'Dynamic Affinity'}
              </p>
            </div>
            <div className="p-sm bg-[#0b0e19]/40 border border-border-gold/10 rounded">
              <span className="text-[9px] uppercase text-muted-text font-eyebrow">
                Unique Latent Power
              </span>
              <p className="text-ivory-text font-medium mt-1">
                {agent.abilities?.uniquePower || 'Cosmic Channeling'}
              </p>
            </div>
          </div>
          {agent.abilities?.wisdomDomains && agent.abilities.wisdomDomains.length > 0 && (
            <div className="mt-md pt-md border-t border-border-gold/10">
              <span className="text-[9px] uppercase text-muted-text font-eyebrow">
                Wisdom Domains
              </span>
              <div className="flex flex-wrap gap-xs mt-sm">
                {agent.abilities.wisdomDomains.map((d: string, i: number) => (
                  <span
                    key={i}
                    className="px-2 py-0.5 rounded border border-border-gold/15 bg-black/40 text-ivory-text font-mono-data text-xs"
                  >
                    {d}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Section: Historical Diet */}
        {agent.historicalDiet && (
          <section className="glass-panel p-lg bg-[#12141f]/75 border border-border-gold rounded-lg shadow-[0_0_30px_rgba(216,180,106,0.02)] relative z-10">
            <span className="font-eyebrow text-eyebrow text-muted-text uppercase flex items-center justify-between">
              <span>Historical Culinary Profile</span>
              {agent.historicalDiet.culturalCuisine && (
                <span className="text-xs font-mono-label text-muted-text">
                  ({agent.historicalDiet.culturalCuisine})
                </span>
              )}
            </span>
            <div className="space-y-md text-sm text-ivory-text/90 mt-md">
              {agent.historicalDiet.dietaryPhilosophy && (
                <p className="italic text-muted-text">"{agent.historicalDiet.dietaryPhilosophy}"</p>
              )}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter pt-sm">
                {agent.historicalDiet.staples && agent.historicalDiet.staples.length > 0 && (
                  <div>
                    <span className="text-[9px] uppercase text-muted-text font-eyebrow">
                      Staple Ingredients
                    </span>
                    <ul className="mt-2 space-y-1 text-xs">
                      {agent.historicalDiet.staples.map((s: string, i: number) => (
                        <li key={i} className="flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-border-gold/40"></span>
                          {s}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {agent.historicalDiet.favoriteFoods &&
                  agent.historicalDiet.favoriteFoods.length > 0 && (
                    <div>
                      <span className="text-[9px] uppercase text-muted-text font-eyebrow">
                        Favorite Dishes
                      </span>
                      <ul className="mt-2 space-y-1 text-xs">
                        {agent.historicalDiet.favoriteFoods.map((s: string, i: number) => (
                          <li key={i} className="flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-primary-gold/45"></span>
                            {s}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                {agent.historicalDiet.avoidedFoods &&
                  agent.historicalDiet.avoidedFoods.length > 0 && (
                    <div>
                      <span className="text-[9px] uppercase text-muted-text font-eyebrow">
                        Avoided/Forbidden
                      </span>
                      <ul className="mt-2 space-y-1 text-xs">
                        {agent.historicalDiet.avoidedFoods.map((s: string, i: number) => (
                          <li key={i} className="flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-red-900/40 border border-red-500/20"></span>
                            {s}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
              </div>
              <div className="pt-sm border-t border-border-gold/15 flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono-label text-[10px] uppercase tracking-wider text-muted-text">
                  WTEN 1,000-Recipe Bridge · Sole Source: alchm.kitchen
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`https://alchm.kitchen/recipes?agent=${encodeURIComponent(agent.id)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded border border-amber-400/40 bg-amber-400/15 px-3 py-1 font-mono-label text-[10px] uppercase tracking-wider text-amber-200 hover:bg-amber-400/25"
                  >
                    <Utensils className="w-3 h-3" />
                    alchm.kitchen ↗
                  </a>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Section: Sacred Stats / Celestial & Planetary Dynamics details */}
        <section className="glass-panel p-lg bg-[#12141f]/75 border border-border-gold rounded-lg shadow-[0_0_30px_rgba(216,180,106,0.02)] relative z-10">
          <span className="font-eyebrow text-eyebrow text-muted-text uppercase">
            Full Consciousness Signature
          </span>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter mt-md">
            {/* Left: Sacred 7 Progress */}
            <div className="space-y-sm">
              <span className="font-mono-label text-[10px] text-primary-gold uppercase tracking-wider block mb-sm">
                Sacred 7 Archetypes
              </span>
              {agent.sacredStats &&
                Object.entries({
                  '⚡ Power': agent.sacredStats.power,
                  '🎵 Resonance': agent.sacredStats.resonance,
                  '📖 Wisdom': agent.sacredStats.wisdom,
                  '✨ Charisma': agent.sacredStats.charisma,
                  '🔮 Intuition': agent.sacredStats.intuition,
                  '🌊 Adaptability': agent.sacredStats.adaptability,
                  '💚 Vitality': agent.sacredStats.vitality,
                }).map(([k, v]) => (
                  <div key={k} className="space-y-1">
                    <div className="flex justify-between items-center text-xs font-mono-data">
                      <span className="text-bright-gold">{k}</span>
                      <span className="text-muted-text">{Math.round(v)}%</span>
                    </div>
                    <div className="h-1.5 bg-[#0b0e19] rounded-full overflow-hidden border border-border-gold/5">
                      <div
                        className="h-full bg-primary-gold rounded-full transition-all duration-1000"
                        style={{ width: `${v}%` }}
                      />
                    </div>
                  </div>
                ))}
            </div>

            {/* Right: Planetary 12 Progress. Each is one natal longitude in disguise (lib/agents/forged-privacy-profile.ts), so a restricted view does not get them. */}
            <div className="space-y-sm">
              <span className="font-mono-label text-[10px] text-primary-gold uppercase tracking-wider block mb-sm">
                Planetary 12 Celestial Dynamics
              </span>
              {restricted && (
                <p className="font-mono-label text-[10px] uppercase tracking-wider text-muted-text">
                  Celestial dynamics are shown to this vessel’s creator only.
                </p>
              )}
              {!restricted &&
                agent.sacredStats &&
                Object.entries({
                  '☀️ Solar Agency': agent.sacredStats.solarAgency,
                  '🌙 Lunar Receptivity': agent.sacredStats.lunarReceptivity,
                  '☿ Mercurial Velocity': agent.sacredStats.mercurialVelocity,
                  '♀ Venusian Coherence': agent.sacredStats.venusianCoherence,
                  '♂ Martial Impetus': agent.sacredStats.martialImpetus,
                  '♃ Jovian Expansion': agent.sacredStats.jovianExpansion,
                  '♄ Saturnian Structure': agent.sacredStats.saturnianStructure,
                }).map(([k, v]) => (
                  <div key={k} className="space-y-1">
                    <div className="flex justify-between items-center text-xs font-mono-data">
                      <span className="text-bright-gold">{k}</span>
                      <span className="text-muted-text">{Math.round(v)}%</span>
                    </div>
                    <div className="h-1.5 bg-[#0b0e19] rounded-full overflow-hidden border border-border-gold/5">
                      <div
                        className="h-full bg-primary-gold/70 rounded-full transition-all duration-1000"
                        style={{ width: `${v}%` }}
                      />
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </section>

        {/* Section: Omnichain Seal (creator or DB-verified admin only) */}
        {(view.access === 'creator' || view.access === 'admin') && (
          <section className="relative z-10">
            <OmnichainSealPanel agentId={agent.id} agentName={agent.name} compact />
          </section>
        )}

        {/* Section: Activity logs & streams */}
        <section className="relative z-10">
          <AgentActivity
            agentName={agent.name}
            balances={balances}
            interactions={[]}
            discoursesWithheld
            activityUnavailable={view.activityDegraded}
            artifacts={artifacts}
            actions={actions}
          />
        </section>

        {/* Footer CTA */}
        <footer className="border-t border-border-gold/20 pt-lg relative z-10 flex flex-col items-center gap-md text-center">
          <p className="text-muted-text text-sm font-mono-label uppercase">
            Continue the dialogue across centuries.
          </p>
          <Button
            asChild
            size="lg"
            className="bg-primary-gold hover:bg-primary-gold/80 text-background font-mono-label text-xs uppercase tracking-wider h-[44px]"
          >
            <Link href={`/gallery/chat/${agent.id}`}>
              Start conversation with {agent.name.split(' ')[0]}
            </Link>
          </Button>
        </footer>
      </div>
    </div>
  )
}
