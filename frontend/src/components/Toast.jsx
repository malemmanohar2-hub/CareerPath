import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { notificationMeta, TONE_BUBBLE } from '../utils/notifications'

export const TOAST_MS = 7000
export const MAX_TOASTS = 4

/**
 * One live-notification toast. Clicking the body opens its page; the close button dismisses it.
 * It leaves by itself after `duration`, but the countdown pauses while the pointer or keyboard focus is on it,
 * so someone reading or reaching for the button never loses it.
 */
export function NotificationToast({ toast, onOpen, onDismiss, duration = TOAST_MS }) {
  const { icon: Icon, tone } = notificationMeta(toast.type)
  const [paused, setPaused] = useState(false)
  const left = useRef(duration)

  useEffect(() => {
    if (paused) return undefined
    const startedAt = Date.now()
    const timer = setTimeout(() => onDismiss(toast.id), Math.max(0, left.current))
    return () => {
      clearTimeout(timer)
      left.current -= Date.now() - startedAt
    }
  }, [paused, toast.id, onDismiss])

  return (
    <div
      data-testid="live-toast"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="card pointer-events-auto relative flex animate-toast-in items-start gap-3 overflow-hidden border-sky-200 p-3.5 pr-10 shadow-lift motion-reduce:animate-none"
    >
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${TONE_BUBBLE[tone] || TONE_BUBBLE.navy}`}>
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <button type="button" onClick={() => onOpen(toast)} className="min-w-0 flex-1 rounded-lg text-left">
        <span className="block truncate text-sm font-semibold text-navy-900">{toast.title}</span>
        {toast.message && <span className="mt-0.5 line-clamp-2 block text-xs text-slate-600">{toast.message}</span>}
        {toast.link && <span className="mt-1 block text-[11px] font-semibold text-sky-600">Open</span>}
      </button>
      <button type="button" onClick={() => onDismiss(toast.id)} aria-label={`Dismiss: ${toast.title}`}
        className="absolute right-2 top-2 rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700">
        <X className="h-4 w-4" aria-hidden />
      </button>
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-sky-400/70 motion-reduce:hidden"
        style={{ animation: `toast-timer ${duration}ms linear forwards`, animationPlayState: paused ? 'paused' : 'running' }} />
    </div>
  )
}

/** The stack, top right. Newest first, at most `MAX_TOASTS`. It is a polite live region so screen readers announce arrivals without interrupting. */
export default function ToastStack({ toasts, onOpen, onDismiss }) {
  return (
    <div role="status" aria-live="polite" aria-relevant="additions" aria-label="New notifications"
      className="pointer-events-none fixed right-3 top-3 z-[95] flex w-[min(24rem,calc(100vw-1.5rem))] flex-col gap-2 sm:right-4 sm:top-4">
      {toasts.slice(0, MAX_TOASTS).map((t) => <NotificationToast key={t.id} toast={t} onOpen={onOpen} onDismiss={onDismiss} />)}
    </div>
  )
}
