import { useEffect, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'

/** Copies text to the clipboard; resolves true on success. Falls back to a hidden textarea where the async API is missing. */
export async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch { /* fall through to the old way */ }
  try {
    const box = document.createElement('textarea')
    box.value = text
    box.setAttribute('readonly', '')
    box.style.position = 'fixed'
    box.style.opacity = '0'
    document.body.appendChild(box)
    box.select()
    const ok = document.execCommand?.('copy') ?? false
    box.remove()
    return !!ok
  } catch {
    return false
  }
}

/**
 * A code block in the same dark "pre" style as PromptText, with its language and a Copy button.
 * The code is a plain React text node: nothing in it is ever interpreted.
 */
export default function CodeBlock({ code, lang = '' }) {
  const [state, setState] = useState('idle') // 'idle' | 'copied' | 'failed'
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])

  const copy = async () => {
    const ok = await copyText(code)
    setState(ok ? 'copied' : 'failed')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setState('idle'), 2000)
  }

  return (
    <figure className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
      <figcaption className="flex items-center justify-between gap-2 border-b border-white/10 bg-white/5 px-3 py-1">
        <span className="truncate text-[11px] font-medium uppercase tracking-wide text-[#94a3b8]">{lang || 'code'}</span>
        <button type="button" onClick={copy} aria-label={lang ? `Copy ${lang} code` : 'Copy code'}
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-semibold text-[#cbd5e1] transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-offset-slate-950">
          {state === 'copied' ? <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
          {state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : 'Copy'}
        </button>
      </figcaption>
      <pre tabIndex={0} className="overflow-x-auto px-3 py-2.5 text-[13px] leading-relaxed text-[#f1f5f9]"><code className="whitespace-pre font-mono">{code}</code></pre>
      <span className="sr-only" role="status">{state === 'copied' ? 'Code copied to the clipboard' : ''}</span>
    </figure>
  )
}
