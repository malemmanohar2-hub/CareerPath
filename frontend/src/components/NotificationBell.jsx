import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Bell, BellOff, CheckCheck } from 'lucide-react'
import Spinner from './Spinner'
import useUnreadCount from '../hooks/useUnreadCount'
import { useLive } from './LiveNotifications'
import { notificationService } from '../services/notificationService'
import { timeAgo } from '../utils/dates'
import { NOTIFICATIONS_PATH } from '../utils/navigation'

/** Bell with an unread badge and a dropdown of the latest notifications. Clicking one marks it read and opens its page. */
export default function NotificationBell({ role }) {
  const navigate = useNavigate()
  const polled = useUnreadCount()
  const live = useLive()
  const { setCount, refresh } = polled
  // The live stream is the source of truth while it is connected; otherwise the polled number is used.
  const count = live.connected && live.unread != null ? live.unread : polled.count
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState(null)
  const ref = useRef(null)

  const load = useCallback(async () => {
    try {
      const page = await notificationService.list({ page: 0, size: 6 })
      setItems(page.items)
    } catch {
      setItems([])
    }
  }, [])

  useEffect(() => {
    if (!open) return undefined
    setItems(null)
    load()
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open, load])

  // A notification that arrives while the dropdown is open shows up in the list at once.
  const liveId = live.latest?.id
  useEffect(() => { if (open && liveId != null) load() }, [liveId]) // eslint-disable-line react-hooks/exhaustive-deps

  const lower = () => { setCount((c) => Math.max(0, c - 1)); live.setUnread((c) => c - 1) }

  const openItem = async (n) => {
    setOpen(false)
    if (!n.read) {
      try { await notificationService.markRead(n.id); lower() } catch { /* ignore */ }
    }
    if (n.link) navigate(n.link)
  }

  const readAll = async () => {
    try { await notificationService.markAllRead(); setCount(0); live.setUnread(0); setItems((list) => list?.map((n) => ({ ...n, read: true }))) } catch { refresh() }
  }

  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="dialog" aria-expanded={open}
        aria-label={`${count > 0 ? `Notifications, ${count} unread` : 'Notifications'}${live.connected ? ', live' : ''}`}
        className="relative rounded-xl p-2.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-navy-800">
        <Bell className="h-5 w-5" aria-hidden />
        {live.connected && (
          <span data-testid="live-dot" title="Live: new notifications appear instantly" className="absolute bottom-1.5 right-1.5 flex h-2 w-2" aria-hidden>
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60 motion-reduce:animate-none" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white" />
          </span>
        )}
        {count > 0 && (
          <span className="absolute right-1 top-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white" aria-hidden>
            {count > 9 ? '9+' : count}
          </span>
        )}
      </button>

      {open && (
        <div role="dialog" aria-label="Notifications" className="card absolute right-0 z-40 mt-2 w-[22rem] max-w-[calc(100vw-1.5rem)] animate-pop-in overflow-hidden shadow-lift">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <h2 className="text-sm font-semibold">Notifications</h2>
            <button type="button" onClick={readAll} disabled={count === 0}
              className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:underline disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline">
              <CheckCheck className="h-3.5 w-3.5" aria-hidden /> Mark all read
            </button>
          </div>
          <div className="max-h-96 overflow-y-auto">
            {items === null && <div className="flex justify-center py-8"><Spinner className="h-5 w-5 text-navy-600" /></div>}
            {items?.length === 0 && (
              <div className="flex flex-col items-center gap-2 px-6 py-10 text-center text-sm text-slate-500">
                <BellOff className="h-6 w-6 text-slate-300" aria-hidden /> You're all caught up.
              </div>
            )}
            <ul className="divide-y divide-slate-100">
              {items?.map((n) => (
                <li key={n.id}>
                  <button type="button" onClick={() => openItem(n)} className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? 'bg-transparent' : 'bg-sky-500'}`} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className={`block text-sm ${n.read ? 'text-slate-600' : 'font-semibold text-navy-900'}`}>{n.title}</span>
                      <span className="mt-0.5 line-clamp-2 block text-xs text-slate-500">{n.message}</span>
                      <span className="mt-1 block text-[11px] text-slate-400">{timeAgo(n.createdAt)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <Link to={NOTIFICATIONS_PATH[role]} onClick={() => setOpen(false)}
            className="block border-t border-slate-100 px-4 py-2.5 text-center text-sm font-semibold text-sky-600 transition-colors hover:bg-slate-50">View all notifications</Link>
        </div>
      )}
    </div>
  )
}
