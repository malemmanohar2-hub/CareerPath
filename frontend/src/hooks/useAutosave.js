import { useCallback, useEffect, useRef, useState } from 'react'

export const AUTOSAVE_MS = 1200

/**
 * Debounced autosave. The caller bumps `rev` on every user edit; 1.2 s after the last edit `save(getPayload())` runs.
 *
 * status: 'idle' (nothing edited yet) | 'dirty' (waiting to save) | 'saving' | 'saved' | 'error'
 * - Saves never overlap: an edit made while a save is running is saved right after it.
 * - `retry()` / `flush()` save now and resolve true when everything is stored (use flush() before an action that reads the
 *   saved copy on the server, such as a review or publishing).
 * - Leaving the page with unsaved edits sends one last best-effort save.
 */
export default function useAutosave({ rev, getPayload, save, delay = AUTOSAVE_MS, enabled = true }) {
  const [status, setStatus] = useState('idle')
  const [savedAt, setSavedAt] = useState(null)
  const saved = useRef(rev) // the rev that is stored on the server
  const latest = useRef(rev)
  latest.current = rev
  const fns = useRef({ getPayload, save })
  fns.current = { getPayload, save }
  const inflight = useRef(null)
  const timer = useRef(null)
  const alive = useRef(true)

  const run = useCallback(async (force = false) => {
    clearTimeout(timer.current)
    timer.current = null
    if (inflight.current) await inflight.current
    const target = latest.current
    if (!force && target === saved.current) return true
    if (alive.current) setStatus('saving')
    const attempt = (async () => {
      try {
        await fns.current.save(fns.current.getPayload())
        saved.current = target
        return true
      } catch {
        return false
      }
    })()
    inflight.current = attempt
    const ok = await attempt
    if (inflight.current === attempt) inflight.current = null
    if (alive.current) {
      if (ok) setSavedAt(new Date())
      setStatus(!ok ? 'error' : latest.current === saved.current ? 'saved' : 'dirty')
    }
    return ok
  }, [])

  useEffect(() => {
    if (!enabled || rev === saved.current) return undefined
    setStatus((s) => (s === 'saving' ? s : 'dirty'))
    clearTimeout(timer.current)
    timer.current = setTimeout(() => run(), delay)
    return () => clearTimeout(timer.current)
  }, [rev, enabled, delay, run])

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      clearTimeout(timer.current)
      if (latest.current !== saved.current && !inflight.current) {
        try { Promise.resolve(fns.current.save(fns.current.getPayload())).catch(() => {}) } catch { /* best effort */ }
      }
    }
  }, [])

  return {
    status, savedAt,
    retry: () => run(true),
    /** Saves now; `{ force: true }` saves even when nothing was edited (a draft the server has never stored). */
    flush: (options) => run(options?.force === true),
    dirty: status === 'dirty' || status === 'saving' || status === 'error',
  }
}
