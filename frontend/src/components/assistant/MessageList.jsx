import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronsDown, Sparkles } from 'lucide-react'
import Alert from '../Alert'
import Button from '../Button'
import MessageBody from './MessageBody'

const NEAR_BOTTOM = 48

export function AssistantAvatar({ className = 'h-8 w-8' }) {
  return (
    <span className={`flex shrink-0 items-center justify-center rounded-full bg-brand-gradient text-sky-200 shadow-sm ${className}`} aria-hidden>
      <Sparkles className="h-4 w-4" />
    </span>
  )
}

function Typing() {
  return (
    <span className="inline-flex items-center gap-1 py-1" role="status">
      <span className="sr-only">CampusHire Assistant is thinking</span>
      {[0, 1, 2].map((i) => (
        <span key={i} aria-hidden className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 motion-reduce:animate-none" style={{ animationDelay: `${i * 140}ms` }} />
      ))}
    </span>
  )
}

function Note({ children }) {
  return <p className="mt-2 text-xs italic text-slate-500">{children}</p>
}

/**
 * The conversation. Student messages sit on the right, answers on the left with the assistant's avatar.
 * The newest answer is an aria-live="polite" region (marked busy while it streams, so a screen reader reads the finished
 * text once instead of every fragment). The view follows the stream until the student scrolls up; then a
 * "Jump to latest" chip appears instead of yanking the view back.
 */
export default function MessageList({ messages, canRetry, onRetry, children }) {
  const box = useRef(null)
  const stick = useRef(true)
  const [away, setAway] = useState(false)

  const toBottom = useCallback((smooth = false) => {
    const el = box.current
    if (!el) return
    if (typeof el.scrollTo === 'function') el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
    else el.scrollTop = el.scrollHeight
  }, [])

  const onScroll = () => {
    const el = box.current
    if (!el) return
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM
    stick.current = near
    setAway(!near)
  }

  const last = messages[messages.length - 1]
  // follow new text while stuck to the bottom; a message the student just sent always scrolls into view
  useLayoutEffect(() => {
    if (last?.role === 'user') stick.current = true
    if (stick.current) toBottom()
  }, [messages, last, toBottom])
  useEffect(() => { if (messages.length === 0) { stick.current = true; setAway(false) } }, [messages.length])

  const jump = () => { stick.current = true; setAway(false); toBottom(true) }
  const lastIndex = messages.length - 1

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={box} onScroll={onScroll} tabIndex={0} aria-label="Conversation" role="region"
        className="h-full overflow-y-auto overscroll-contain scroll-smooth px-4 py-4 focus-visible:ring-inset">
        {messages.length === 0 ? children : (
          <ol className="space-y-4" aria-label="Messages">
            {messages.map((m, i) => (
              <li key={m.id} className={m.role === 'user' ? 'flex justify-end' : 'flex items-start gap-2.5'}>
                {m.role === 'user' ? (
                  <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-btn-gradient px-3.5 py-2.5 text-sm leading-relaxed text-white shadow-sm">
                    <span className="sr-only">You: </span>{m.content}
                  </div>
                ) : (
                  <>
                    <AssistantAvatar />
                    <div className="min-w-0 max-w-[88%] flex-1">
                      <div className="rounded-2xl rounded-tl-md bg-slate-100 px-3.5 py-2.5"
                        {...(i === lastIndex ? { 'aria-live': 'polite', 'aria-atomic': 'false', 'aria-busy': m.streaming ? 'true' : 'false' } : {})}>
                        <span className="sr-only">CampusHire Assistant: </span>
                        {m.content ? <MessageBody text={m.content} /> : m.streaming ? <Typing /> : null}
                        {m.streaming && m.content && <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse rounded-sm bg-sky-500 align-middle motion-reduce:animate-none" aria-hidden />}
                        {m.stopReason === 'max_tokens' && <Note>This answer was cut short. Ask me to continue.</Note>}
                        {m.stopped && <Note>Stopped.</Note>}
                      </div>
                      {m.error && (
                        <Alert tone="error" className="mt-2">
                          <p>{m.error}</p>
                          {canRetry && i === lastIndex && <Button variant="secondary" className="mt-2 !px-3 !py-1 !text-xs" onClick={onRetry}>Retry</Button>}
                        </Alert>
                      )}
                    </div>
                  </>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
      {away && messages.length > 0 && (
        <button type="button" onClick={jump}
          className="absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-navy-800 shadow-lift transition-colors hover:bg-slate-50">
          <ChevronsDown className="h-3.5 w-3.5 text-sky-600" aria-hidden /> Jump to latest
        </button>
      )}
    </div>
  )
}
