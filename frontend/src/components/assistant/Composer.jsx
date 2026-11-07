import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { SendHorizontal, Square } from 'lucide-react'
import { MAX_CHARS } from '../../utils/assistant'

const MAX_HEIGHT = 144

/**
 * The message box. Enter sends, Shift+Enter adds a line, the box grows with the text (up to about six lines), a counter shows the
 * 4000-character limit. While an answer streams the Send button becomes Stop, which keeps the text received so far.
 * `onSend(text)` returns true when the message was accepted (the box is then cleared).
 */
const Composer = forwardRef(function Composer({ onSend, onStop, streaming, notice, onType }, ref) {
  const [value, setValue] = useState('')
  const area = useRef(null)
  useImperativeHandle(ref, () => ({ focus: () => area.current?.focus() }), [])

  useLayoutEffect(() => {
    const el = area.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`
  }, [value])

  const empty = !value.trim()
  const submit = () => {
    if (streaming || empty) return
    if (onSend(value)) setValue('')
  }
  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent?.isComposing) { e.preventDefault(); submit() }
  }

  const len = value.length
  const tone = len >= MAX_CHARS ? 'text-red-600' : len >= MAX_CHARS * 0.9 ? 'text-amber-600' : 'text-slate-400'

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit() }} className="border-t border-slate-200 bg-white px-3 pb-2 pt-3">
      <div className="flex items-end gap-2 rounded-2xl border border-slate-300 bg-white py-1.5 pl-3.5 pr-1.5 shadow-sm focus-within:border-sky-500">
        <label htmlFor="assistant-input" className="sr-only">Ask the assistant a question</label>
        <textarea
          id="assistant-input" ref={area} rows={1} value={value} maxLength={MAX_CHARS}
          onChange={(e) => { setValue(e.target.value); onType?.() }} onKeyDown={onKeyDown}
          placeholder="Ask about aptitude, coding, interviews..."
          aria-describedby="assistant-input-help" aria-invalid={notice ? 'true' : undefined}
          className="max-h-36 min-h-[2.25rem] w-full resize-none border-0 bg-transparent px-0 py-1.5 text-sm leading-snug text-slate-800 outline-none placeholder:text-slate-400 focus:ring-0"
        />
        {streaming ? (
          <button type="button" onClick={onStop}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-slate-800 px-3 text-xs font-semibold text-white transition-colors hover:bg-slate-700">
            <Square className="h-3.5 w-3.5 fill-current" aria-hidden /> Stop
          </button>
        ) : (
          <button type="submit" disabled={empty} aria-label="Send message"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-btn-gradient text-white shadow-sm transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45">
            <SendHorizontal className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>
      <div className="mt-1.5 flex items-start justify-between gap-3 px-1 text-[11px]">
        <p id="assistant-input-help" className={notice ? 'text-red-600' : 'text-slate-500'} role={notice ? 'alert' : undefined}>
          {notice || 'Enter to send, Shift+Enter for a new line'}
        </p>
        <span className={`shrink-0 tabular-nums ${tone}`} aria-label={`${len} of ${MAX_CHARS} characters`}>{len.toLocaleString('en-US')}/{MAX_CHARS.toLocaleString('en-US')}</span>
      </div>
    </form>
  )
})

export default Composer
