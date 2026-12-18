'use client'

import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import Link from 'next/link'
import { ArrowUpRight, Box, Maximize2, MessageCircle } from 'lucide-react'
import type { AgentPreview } from '@/lib/agents/agent-preview'
import { resolveAgentAppearance } from '@/lib/agents/vessel-appearance-manifest'
import { AgentPortrait } from '@/components/agent-profile/AgentPortrait'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'

export const PENTACLES_COURT_URL = 'https://pentacles.alchm.kitchen/#agent-court-btn'

export function AgentPortraitTrigger({
  agent,
  className,
  onProfile = false,
}: {
  agent: AgentPreview
  className: string
  onProfile?: boolean
}) {
  return (
    <AgentPreviewDialog agent={agent} onProfile={onProfile}>
      <button
        type="button"
        aria-label={`Expand portrait of ${agent.name}`}
        className={`group/portrait relative shrink-0 rounded-full focus-visible:outline focus-visible:outline-offset-2 focus-visible:outline-violet-300 ${className}`}
      >
        <AgentPortrait
          src={agent.portraitUrl}
          fallback={agent.cameoUrl}
          name={agent.name}
          eager={onProfile}
          className="absolute inset-0 h-full w-full rounded-full border border-violet-300/30 object-cover transition-colors group-hover/portrait:border-violet-200"
        />
        <span className="absolute -right-0.5 top-0 grid h-5 w-5 place-items-center rounded-full border border-violet-300/35 bg-[#151128] text-violet-100 shadow-sm group-hover/portrait:bg-violet-800">
          <Maximize2 aria-hidden="true" className="h-3 w-3" />
        </span>
      </button>
    </AgentPreviewDialog>
  )
}

type Media = 'portrait' | 'cameo' | 'model'

