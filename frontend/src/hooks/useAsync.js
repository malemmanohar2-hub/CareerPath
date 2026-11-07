import { useCallback, useEffect, useRef, useState } from 'react'
import { parseApiError } from '../services/api'

/** Runs an async loader on mount. Returns { data, loading, error, reload, setData }. Ignores results after unmount. */
export default function useAsync(loader) {
  const [state, setState] = useState({ data: null, loading: true, error: null })
  const alive = useRef(true)
  const loaderRef = useRef(loader)
  loaderRef.current = loader

  const run = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }))
    try {
      const data = await loaderRef.current()
      if (alive.current) setState({ data, loading: false, error: null })
    } catch (e) {
      if (alive.current) setState({ data: null, loading: false, error: parseApiError(e).message })
    }
  }, [])

  useEffect(() => {
    alive.current = true
    run()
    return () => { alive.current = false }
  }, [run])

  const setData = useCallback((data) => setState((s) => ({ ...s, data })), [])
  return { ...state, reload: run, setData }
}
