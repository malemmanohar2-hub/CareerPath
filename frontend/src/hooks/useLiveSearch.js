import { useEffect, useState } from 'react'
import axios from 'axios'

export const MIN_CHARS = 2
export const DEBOUNCE_MS = 250
export const MAX_PER_GROUP = 5

/**
 * Debounced, cancellable search across several sources. Once `query` has at least MIN_CHARS characters it waits DEBOUNCE_MS,
 * then asks every source `source.search(term, signal)` in parallel. Typing again (or closing) aborts whatever is in flight, so
 * a slow answer to an old query can never overwrite a newer one. A failing source only marks its own group as 'error'.
 *
 * Returns { active, groups: [{ ...source, status: 'idle' | 'loading' | 'done' | 'error', items }] }.
 */
export default function useLiveSearch(sources, query, { enabled = true, delay = DEBOUNCE_MS } = {}) {
  const term = (query || '').trim()
  const active = enabled && sources.length > 0 && term.length >= MIN_CHARS
  const [state, setState] = useState({ term: '', byKey: {} })

  useEffect(() => {
    if (!active) return undefined
    const ctrl = new AbortController()
    const timer = setTimeout(() => {
      sources.forEach(async (s) => {
        let next
        try {
          next = { status: 'done', items: (await s.search(term, ctrl.signal)).slice(0, MAX_PER_GROUP) }
        } catch (e) {
          if (ctrl.signal.aborted || axios.isCancel(e)) return
          next = { status: 'error', items: [] }
        }
        if (ctrl.signal.aborted) return
        setState((prev) => (prev.term === term ? { term, byKey: { ...prev.byKey, [s.key]: next } } : { term, byKey: { [s.key]: next } }))
      })
    }, delay)
    return () => { clearTimeout(timer); ctrl.abort() }
  }, [active, term, sources, delay])

  const fresh = state.term === term ? state.byKey : {}
  const groups = sources.map((s) => ({ ...s, ...(fresh[s.key] || { status: active ? 'loading' : 'idle', items: [] }) }))
  return { active, groups }
}
