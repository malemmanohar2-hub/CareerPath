import { useCallback, useEffect, useRef, useState } from 'react'

export const STREAM_URL = '/api/notifications/stream'
export const MIN_BACKOFF_MS = 1000
export const MAX_BACKOFF_MS = 30000

/** 1 s, 2 s, 4 s ... capped at 30 s. `attempt` counts failed connections since the last good one. */
export const backoffDelay = (attempt) => Math.min(MAX_BACKOFF_MS, MIN_BACKOFF_MS * 2 ** Math.max(0, attempt))

function parse(event) {
  try {
    return JSON.parse(event.data)
  } catch {
    return null
  }
}

/**
 * One server-sent-events connection for the whole session.
 *
 *  ready         -> connected, `unread` = the server's count
 *  notification  -> `latest` = the new notification, `onNotification(n)` is called
 *  unread        -> `unread` = the new count
 *
 * If the connection drops it reconnects with growing delays. While it is down `connected` is false, which is the signal
 * for the rest of the UI to rely on the ordinary polling. Environments without EventSource (old browsers, jsdom) simply stay disconnected.
 */
export default function useLiveNotifications({ enabled = true, onNotification, url = STREAM_URL } = {}) {
  const [state, setState] = useState({ connected: false, unread: null, latest: null })
  const callback = useRef(onNotification)
  callback.current = onNotification

  useEffect(() => {
    const Source = globalThis.EventSource
    if (!enabled || typeof Source !== 'function') return undefined

    let source = null
    let timer = null
    let attempt = 0
    let closed = false

    const connect = () => {
      if (closed) return
      try {
        source = new Source(url, { withCredentials: true })
      } catch {
        timer = setTimeout(connect, backoffDelay(attempt++))
        return
      }
      const current = source
      current.addEventListener('ready', (e) => {
        if (closed || current !== source) return
        attempt = 0
        const d = parse(e)
        setState((s) => ({ ...s, connected: true, unread: typeof d?.unread === 'number' ? d.unread : s.unread }))
      })
      current.addEventListener('notification', (e) => {
        if (closed || current !== source) return
        const n = parse(e)
        if (!n) return
        setState((s) => ({ ...s, latest: n }))
        try { callback.current?.(n) } catch { /* a faulty listener must not break the stream */ }
      })
      current.addEventListener('unread', (e) => {
        if (closed || current !== source) return
        const d = parse(e)
        if (typeof d?.count === 'number') setState((s) => ({ ...s, unread: d.count }))
      })
      current.onerror = () => {
        if (closed || current !== source) return
        current.close()
        source = null
        setState((s) => (s.connected ? { ...s, connected: false } : s))
        timer = setTimeout(connect, backoffDelay(attempt++))
      }
    }

    connect()
    return () => {
      closed = true
      clearTimeout(timer)
      if (source) source.close()
      source = null
      setState({ connected: false, unread: null, latest: null })
    }
  }, [enabled, url])

  /** Lets the UI lower or set the count at once (for example after marking one read) without waiting for the server's push. */
  const setUnread = useCallback((value) => {
    setState((s) => {
      if (s.unread == null) return s // not connected yet: nothing to adjust, the poll owns the number
      const base = s.unread
      const next = typeof value === 'function' ? value(base) : value
      return { ...s, unread: Math.max(0, next) }
    })
  }, [])

  return { ...state, setUnread }
}
