import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import useLiveNotifications from '../hooks/useLiveNotifications'
import ToastStack, { MAX_TOASTS } from './Toast'
import { notificationService } from '../services/notificationService'
import { maybeNotify } from '../utils/desktopAlerts'

const IDLE = { connected: false, unread: null, latest: null, setUnread: () => {} }
const LiveContext = createContext(IDLE)

/**
 * Opens the live notification stream once for the signed-in session and shares `{ connected, unread, latest, setUnread }`.
 * It also shows a toast for each notification that arrives. Rendered by the dashboard layout, so it lives exactly as long as the session.
 */
export function LiveNotificationsProvider({ enabled = true, children }) {
  const navigate = useNavigate()
  const [toasts, setToasts] = useState([])
  const seen = useRef(new Set())

  const onNotification = useCallback((n) => {
    if (n.id != null) {
      if (seen.current.has(n.id)) return // two tabs or a reconnect can deliver the same one twice
      seen.current.add(n.id)
      if (seen.current.size > 200) seen.current.delete(seen.current.values().next().value)
    }
    setToasts((list) => [{ ...n, id: n.id ?? `t-${Date.now()}-${Math.random()}` }, ...list.filter((t) => t.id !== n.id)].slice(0, MAX_TOASTS))
    maybeNotify(n, { navigate }) // an OS notification, only if the person opted in and this tab is in the background
  }, [navigate])

  const live = useLiveNotifications({ enabled, onNotification })
  const { connected, unread, latest, setUnread } = live

  const dismiss = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), [])

  const open = useCallback(async (toast) => {
    dismiss(toast.id)
    if (!toast.read &&typeof toast.id === 'number') {
      try {
        await notificationService.markRead(toast.id)
        setUnread((c) => c - 1)
      } catch { /* the page still opens; the next push or poll corrects the count */ }
    }
    if (toast.link) navigate(toast.link)
  }, [dismiss, navigate, setUnread])

  const value = useMemo(() => ({ connected, unread, latest, setUnread }), [connected, unread, latest, setUnread])

  return (
    <LiveContext.Provider value={value}>
      {children}
      <ToastStack toasts={toasts} onOpen={open} onDismiss={dismiss} />
    </LiveContext.Provider>
  )
}

/** `{ connected, unread, latest, setUnread }`. Outside a provider it reports "not connected", so callers fall back to polling. */
export function useLive() {
  return useContext(LiveContext)
}
