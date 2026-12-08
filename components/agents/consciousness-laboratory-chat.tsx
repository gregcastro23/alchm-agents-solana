'use client'

import React, { useState, useMemo } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Zap,
  Activity,
  FlaskConical,
  Microscope,
  TrendingUp,
  Users,
  Crown,
  Target,
} from 'lucide-react'

import UnifiedMultiAgentChat from '@/components/misc/unified-multi-agent-chat'
import type { CraftedAgent } from '@/lib/agent-types'
import type { ChatSession } from '@/lib/unified-agent-types'
import { MIXED_COUNCIL_PRESETS, type MixedCouncilPreset } from '@/lib/council-presets'
import { createDefaultPlanetaryConfigs } from '@/lib/planetary-config-helper'

export interface LaboratorySnapshot {
  experiment: MixedCouncilPreset | null
  session: ChatSession
  recordedAt: string
}

interface ConsciousnessLabChatProps {
  // Core functionality
  isOpen: boolean
  onClose: () => void

  // Agent sources
  historicalAgents: CraftedAgent[]

  // Initial setup
  defaultAgents?: string[] // Mix of historical and planetary IDs
  initialExperiment?: string // Preset ID

  allowAgentMixing?: boolean

  // Configuration
  title?: string
  maxAgents?: number
  allowMonica?: boolean

  // Callbacks
  onSessionUpdate?: (session: ChatSession) => void
  onAgentEvolution?: (agentId: string, evolution: any) => void
  onExperimentComplete?: (results: LaboratorySnapshot) => void
}

const EMPTY_AGENTS: string[] = []

export function ConsciousnessLaboratoryChat(props: ConsciousnessLabChatProps) {
  if (!props.isOpen) return null
  return (
    <LaboratorySession
      key={`${props.initialExperiment ?? ''}:${props.defaultAgents?.join(',') ?? ''}`}
      {...props}
    />
  )
}

