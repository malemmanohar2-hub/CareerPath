import { useId, useState } from 'react'
import { X } from 'lucide-react'

const ALLOWED = /^[A-Za-z0-9 .+#/&()-]{1,80}$/

/** Free-text tags (skills). Enter or comma adds; Backspace on an empty box removes the last one. */
export default function TagInput({ label, value, onChange, hint, max = 30, placeholder = 'Type a skill and press Enter' }) {
  const id = useId()
  const [text, setText] = useState('')
  const [error, setError] = useState(null)

  const add = (raw) => {
    const t = raw.trim().replace(/\s+/g, ' ')
    if (!t) return
    if (!ALLOWED.test(t)) { setError('Use letters, numbers and . + # / & ( ) - only'); return }
    if (value.some((v) => v.toLowerCase() === t.toLowerCase())) { setText(''); setError(null); return }
    if (value.length >= max) { setError(`At most ${max} items`); return }
    onChange([...value, t])
    setText('')
    setError(null)
  }

  const onKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(text) }
    else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1))
  }

  return (
    <div>
      <label htmlFor={id} className="field-label">{label}</label>
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 py-2 focus-within:border-sky-500">
        {value.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-medium text-sky-800">
            {t}
            <button type="button" onClick={() => onChange(value.filter((v) => v !== t))} aria-label={`Remove ${t}`} className="rounded-full hover:bg-sky-200"><X className="h-3 w-3" /></button>
          </span>
        ))}
        <input id={id} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKeyDown} onBlur={() => add(text)}
          placeholder={value.length ? '' : placeholder} className="min-w-[8rem] flex-1 border-0 bg-transparent p-0.5 text-sm outline-none focus:ring-0" autoComplete="off" />
      </div>
      {error ? <p role="alert" className="field-error">{error}</p> : hint ? <p className="mt-1.5 text-xs text-slate-500">{hint}</p> : null}
    </div>
  )
}
