import { useCallback, useEffect, useRef, useState } from 'react'
import { getCachedBank, loadBank } from '../utils/questionBank'
import { parseApiError } from '../services/api'

/**
 * The built-in question bank, fetched on first use and then kept for the rest of the page load.
 * Nothing is requested until `enabled` is true. Returns { status: 'idle'|'loading'|'ready'|'error', bank, error, reload }.
 */
export default function useQuestionBank(enabled = true) {
  const [state, setState] = useState(() => {
    const cached = getCachedBank()
    return cached ? { status: 'ready', bank: cached, error: null } : { status: 'idle', bank: null, error: null }
  })
  const alive = useRef(true)

  const load = useCallback(() => {
    setState({ status: 'loading', bank: null, error: null })
    loadBank()
      .then((bank) => { if (alive.current) setState({ status: 'ready', bank, error: null }) })
      .catch((e) => { if (alive.current) setState({ status: 'error', bank: null, error: parseApiError(e).message }) })
  }, [])

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  // Starts when first enabled, and tries again if it is enabled again after a failure.
  useEffect(() => {
    if (enabled && (state.status === 'idle' || state.status === 'error')) load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled])

  return { ...state, reload: load }
}
