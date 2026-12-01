'use client'

import { useEffect, useId, useRef, type ReactNode } from 'react'

export interface ConfirmActionDialogProps {
  open: boolean
  title: string
  description: string
  details?: ReactNode
  confirmLabel: string
  cancelLabel?: string
  tone?: 'warn' | 'danger'
  busy?: boolean
  showNoteInput?: boolean
  note?: string
  onNoteChange?: (value: string) => void
  notePlaceholder?: string
  onConfirm: () => void
  onCancel: () => void
}

/**
 * Native top-layer confirmation dialog (`<dialog closedby="any">`) with a
 * jsdom fallback when `HTMLDialogElement.prototype.showModal` is absent.
 */
export function ConfirmActionDialog({
  open,
  title,
  description,
  details,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'warn',
  busy = false,
  showNoteInput = false,
  note = '',
  onNoteChange,
  notePlaceholder = 'Optional audit note (reason / ticket)…',
  onConfirm,
  onCancel,
}: ConfirmActionDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const pointerDownOutsideRef = useRef(false)
  const titleId = useId()
  const descId = useId()
  const noteId = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (open) {
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') {
          try {
            dialog.showModal()
          } catch {
            dialog.setAttribute('open', '')
          }
        } else {
          dialog.setAttribute('open', '')
        }
      }
    } else if (dialog.open || dialog.hasAttribute('open')) {
      if (typeof dialog.close === 'function') {
        try {
          dialog.close()
        } catch {
          dialog.removeAttribute('open')
        }
      } else {
        dialog.removeAttribute('open')
      }
    }
  }, [open])

  const isOutside = (dialog: HTMLDialogElement, e: React.PointerEvent<HTMLDialogElement>) => {
    const rect = dialog.getBoundingClientRect()
    if (rect.width === 0 && rect.height === 0) return false
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    )
  }

  const confirmClass =
    tone === 'danger'
      ? 'border-rose-500/50 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30'
      : 'border-amber-500/50 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30'

  return (
    <dialog
      ref={dialogRef}
      closedby={busy ? 'none' : 'any'}
      aria-labelledby={titleId}
      aria-describedby={descId}
      onCancel={e => {
        e.preventDefault()
        if (!busy) onCancel()
      }}
      onPointerDown={e => {
        pointerDownOutsideRef.current = isOutside(e.currentTarget, e)
      }}
      onPointerUp={e => {
        const upOutside = isOutside(e.currentTarget, e)
        if (!busy && pointerDownOutsideRef.current && upOutside) {
          onCancel()
        }
        pointerDownOutsideRef.current = false
      }}
      className="m-auto w-[min(92vw,480px)] rounded-2xl border border-white/15 bg-zinc-950 p-5 text-zinc-100 shadow-2xl backdrop:bg-black/70"
    >
      <div className="space-y-3">
        <div>
          <h2 id={titleId} className="text-base font-semibold text-zinc-50">
            {title}
          </h2>
          <p id={descId} className="mt-1 text-xs leading-relaxed text-zinc-300">
            {description}
          </p>
        </div>

        {details && (
          <div className="rounded-xl border border-white/10 bg-zinc-900/60 px-3 py-2 text-xs text-zinc-200">
            {details}
          </div>
        )}

        {showNoteInput && (
          <div>
            <label htmlFor={noteId} className="mb-1 block text-[11px] font-medium text-zinc-300">
              Audit note (optional)
            </label>
            <input
              id={noteId}
              type="text"
              value={note}
              onChange={e => onNoteChange?.(e.target.value)}
              placeholder={notePlaceholder}
              maxLength={500}
              disabled={busy}
              className="w-full rounded-lg border border-white/15 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-400/50 focus:outline-none disabled:opacity-50"
            />
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${confirmClass}`}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  )
}
