'use client'

import { useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { FlaskConical, Users, Orbit, Download, ArrowRight, RefreshCw } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import type { CraftedAgent } from '@/lib/agent-types'
import { MIXED_COUNCIL_PRESETS } from '@/lib/council-presets'
import type { LaboratorySnapshot } from '@/components/agents/consciousness-laboratory-chat'

const ConsciousnessLaboratoryChat = dynamic(
  () => import('@/components/agents/consciousness-laboratory-chat'),
  {
    loading: () => (
      <p role="status" className="p-4 text-muted-foreground">
        Opening the laboratory…
      </p>
    ),
  }
)

export default function SynthesisChamberPage() {
  const [selectedExperiment, setSelectedExperiment] = useState<string | null>(null)
  const [historicalAgents, setHistoricalAgents] = useState<CraftedAgent[]>([])
  const [rosterStatus, setRosterStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [rosterAttempt, setRosterAttempt] = useState(0)
  const [snapshot, setSnapshot] = useState<LaboratorySnapshot | null>(null)
  const agentsById = useMemo(
    () => new Map(historicalAgents.map(agent => [agent.id, agent])),
    [historicalAgents]
  )

  useEffect(() => {
    const controller = new AbortController()
    setRosterStatus('loading')
    fetch('/api/agents', { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Roster unavailable')
        return response.json()
      })
      .then(result => {
        if (controller.signal.aborted) return
        if (!result.success || !Array.isArray(result.agents) || result.agents.length === 0) {
          throw new Error('Roster unavailable')
        }
        setHistoricalAgents(result.agents)
        setRosterStatus('ready')
      })
      .catch(() => {
        if (!controller.signal.aborted) setRosterStatus('error')
      })
    return () => controller.abort()
  }, [rosterAttempt])

  const downloadSnapshot = () => {
    if (!snapshot) return
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' })
    )
    const link = document.createElement('a')
    link.href = url
    link.download = `alchm-laboratory-${snapshot.recordedAt.slice(0, 10)}.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="container mx-auto max-w-6xl px-4 py-10 space-y-8">
      <header className="max-w-3xl space-y-4">
        <div className="flex items-center gap-2 text-sm font-medium text-primary">
          <FlaskConical className="h-5 w-5" aria-hidden="true" />
          Create &amp; Play
        </div>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          Consciousness Synthesis Chamber
        </h1>
        <p className="text-lg text-muted-foreground">
          Bring historical minds and planetary guides into one conversation. Start with a curated
          council or choose your own participants, then save a snapshot of the discussion.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button
            onClick={() => setSelectedExperiment('custom-synthesis')}
            disabled={rosterStatus === 'loading'}
          >
            <FlaskConical className="mr-2 h-4 w-4" />
            Build a custom council
          </Button>
          <Button variant="outline" asChild>
            <Link href="/gallery">Explore historical agents</Link>
          </Button>
          <Button variant="ghost" asChild>
            <Link href="/planetary-agents">
              Explore planetary guides
              <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        {[
          [
            'Choose your council',
            'Mix up to 8 historical and planetary agents, with Monica available to coordinate.',
          ],
          [
            'Explore a question',
            'Compare perspectives in a shared conversation and change protocols when you need a fresh start.',
          ],
          [
            'Keep the discussion',
            'Save a session snapshot and download it for later reading. Snapshots stay here only during this visit.',
          ],
        ].map(([title, description], index) => (
          <Card key={title} className="border-white/10 bg-card/70">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">
                {index + 1}. {title}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">{description}</CardContent>
          </Card>
        ))}
      </div>

      {rosterStatus === 'loading' && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading historical agents…
        </p>
      )}
      {rosterStatus === 'error' && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/30 bg-amber-400/10 p-4"
        >
          <p className="text-sm text-amber-100">
            Historical agents are unavailable. Retry, or build a custom council with planetary
            guides.
          </p>
          <Button variant="outline" onClick={() => setRosterAttempt(attempt => attempt + 1)}>
            <RefreshCw className="mr-2 h-4 w-4" />
            Retry roster
          </Button>
        </div>
      )}

      {snapshot && (
        <Card className="border-primary/30 bg-primary/5">
          <CardHeader>
            <CardTitle className="text-lg">Latest session snapshot</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center justify-between gap-4">
            <div role="status" className="space-y-1">
              <p className="font-medium">{snapshot.experiment?.name ?? 'Custom council'}</p>
              <p className="text-sm text-muted-foreground">
                {snapshot.session.messages.length} messages · {snapshot.session.agents.length}{' '}
                participants
              </p>
              <p className="text-xs text-muted-foreground">
                Download to keep a copy after leaving this page.
              </p>
            </div>
            <Button variant="outline" onClick={downloadSnapshot}>
              <Download className="mr-2 h-4 w-4" />
              Download snapshot
            </Button>
          </CardContent>
        </Card>
      )}

      <section aria-labelledby="research-protocols" className="space-y-4">
        <div>
          <h2 id="research-protocols" className="text-2xl font-semibold">
            Choose a research protocol
          </h2>
          <p className="mt-2 text-muted-foreground">Each card opens the council shown below.</p>
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          {MIXED_COUNCIL_PRESETS.map(experiment => {
            const missingAgents = experiment.historicalAgentIds.filter(id => !agentsById.has(id))
            const canStart = rosterStatus === 'ready' && missingAgents.length === 0
            return (
              <Card key={experiment.id} className="flex flex-col border-white/10 bg-card/80">
                <CardHeader className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="capitalize">
                      {experiment.difficulty}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {experiment.historicalAgentIds.length + experiment.planetaryAgentIds.length}{' '}
                      agents{experiment.includeMonica ? ' + Monica' : ''}
                    </span>
                  </div>
                  <CardTitle className="text-xl">{experiment.name}</CardTitle>
                  <p className="text-sm text-muted-foreground">{experiment.description}</p>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col gap-5">
                  <div>
                    <h3 className="mb-2 flex items-center gap-2 text-sm font-medium">
                      <Users className="h-4 w-4 text-primary" />
                      Historical minds
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {experiment.historicalAgentIds.map(id => {
                        const agent = agentsById.get(id)
                        return agent ? (
                          <Link
                            key={id}
                            href={`/agent/${encodeURIComponent(id)}`}
                            className="rounded-md border border-white/15 px-2 py-1 text-sm hover:border-primary/50 hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                          >
                            {agent.name}
                          </Link>
                        ) : (
                          <span
                            key={id}
                            className="px-2 py-1 text-sm capitalize text-muted-foreground"
                          >
                            {id.replace(/-/g, ' ')}
                          </span>
                        )
                      })}
                    </div>
                  </div>
                  <div>
                    <h3 className="mb-2 flex items-center gap-2 text-sm font-medium">
                      <Orbit className="h-4 w-4 text-primary" />
                      Planetary guides
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      {experiment.planetaryAgentIds.join(' · ')}
                    </p>
                  </div>
                  {rosterStatus === 'ready' && missingAgents.length > 0 && (
                    <p className="text-sm text-amber-200">
                      Some participants are unavailable. Choose a custom council to continue.
                    </p>
                  )}
                  <Button
                    className="mt-auto w-full"
                    disabled={!canStart}
                    onClick={() => setSelectedExperiment(experiment.id)}
                    aria-label={`Start ${experiment.name}`}
                  >
                    Start council
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </CardContent>
              </Card>
            )
          })}
        </div>
      </section>

      {selectedExperiment && (
        <ConsciousnessLaboratoryChat
          isOpen
          onClose={() => setSelectedExperiment(null)}
          historicalAgents={historicalAgents}
          initialExperiment={selectedExperiment}
          maxAgents={8}
          allowMonica
          onExperimentComplete={setSnapshot}
        />
      )}
    </div>
  )
}