function LaboratorySession({
  isOpen,
  onClose,
  historicalAgents,
  defaultAgents = EMPTY_AGENTS,
  initialExperiment,
  allowAgentMixing: _allowAgentMixing = true,
  title = 'Consciousness Research Laboratory',
  maxAgents = 8,
  allowMonica = true,
  onSessionUpdate,
  onAgentEvolution,
  onExperimentComplete,
}: ConsciousnessLabChatProps) {
  // State management
  const [selectedExperiment, setSelectedExperiment] = useState<MixedCouncilPreset | null>(
    initialExperiment ? MIXED_COUNCIL_PRESETS.find(p => p.id === initialExperiment) || null : null
  )
  const planetaryConfigs = useMemo(() => createDefaultPlanetaryConfigs(), [])
  const [agentSearch, setAgentSearch] = useState('')
  const [customAgentSelection, setCustomAgentSelection] = useState<{
    historical: string[]
    planetary: string[]
  }>(() => {
    const initial = [...new Set(defaultAgents)].slice(0, maxAgents)
    return {
      historical: initial.filter(id => historicalAgents.some(agent => agent.id === id)),
      planetary: initial.filter(id => planetaryConfigs.some(config => config.planet === id)),
    }
  })

  const [latestSession, setLatestSession] = useState<ChatSession | null>(null)
  const [snapshotSaved, setSnapshotSaved] = useState(false)
  const [showPresetSelection, setShowPresetSelection] = useState(
    !selectedExperiment && defaultAgents.length === 0
  )

  const selectedCount =
    customAgentSelection.historical.length + customAgentSelection.planetary.length
  const filteredAgents = historicalAgents.filter(agent =>
    `${agent.name} ${agent.title ?? ''}`.toLowerCase().includes(agentSearch.trim().toLowerCase())
  )

  // Final agent configuration
  const finalAgentConfiguration = useMemo(() => {
    if (selectedExperiment && selectedExperiment.id !== 'custom-synthesis') {
      return {
        historical: selectedExperiment.historicalAgentIds,
        planetary: selectedExperiment.planetaryAgentIds,
        includeMonica: allowMonica && selectedExperiment.includeMonica,
        monicaRole: selectedExperiment.monicaRole,
      }
    }

    return {
      historical: customAgentSelection.historical,
      planetary: customAgentSelection.planetary,
      includeMonica: allowMonica,
      monicaRole: 'coordinator' as const,
    }
  }, [selectedExperiment, customAgentSelection, allowMonica])

  // Active planetary configurations for selected planets
  const activePlanetaryConfigs = useMemo(() => {
    return planetaryConfigs.filter(config =>
      finalAgentConfiguration.planetary.includes(config.planet)
    )
  }, [planetaryConfigs, finalAgentConfiguration.planetary])

  // Active historical agents
  const activeHistoricalAgents = useMemo(() => {
    return historicalAgents.filter(agent => finalAgentConfiguration.historical.includes(agent.id))
  }, [historicalAgents, finalAgentConfiguration.historical])

  const historicalNames = latestSession
    ? latestSession.agents.filter(agent => agent.type === 'historical').map(agent => agent.name)
    : activeHistoricalAgents.map(agent => agent.name)
  const planetaryNames = latestSession
    ? latestSession.agents.filter(agent => agent.type === 'planetary').map(agent => agent.name)
    : activePlanetaryConfigs.map(config => config.planet)
  const coordinatorRole = latestSession
    ? latestSession.agents.find(agent => agent.type === 'monica')?.monicaData?.type
    : finalAgentConfiguration.includeMonica
      ? finalAgentConfiguration.monicaRole
      : undefined

  // Handle experiment selection
  const handleExperimentSelect = (experiment: MixedCouncilPreset) => {
    setSelectedExperiment(experiment)
    setLatestSession(null)
    setSnapshotSaved(false)
    setShowPresetSelection(false)
  }

  // Handle custom agent selection
  const handleCustomAgentToggle = (type: 'historical' | 'planetary', agentId: string) => {
    setCustomAgentSelection(prev => {
      if (prev[type].includes(agentId))
        return { ...prev, [type]: prev[type].filter(id => id !== agentId) }
      if (prev.historical.length + prev.planetary.length >= maxAgents) return prev
      return { ...prev, [type]: [...prev[type], agentId] }
    })
  }

  const handleSaveSnapshot = () => {
    if (onExperimentComplete && latestSession) {
      onExperimentComplete({
        experiment: selectedExperiment,
        session: latestSession,
        recordedAt: new Date().toISOString(),
      })
      setSnapshotSaved(true)
    }
  }

  const handleSessionUpdate = (session: ChatSession) => {
    setLatestSession(session)
    onSessionUpdate?.(session)
  }

  // Render experiment selection
  const renderExperimentSelection = () => (
    <div className="space-y-6">
      <div className="text-center">
        <div className="flex items-center justify-center gap-2 mb-2">
          <FlaskConical className="w-6 h-6 text-primary" />
          <h2 className="text-2xl font-bold">Consciousness Research Laboratory</h2>
        </div>
        <p className="text-muted-foreground">
          Design and conduct consciousness interaction experiments
        </p>
      </div>

      <Tabs
        defaultValue={initialExperiment === 'custom-synthesis' ? 'custom' : 'presets'}
        className="w-full"
      >
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="presets">Research Protocols</TabsTrigger>
          <TabsTrigger value="custom">Custom Experiment</TabsTrigger>
        </TabsList>

        <TabsContent value="presets" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {MIXED_COUNCIL_PRESETS.map(preset => (
              <Card
                key={preset.id}
                className="transition-all hover:shadow-lg hover:border-primary/50"
              >
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <CardTitle className="text-lg">{preset.name}</CardTitle>
                      <Badge variant="outline" className="mt-1">
                        {preset.difficulty}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-1 text-muted-foreground">
                      <Users className="w-4 h-4" />
                      <span className="text-sm">
                        {preset.historicalAgentIds.length + preset.planetaryAgentIds.length}
                      </span>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground mb-3">{preset.description}</p>

                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <Target className="w-4 h-4 text-blue-500" />
                      <span className="text-sm font-medium">Synthesis Type:</span>
                    </div>
                    <p className="text-sm text-muted-foreground ml-6">
                      {preset.synthesis_type
                        .replace('_', ' ')
                        .replace(/\b\w/g, l => l.toUpperCase())}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 mt-3">
                    <Crown
                      className={`w-4 h-4 ${preset.includeMonica ? 'text-purple-500' : 'text-gray-300'}`}
                    />
                    <span className="text-sm">
                      {preset.includeMonica
                        ? `Monica as ${preset.monicaRole}`
                        : 'Independent synthesis'}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1 mt-3">
                    {preset.tags.map(tag => (
                      <Badge key={tag} variant="secondary" className="text-xs">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                  <Button
                    className="mt-4 w-full"
                    onClick={() => handleExperimentSelect(preset)}
                    disabled={
                      preset.historicalAgentIds.some(
                        id => !historicalAgents.some(agent => agent.id === id)
                      ) ||
                      preset.historicalAgentIds.length + preset.planetaryAgentIds.length > maxAgents
                    }
                  >
                    Open {preset.name}
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="custom" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Design Custom Experiment</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Historical Agents Selection */}
              <div>
                <h4 className="font-medium mb-2">Historical Consciousness Agents</h4>
                <Input
                  aria-label="Search historical agents"
                  placeholder="Search by name or specialty"
                  value={agentSearch}
                  onChange={event => setAgentSearch(event.target.value)}
                  className="mb-3"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto">
                  {filteredAgents.map(agent => (
                    <label key={agent.id} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        value={agent.id}
                        checked={customAgentSelection.historical.includes(agent.id)}
                        disabled={
                          selectedCount >= maxAgents &&
                          !customAgentSelection.historical.includes(agent.id)
                        }
                        onChange={() => handleCustomAgentToggle('historical', agent.id)}
                        className="rounded"
                      />
                      <span className="text-sm">{agent.name}</span>
                    </label>
                  ))}
                </div>
                {filteredAgents.length === 0 && (
                  <p role="status" className="text-sm text-muted-foreground">
                    No historical agents match your search.
                  </p>
                )}
              </div>

              {/* Planetary Agents Selection */}
              <div>
                <h4 className="font-medium mb-2">Planetary Agents</h4>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  {planetaryConfigs.map(config => (
                    <label key={config.planet} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        value={config.planet}
                        checked={customAgentSelection.planetary.includes(config.planet)}
                        disabled={
                          selectedCount >= maxAgents &&
                          !customAgentSelection.planetary.includes(config.planet)
                        }
                        onChange={() => handleCustomAgentToggle('planetary', config.planet)}
                        className="rounded"
                      />
                      <span className="text-sm flex items-center gap-1">
                        <span style={{ color: config.color }}>{config.symbol}</span>
                        {config.planet}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="pt-4">
                <p role="status" className="mb-3 text-sm text-muted-foreground">
                  {selectedCount} of {maxAgents} agents selected
                  {allowMonica ? ', plus Monica as coordinator' : ''}.
                </p>
                <Button
                  onClick={() =>
                    handleExperimentSelect({
                      id: 'custom-synthesis',
                      name: 'Custom Synthesis Experiment',
                      description: 'Custom consciousness interaction experiment',
                      agentIds: [],
                      historicalAgentIds: customAgentSelection.historical,
                      planetaryAgentIds: customAgentSelection.planetary,
                      synthesis_type: 'consciousness_acceleration',
                      includeMonica: allowMonica,
                      monicaRole: 'coordinator',
                      tags: ['custom'],
                      difficulty: 'expert',
                      recommendedFor: ['Custom consciousness synthesis'],
                    })
                  }
                  disabled={
                    customAgentSelection.historical.length +
                      customAgentSelection.planetary.length ===
                    0
                  }
                  className="w-full"
                >
                  Start Custom Experiment
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )

  // Render laboratory controls
  const renderLabControls = () => (
    <Card className="mb-4">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Microscope className="w-5 h-5 text-primary" />
            <CardTitle className="text-lg">Research Protocol</CardTitle>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowPresetSelection(true)}>
              Change Experiment
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {/* Experiment Info */}
          <div>
            <div className="flex items-center gap-2 mb-2">
              <FlaskConical className="w-4 h-4 text-blue-500" />
              <span className="font-medium">Current Protocol</span>
            </div>
            <div className="text-sm">
              <div className="font-medium">{selectedExperiment?.name || 'Custom Protocol'}</div>
              <div className="text-muted-foreground">
                {finalAgentConfiguration.historical.length +
                  finalAgentConfiguration.planetary.length}{' '}
                agents
              </div>
            </div>
          </div>

          {/* Experiment Controls */}
          <div>
            <div className="flex items-center gap-2 mb-2">
              <Activity className="w-4 h-4 text-green-500" />
              <span className="font-medium">Session snapshot</span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleSaveSnapshot}
                disabled={!onExperimentComplete || !latestSession?.messages.length}
              >
                Save snapshot
              </Button>
            </div>
            {snapshotSaved && (
              <p role="status" className="mt-2 text-xs text-muted-foreground">
                Snapshot saved. Close the laboratory to download it.
              </p>
            )}
          </div>

          {/* Session facts from the live chat callback. */}
          {latestSession && (
            <>
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <TrendingUp className="w-4 h-4 text-purple-500" />
                  <span className="font-medium">Messages</span>
                </div>
                <div className="text-lg font-bold">{latestSession.messages.length}</div>
              </div>

              <div>
                <div className="flex items-center gap-2 mb-2">
                  <Zap className="w-4 h-4 text-amber-500" />
                  <span className="font-medium">Participants</span>
                </div>
                <div className="text-lg font-bold">{latestSession.agents.length}</div>
              </div>
            </>
          )}
        </div>

        {/* Active Agents Display */}
        <div className="mt-4 pt-4 border-t">
          <h4 className="font-medium mb-2">Active Research Subjects</h4>
          <div className="space-y-2">
            {historicalNames.length > 0 && (
              <div>
                <span className="text-sm font-medium text-muted-foreground">Historical: </span>
                <span className="text-sm">{historicalNames.join(', ')}</span>
              </div>
            )}
            {planetaryNames.length > 0 && (
              <div>
                <span className="text-sm font-medium text-muted-foreground">Planetary: </span>
                <span className="text-sm">{planetaryNames.join(', ')}</span>
              </div>
            )}
            {coordinatorRole && (
              <div>
                <span className="text-sm font-medium text-muted-foreground">Coordinator: </span>
                <span className="text-sm">Monica ({coordinatorRole})</span>
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  )

  return (
    <>
      {/* Experiment Selection Modal */}
      <Dialog
        open={showPresetSelection}
        onOpenChange={open => {
          if (!open) onClose()
        }}
      >
        <DialogContent className="max-w-6xl max-h-[90dvh] overflow-y-auto p-5 sm:p-6">
          <DialogHeader>
            <DialogTitle>Research Laboratory</DialogTitle>
            <DialogDescription>
              Choose a protocol or assemble up to {maxAgents} agents for a new conversation.
            </DialogDescription>
          </DialogHeader>
          {renderExperimentSelection()}
        </DialogContent>
      </Dialog>

      {/* Main Chat Interface */}
      <UnifiedMultiAgentChat
        key={`${selectedExperiment?.id ?? 'custom'}:${finalAgentConfiguration.historical.join(',')}:${finalAgentConfiguration.planetary.join(',')}`}
        // Core configuration
        isOpen={isOpen && !showPresetSelection}
        onClose={onClose}
        title={title}
        variant="laboratory"
        // Agent configuration
        historicalAgents={activeHistoricalAgents}
        planetaryConfigs={activePlanetaryConfigs}
        initialAgents={[
          ...finalAgentConfiguration.historical,
          ...finalAgentConfiguration.planetary,
        ]}
        maxAgents={maxAgents}
        allowMonica={finalAgentConfiguration.includeMonica}
        initialMonicaIncluded={finalAgentConfiguration.includeMonica}
        initialMonicaRole={finalAgentConfiguration.monicaRole}
        // Laboratory-specific features
        enableGroupDynamics={true}
        enableExport={true}
        enablePresets={false} // Using custom preset system
        enableMemoryPersistence={true}
        // Callbacks
        onSessionUpdate={handleSessionUpdate}
        onAgentEvolution={onAgentEvolution}
        // Custom header content
        customHeader={renderLabControls()}
      />
    </>
  )
}

export default ConsciousnessLaboratoryChat