export function AgentPreviewDialog({
  agent,
  children,
  onProfile = false,
  initialMedia,
}: {
  agent: AgentPreview
  children: ReactElement
  onProfile?: boolean
  initialMedia?: 'model'
}) {
  const [open, setOpen] = useState(false)
  const defaultMedia: Media =
    initialMedia === 'model' && agent.modelUrl ? 'model' : agent.portraitUrl ? 'portrait' : 'cameo'
  const [media, setMedia] = useState<Media>(defaultMedia)
  const cameoUrl = useMemo(
    () =>
      agent.cameoUrl ??
      (open && agent.bio ? resolveAgentAppearance(agent.id).portraitSvgDataUri : undefined),
    [open, agent.bio, agent.cameoUrl, agent.id]
  )
  const options: { key: Media; label: string }[] = []
  if (agent.portraitUrl) options.push({ key: 'portrait', label: 'Portrait' })
  if (cameoUrl && cameoUrl !== agent.portraitUrl) {
    options.push({ key: 'cameo', label: 'Cameo' })
  }
  if (agent.modelUrl) options.push({ key: 'model', label: '3D model' })

  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        setOpen(next)
        setMedia(defaultMedia)
      }}
    >
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto rounded-xl border-violet-300/20 bg-[#0f1020] p-4 text-ivory-text sm:p-6">
        <DialogHeader className="pr-7 text-left">
          <DialogTitle className="font-headline-md text-2xl">{agent.name}</DialogTitle>
          <DialogDescription className="text-muted-text">
            {agent.title || 'Agent portrait'}
          </DialogDescription>
        </DialogHeader>

        {options.length > 1 && (
          <div role="group" aria-label="Avatar view" className="flex flex-wrap gap-1.5">
            {options.map(option => (
              <button
                key={option.key}
                type="button"
                aria-pressed={media === option.key}
                onClick={() => setMedia(option.key)}
                className="rounded-md border border-violet-300/20 px-3 py-1.5 text-sm text-muted-text hover:text-ivory-text aria-pressed:border-violet-300/50 aria-pressed:bg-violet-400/15 aria-pressed:text-violet-100"
              >
                {option.label}
              </button>
            ))}
          </div>
        )}

        <div className="relative grid aspect-square max-h-[48dvh] place-items-center overflow-hidden rounded-lg border border-violet-300/20 bg-[#080915]">
          {open && media === 'model' && agent.modelUrl ? (
            <AvatarModel
              key={agent.modelUrl}
              src={agent.modelUrl}
              poster={agent.portraitUrl || cameoUrl}
              name={agent.name}
            />
          ) : (
            <AgentPortrait
              src={media === 'cameo' ? cameoUrl : agent.portraitUrl}
              fallback={media === 'cameo' ? agent.portraitUrl : cameoUrl}
              name={agent.name}
              alt={`${agent.name} ${media === 'cameo' ? 'cameo' : 'portrait'}`}
              eager
              className="absolute inset-0 h-full w-full object-contain text-6xl"
            />
          )}
        </div>

        {agent.bio && !onProfile && (
          <p className="text-sm leading-relaxed text-muted-text">{agent.bio}</p>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-violet-300/15 pt-3 text-sm">
          {!onProfile && (
            <Link
              href={`/agent/${encodeURIComponent(agent.id)}`}
              className="inline-flex items-center gap-1.5 font-semibold text-violet-200 hover:underline"
            >
              Full profile <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
            </Link>
          )}
          <Link
            href={`/gallery/chat/${encodeURIComponent(agent.id)}`}
            className="inline-flex items-center gap-1.5 text-ivory-text hover:underline"
          >
            <MessageCircle aria-hidden="true" className="h-3.5 w-3.5" /> Chat
          </Link>
          {agent.bio && (
            <a
              href={PENTACLES_COURT_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-ivory-text hover:underline"
            >
              <Box aria-hidden="true" className="h-4 w-4" /> 3D Agent Court
              <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

const MODEL_LOAD_TIMEOUT_MS = 30_000

function AvatarModel({ src, poster, name }: { src: string; poster?: string; name: string }) {
  const container = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const host = container.current
    if (!host) return
    setStatus('loading')
    let active = true
    let model: HTMLElement | undefined
    const removeModel = () => {
      model?.removeEventListener('load', ready)
      model?.removeEventListener('error', fail)
      model?.remove()
      model = undefined
    }
    const ready = () => {
      if (!active) return
      clearTimeout(timeout)
      setStatus('ready')
    }
    const fail = () => {
      if (!active) return
      active = false
      clearTimeout(timeout)
      removeModel()
      setStatus('failed')
    }
    const timeout = setTimeout(fail, MODEL_LOAD_TIMEOUT_MS)

    // The gallery and profile routes share the browser's custom-element registry.
    const loadViewer = customElements.get('model-viewer')
      ? Promise.resolve()
      : import('@google/model-viewer')

    loadViewer
      .then(() => {
        if (!active) return
        model = document.createElement('model-viewer')
        model.style.cssText = 'display:block;width:100%;height:100%;touch-action:pan-y'
        model.setAttribute('alt', `Interactive 3D avatar of ${name}`)
        model.setAttribute('camera-controls', '')
        model.setAttribute('interaction-prompt', 'none')
        model.setAttribute('shadow-intensity', '0.7')
        if (poster) model.setAttribute('poster', poster)
        model.addEventListener('load', ready)
        model.addEventListener('error', fail)
        model.setAttribute('src', src)
        host.append(model)
      })
      .catch(fail)

    return () => {
      active = false
      clearTimeout(timeout)
      removeModel()
    }
  }, [name, poster, src, attempt])

  return (
    <>
      <div ref={container} className="absolute inset-0" />
      {status !== 'ready' && (
        <>
          <AgentPortrait
            src={poster}
            name={name}
            alt={`${name} portrait`}
            eager
            className="pointer-events-none absolute inset-0 h-full w-full bg-[#080915] object-contain text-6xl"
          />
          <div className="absolute inset-x-3 bottom-3 rounded bg-black/80 p-2 text-center text-sm">
            <p role="status">
              {status === 'loading' ? 'Loading 3D avatar…' : '3D avatar could not load.'}
            </p>
            {status === 'failed' && (
              <button
                type="button"
                onClick={() => {
                  setStatus('loading')
                  setAttempt(previous => previous + 1)
                }}
                className="mt-2 rounded-md border border-violet-300/40 px-3 py-1.5 text-violet-100 hover:bg-violet-300/15"
              >
                Retry 3D model
              </button>
            )}
          </div>
        </>
      )}
    </>
  )
}
