import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { RotateCcw, Sparkles, X } from 'lucide-react'
import Badge from '../Badge'
import Switch from '../Switch'
import { useAuth } from '../../context/AuthContext'
import useFocusTrap from '../../hooks/useFocusTrap'
import { firstName } from '../../utils/greeting'
import { useAssistantChat, useAssistantPanel } from './AssistantProvider'
import MessageList, { AssistantAvatar } from './MessageList'
import Composer from './Composer'
import SuggestedQuestions from './SuggestedQuestions'

export const BASIC_NOTE = 'Basic mode: answers come from the built-in help library. Ask an administrator to enable full AI.'

/**
 * The chat dialog: a bottom sheet on phones, a 400px panel at the bottom right on larger screens.
 * It is a real dialog: focus moves into it, Tab stays inside, Escape closes it and focus returns to what opened it.
 */
export default function AssistantPanel() {
  const { enabled, isOpen, close, page } = useAssistantPanel()
  const chat = useAssistantChat()
  const { user } = useAuth()
  const panel = useRef(null)
  const active = enabled && isOpen && !!chat

  useFocusTrap(panel, active, {
    onEscape: close,
    initialFocus: () => panel.current?.querySelector('#assistant-input'),
    returnTo: () => document.querySelector('[data-assistant-launcher]'),
  })

  // on a phone the sheet covers the page, so the page behind must not scroll
  useEffect(() => {
    if (!active || window.innerWidth >= 640) return undefined
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = overflow }
  }, [active])

  if (!active) return null
  const { messages, streaming, mode, usage, notice, includeProfile } = chat
  const name = firstName(user?.fullName)
  const focusInput = () => setTimeout(() => panel.current?.querySelector('#assistant-input')?.focus(), 0)

  return createPortal(
    <div className="no-print fixed inset-0 z-[58]">
      <div className="absolute inset-0 animate-fade-in bg-navy-950/45 sm:bg-navy-950/10" onClick={close} aria-hidden />
      <div
        ref={panel} role="dialog" aria-modal="true" aria-labelledby="assistant-title" tabIndex={-1}
        className="card absolute inset-x-0 bottom-0 flex h-[88dvh] animate-sheet-up flex-col overflow-hidden !rounded-b-none !rounded-t-3xl !border-0 shadow-lift outline-none sm:inset-x-auto sm:bottom-5 sm:right-5 sm:h-[min(40rem,calc(100dvh-2.5rem))] sm:w-[400px] sm:animate-pop-in sm:!rounded-3xl sm:!border"
      >
        <header className="relative shrink-0 bg-brand-gradient px-4 pb-3 pt-3.5 text-white">
          <span className="mx-auto mb-2 block h-1 w-10 rounded-full bg-white/30 sm:hidden" aria-hidden />
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-sky-200" aria-hidden><Sparkles className="h-5 w-5" /></span>
            <div className="min-w-0 flex-1">
              <h2 id="assistant-title" className="truncate text-base font-bold !text-white">CampusHire Assistant</h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-2">
                {mode === 'AI' && <span title="Answers are written by AI"><Badge tone="success">AI</Badge></span>}
                {mode === 'BASIC' && <span title={BASIC_NOTE} aria-describedby="assistant-basic-note"><Badge tone="warning">Basic mode</Badge></span>}
                {!mode && <span className="text-xs text-navy-200">Placements, aptitude, coding, interviews</span>}
              </div>
            </div>
            <button type="button" aria-label="New chat" title="New chat" onClick={() => { chat.reset(); focusInput() }} disabled={messages.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white/90 transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40">
              <RotateCcw className="h-4 w-4" aria-hidden />
            </button>
            <button type="button" onClick={close} aria-label="Close assistant" className="rounded-lg p-1.5 text-white/90 transition-colors hover:bg-white/10">
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>
        </header>

        {mode === 'BASIC' && (
          <p id="assistant-basic-note" className="shrink-0 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">{BASIC_NOTE}</p>
        )}

        <MessageList messages={messages} canRetry={chat.canRetry} onRetry={chat.retry}>
          <div className="flex flex-col gap-5 py-2">
            <div className="text-center">
              <AssistantAvatar className="mx-auto h-14 w-14" />
              <h3 className="mt-3 text-base font-bold">{name ? `Hi ${name}, how can I help?` : 'How can I help?'}</h3>
              <p className="mx-auto mt-1 max-w-xs text-sm text-slate-500">
                Ask me about aptitude, coding, interviews, your resume or how to use CampusHire. I explain step by step.
              </p>
            </div>
            <SuggestedQuestions page={page} onPick={(q) => { chat.send(q); focusInput() }} disabled={streaming} />
          </div>
        </MessageList>

        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-1.5">
          <span id="assistant-profile-label" className="text-xs font-medium text-slate-600">Use my profile to personalise answers</span>
          <Switch checked={includeProfile} onChange={chat.setIncludeProfile} labelledBy="assistant-profile-label" />
        </div>
        <Composer onSend={chat.send} onStop={chat.stop} streaming={streaming} notice={notice} onType={chat.clearNotice} />
        <p className="shrink-0 bg-white px-4 pb-3 text-center text-[11px] text-slate-500">
          AI can make mistakes. Check important facts.
          {usage && <span className="block">{usage.usedToday} of {usage.dailyLimit} messages used today</span>}
        </p>
      </div>
    </div>,
    document.body,
  )
}
