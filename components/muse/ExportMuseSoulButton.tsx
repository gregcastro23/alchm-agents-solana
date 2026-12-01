'use client'

import { useState } from 'react'
import { Check, Copy, Download, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

export interface ExportMuseSoulButtonProps {
  variant: 'historical' | 'birth_chart'
  soulMd: string
  setupPrompt: string
  filename: string
  agentLabel: string
  buttonLabel?: string
  buttonClassName?: string
}

export function ExportMuseSoulButton({
  variant,
  soulMd,
  setupPrompt,
  filename,
  agentLabel,
  buttonLabel = 'Muse SOUL.md',
  buttonClassName,
}: ExportMuseSoulButtonProps) {
  const [copiedTab, setCopiedTab] = useState<'soul' | 'prompt' | null>(null)

  const handleCopy = async (text: string, which: 'soul' | 'prompt') => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedTab(which)
      setTimeout(() => {
        setCopiedTab(prev => (prev === which ? null : prev))
      }, 2000)
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  }

  const handleDownload = () => {
    const blob = new Blob([soulMd], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename.endsWith('.md') ? filename : `${filename}.md`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={
            buttonClassName ??
            'border-amber-400/40 text-amber-100 hover:border-amber-400 font-mono-label text-[10px] uppercase bg-amber-500/10 h-[36px]'
          }
        >
          <Sparkles className="w-3.5 h-3.5 mr-1.5" />
          {buttonLabel}
        </Button>
      </DialogTrigger>

      <DialogContent className="max-w-2xl bg-[#10131f] border border-amber-500/30 text-slate-100">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-amber-200">
            <Sparkles className="w-4 h-4 text-amber-400" />
            Export {agentLabel} for Meta Muse
          </DialogTitle>
          <DialogDescription className="text-slate-400">
            {variant === 'birth_chart'
              ? 'Port your Birth Chart Twin into Meta Muse Library + connect live daily transits via WhatsApp or Muse chat.'
              : 'Port this Historical Vessel into Meta Muse Library + connect live transit modulation via agents.alchm.kitchen.'}
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="soul" className="w-full">
          <TabsList className="grid w-full grid-cols-2 bg-slate-900/80 border border-white/10">
            <TabsTrigger value="soul">SOUL.md (Library File)</TabsTrigger>
            <TabsTrigger value="prompt">Muse / WhatsApp Setup Prompt</TabsTrigger>
          </TabsList>

          <TabsContent value="soul" className="space-y-3 mt-3">
            <p className="text-xs text-slate-400">
              Open <span className="text-amber-200 font-medium">Meta Muse → Library → SOUL.md</span>{' '}
              and paste or replace with this file.
            </p>
            <pre className="max-h-72 overflow-auto rounded-md border border-white/10 bg-black/50 p-3 text-xs leading-relaxed text-slate-200 whitespace-pre-wrap font-mono">
              {soulMd}
            </pre>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleCopy(soulMd, 'soul')}
                className="border-white/20 text-slate-100 hover:bg-white/10"
              >
                {copiedTab === 'soul' ? (
                  <>
                    <Check className="w-3.5 h-3.5 mr-1.5 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 mr-1.5" />
                    Copy SOUL.md
                  </>
                )}
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleDownload}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-medium"
              >
                <Download className="w-3.5 h-3.5 mr-1.5" />
                Download {filename}
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="prompt" className="space-y-3 mt-3">
            <p className="text-xs text-slate-400">
              Paste into{' '}
              <span className="text-amber-200 font-medium">
                Meta Muse or your Muse WhatsApp chat
              </span>{' '}
              to connect live daily transits and schedule a 7:30 AM briefing.
            </p>
            <pre className="max-h-72 overflow-auto rounded-md border border-white/10 bg-black/50 p-3 text-xs leading-relaxed text-slate-200 whitespace-pre-wrap font-mono">
              {setupPrompt}
            </pre>
            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                onClick={() => handleCopy(setupPrompt, 'prompt')}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-medium"
              >
                {copiedTab === 'prompt' ? (
                  <>
                    <Check className="w-3.5 h-3.5 mr-1.5 text-slate-950" />
                    Copied Prompt
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 mr-1.5" />
                    Copy Setup Prompt
                  </>
                )}
              </Button>
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
