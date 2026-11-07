import { useCallback, useEffect, useRef, useState } from 'react'
import { notificationService } from '../services/notificationService'
import { useLive } from '../components/LiveNotifications'

/**
 * Keeps the bell badge current: fetches on mount, every `intervalMs` while the tab is visible, and when the
 * window regains focus. (Polling a tiny endpoint is simple and reliable; there is no websocket to keep alive.)
 */
export default function useUnreadCount(intervalMs = 30000) {
  const [count, setCount] = useState(0)
  const { connected } = useLive()

  const connectedRef = useRef(connected)
  connectedRef.current = connected

  const refresh = useCallback(async () => {
    try {
      setCount(await notificationService.unreadCount())
    } catch {
      /* a failed poll must never disturb the page; the next tick retries */
    }
  }, [])

  useEffect(() => {
    refresh()
    // While the live stream is up it pushes every change, so the timer only has to run as the fallback.
    const tick = () => { if (document.visibilityState === 'visible' && !connectedRef.current) refresh() }
    const timer = setInterval(tick, intervalMs)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [refresh, intervalMs])

  return { count, setCount, refresh }
}
