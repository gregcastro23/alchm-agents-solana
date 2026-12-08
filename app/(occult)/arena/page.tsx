'use client'

import { Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'

import { SynastryAssembly } from '@/components/alchemy/SynastryAssembly'
import { DuelChat } from '@/components/alchemy/DuelChat'
import { JingWordDuelClash } from '@/components/alchemy/JingWordDuelClash'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

const VIEWS = [
  { key: 'synastry', label: 'Synastry Pairing' },
  { key: 'duel', label: 'Active Duel' },
  { key: 'clash', label: 'Word & Jing Moves' },
] as const

function ArenaViews() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const requestedView = searchParams.get('view')
  const view = VIEWS.find(item => item.key === requestedView)?.key ?? 'synastry'

  const selectView = (nextView: string) => {
    if (nextView === view) return
    const params = new URLSearchParams(searchParams.toString())
    params.set('view', nextView)
    router.push(`/arena?${params.toString()}`, { scroll: false })
  }

  return (
    <Tabs value={view} onValueChange={selectView} activationMode="manual" className="relative">
      <div className="sticky top-16 z-40 border-b border-border bg-background/95 px-4 py-3 backdrop-blur-xl md:px-8">
        <TabsList
          aria-label="Arena views"
          className="flex h-auto w-full justify-start gap-2 overflow-x-auto bg-transparent p-0"
        >
          {VIEWS.map(item => (
            <TabsTrigger
              key={item.key}
              value={item.key}
              className="min-h-11 shrink-0 rounded-full border border-transparent px-4 py-2 font-mono text-xs data-[state=active]:border-primary/40 data-[state=active]:bg-primary/15 data-[state=active]:text-primary"
            >
              {item.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      {/* Keep drafts and selections while switching views within this visit. */}
      <TabsContent
        value="synastry"
        hidden={view !== 'synastry'}
        forceMount
        className="mt-0 data-[state=inactive]:hidden"
      >
        <SynastryAssembly onCommence={() => selectView('duel')} />
      </TabsContent>
      <TabsContent
        value="duel"
        hidden={view !== 'duel'}
        forceMount
        className="mt-0 data-[state=inactive]:hidden"
      >
        <DuelChat onAssemble={() => selectView('synastry')} />
      </TabsContent>
      <TabsContent
        value="clash"
        hidden={view !== 'clash'}
        forceMount
        className="mt-0 data-[state=inactive]:hidden"
      >
        <JingWordDuelClash />
      </TabsContent>
    </Tabs>
  )
}

export default function ArenaPage() {
  return (
    <Suspense
      fallback={
        <p role="status" className="p-8 text-muted-foreground">
          Opening the arena…
        </p>
      }
    >
      <ArenaViews />
    </Suspense>
  )
}
