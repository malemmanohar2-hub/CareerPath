import { useCallback, useEffect, useRef, useState } from 'react'
import { parseApiError } from '../services/api'

/**
 * Loads a paged list. Re-fetches when `params` (a plain object) changes by value. Stale responses are ignored,
 * so fast typing in a search box can never show results for an older query.
 */
export default function usePagedQuery(fetcher, params) {
  const [state, setState] = useState({ data: null, loading: true, error: null })
  const latest = useRef(0)
  const key = JSON.stringify(params)
  const fetcherRef = useRef(fetcher)
  fetcherRef.current = fetcher

  const run = useCallback(async () => {
    const id = ++latest.current
    setState((s) => ({ ...s, loading: true, error: null }))
    try {
      const data = await fetcherRef.current(JSON.parse(key))
      if (id === latest.current) setState({ data, loading: false, error: null })
    } catch (e) {
      if (id === latest.current) setState({ data: null, loading: false, error: parseApiError(e).message })
    }
  }, [key])

  useEffect(() => {
    run()
    return () => { latest.current += 1 }
  }, [run])

  return { ...state, reload: run }
}
