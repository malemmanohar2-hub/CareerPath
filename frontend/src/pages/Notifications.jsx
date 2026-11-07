import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, CheckCheck } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import EmptyState from '../components/EmptyState'
import Button from '../components/Button'
import Alert from '../components/Alert'
import { TableSkeleton } from '../components/Skeleton'
import useDocumentTitle from '../hooks/useDocumentTitle'
import { notificationService } from '../services/notificationService'
import { parseApiError } from '../services/api'
import { timeAgo } from '../utils/dates'

/** Full notification centre (shared by every role). */
export default function Notifications() {
  useDocumentTitle('Notifications')
  const navigate = useNavigate()
  const [tab, setTab] = useState('all')
  const [state, setState] = useState({ items: [], page: 0, totalPages: 1, loading: true, error: null })

  const load = useCallback(async (page, replace) => {
    setState((s) => ({ ...s, loading: true, error: null }))
    try {
      const r = await notificationService.list({ unreadOnly: tab === 'unread', page, size: 15 })
      setState((s) => ({ items: replace ? r.items : [...s.items, ...r.items], page: r.page, totalPages: r.totalPages, loading: false, error: null }))
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: parseApiError(e).message }))
    }
  }, [tab])

  useEffect(() => { load(0, true) }, [load])

  const open = async (n) => {
    if (!n.read) {
      try { await notificationService.markRead(n.id); setState((s) => ({ ...s, items: s.items.map((x) => (x.id === n.id ? { ...x, read: true } : x)) })) } catch { /* ignore */ }
    }
    if (n.link) navigate(n.link)
  }

  const readAll = async () => {
    try { await notificationService.markAllRead(); load(0, true) } catch (e) { setState((s) => ({ ...s, error: parseApiError(e).message })) }
  }

  const { items, loading, error, page, totalPages } = state
  return (
    <>
      <PageHeader title="Notifications" subtitle="Updates about your applications, interviews and approvals."
        actions={<Button variant="secondary" onClick={readAll}><CheckCheck className="h-4 w-4" aria-hidden /> Mark all as read</Button>} />
      <div role="tablist" aria-label="Filter" className="mb-4 inline-flex gap-1 rounded-xl bg-slate-100 p-1">
        {[['all', 'All'], ['unread', 'Unread']].map(([v, label]) => (
          <button key={v} role="tab" aria-selected={tab === v} onClick={() => setTab(v)}
            className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors ${tab === v ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500 hover:text-navy-800'}`}>{label}</button>
        ))}
      </div>
      {error && <Alert tone="error" className="mb-4">{error}</Alert>}
      {loading && items.length === 0 ? <TableSkeleton rows={4} /> : items.length === 0 ? (
        <EmptyState icon={Bell} title={tab === 'unread' ? 'Nothing unread' : 'No notifications yet'} description="You'll be notified here when something needs your attention." />
      ) : (
        <>
          <ul className="card divide-y divide-slate-100 overflow-hidden">
            {items.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => open(n)} className="flex w-full items-start gap-3 px-5 py-4 text-left transition-colors hover:bg-slate-50">
                  <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${n.read ? 'bg-slate-200' : 'bg-sky-500'}`} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm ${n.read ? 'text-slate-700' : 'font-semibold text-navy-900'}`}>{n.title}{!n.read && <span className="sr-only"> (unread)</span>}</span>
                    <span className="mt-0.5 block text-sm text-slate-500">{n.message}</span>
                  </span>
                  <span className="shrink-0 text-xs text-slate-400">{timeAgo(n.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
          {page + 1 < totalPages && <div className="mt-4 text-center"><Button variant="secondary" onClick={() => load(page + 1, false)} loading={loading}>Load more</Button></div>}
        </>
      )}
    </>
  )
}
