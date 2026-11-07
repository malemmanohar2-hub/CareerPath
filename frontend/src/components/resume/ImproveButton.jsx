import { useRef, useState } from 'react'
import { Lightbulb, Sparkles } from 'lucide-react'
import Badge from '../Badge'
import Button from '../Button'
import { parseApiError } from '../../services/api'
import { resumeBuilderService } from '../../services/resumeBuilderService'
import { useEditor } from './editorContext'

const MAX_TEXT = 1200

/**
 * "Improve" for one summary or bullet. In AI mode it asks for up to three rewrites; each has "Use this" (replaces the text) and the
 * whole list can be dismissed. In basic mode the same call returns rule-based tips, so the button says "Get tips" and the tips are
 * listed as plain advice: nothing there is offered as replacement text.
 * `kind`: summary | bullet | project | experience. `label` names the field for screen readers.
 */
export default function ImproveButton({ kind, text, context, label, maxChars, onApply }) {
  const { mode, onMode, jobId } = useEditor()
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null) // { mode, suggestions }
  const [error, setError] = useState(null)
  const panel = useRef(null)
  const trigger = useRef(null)
  const basic = mode === 'BASIC'
  const empty = !String(text ?? '').trim()

  const close = () => { setResult(null); setError(null); setTimeout(() => trigger.current?.focus(), 0) }

  const ask = async () => {
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const res = await resumeBuilderService.improve({ kind, text: String(text).trim().slice(0, MAX_TEXT), context, jobId })
      const suggestions = (Array.isArray(res?.suggestions) ? res.suggestions : []).filter((s) => typeof s === 'string' && s.trim()).slice(0, 3)
      const m = res?.mode === 'AI' || res?.mode === 'BASIC' ? res.mode : (mode || 'BASIC')
      onMode?.(m)
      setResult({ mode: m, suggestions })
      setTimeout(() => panel.current?.focus(), 0)
    } catch (e) {
      setError(parseApiError(e).message)
    } finally {
      setBusy(false)
    }
  }

  const use = (s) => {
    onApply(maxChars ? s.slice(0, maxChars) : s)
    close()
  }

  return (
    <div className="min-w-0">
      <button ref={trigger} type="button" onClick={ask} disabled={busy || empty} aria-busy={busy || undefined}
        title={empty ? 'Write something first, then ask for help' : undefined}
        aria-label={`${basic ? 'Get tips for' : 'Improve'} ${label}`}
        className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800 transition-colors hover:border-sky-400 disabled:cursor-not-allowed disabled:opacity-50">
        {basic ? <Lightbulb className="h-3.5 w-3.5" aria-hidden /> : <Sparkles className="h-3.5 w-3.5" aria-hidden />}
        <span aria-hidden>{busy ? (basic ? 'Looking...' : 'Thinking...') : basic ? 'Get tips' : 'Improve'}</span>
      </button>

      {error && <p role="alert" className="mt-1.5 text-xs text-red-600">{error}</p>}

      {result && (
        <div ref={panel} tabIndex={-1} role="region" aria-label={`${result.mode === 'BASIC' ? 'Tips' : 'Suggestions'} for ${label}`}
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close() } }}
          className="mt-2 animate-pop-in rounded-xl border border-sky-200 bg-sky-50 p-3 outline-none">
          <div className="mb-2 flex items-center gap-2">
            <p className="text-xs font-semibold text-navy-900">{result.mode === 'BASIC' ? 'Tips' : 'Suggestions'}</p>
            <Badge tone={result.mode === 'AI' ? 'success' : 'warning'}>{result.mode === 'AI' ? 'AI' : 'Basic mode'}</Badge>
          </div>
          {result.suggestions.length === 0 ? (
            <p className="text-sm text-slate-600">Nothing to suggest right now. Try adding more detail and ask again.</p>
          ) : result.mode === 'AI' ? (
            <ul className="space-y-2">
              {result.suggestions.map((s, i) => (
                <li key={i} className="rounded-lg border border-slate-200 bg-white p-2.5">
                  <p className="text-sm text-slate-800">{s}</p>
                  <Button variant="secondary" className="mt-2 !px-3 !py-1 !text-xs" onClick={() => use(s)} aria-label={`Use suggestion ${i + 1}`}>Use this</Button>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="space-y-1.5">
              {result.suggestions.map((s, i) => (
                <li key={i} className="flex items-start gap-2 text-sm text-slate-700"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden /><span>{s}</span></li>
              ))}
            </ul>
          )}
          <div className="mt-2.5 flex justify-end">
            <Button variant="ghost" className="!px-3 !py-1 !text-xs" onClick={close}>Dismiss</Button>
          </div>
        </div>
      )}
    </div>
  )
}
