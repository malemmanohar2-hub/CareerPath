import { useEffect, useState } from 'react'
import { Megaphone, Pin } from 'lucide-react'
import Badge from './Badge'
import { announcementService } from '../services/phase9Service'
import { timeAgo } from '../utils/dates'

const COLLAPSED = 3

/** Current announcements for the signed-in person. Renders nothing while loading, when empty, and if the request fails. */
export default function AnnouncementsPanel() {
  const [items, setItems] = useState(null)
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    let alive = true
    Promise.resolve()
      .then(() => announcementService.mine())
      .then((list) => { if (alive) setItems(Array.isArray(list) ? list : []) })
      .catch(() => { if (alive) setItems([]) })
    return () => { alive = false }
  }, [])

  if (!items || items.length === 0) return null
  const shown = showAll ? items : items.slice(0, COLLAPSED)

  return (
    <section className="card p-6" aria-labelledby="announcements-h">
      <h2 id="announcements-h" className="flex items-center gap-2 text-base font-semibold"><Megaphone className="h-4 w-4 text-sky-500" aria-hidden="true" /> Announcements</h2>
      <ul className="mt-4 space-y-3">
        {shown.map((a) => (
          <li key={a.id} className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-navy-900">{a.title}</p>
              {a.pinned && <Badge tone="warning"><Pin className="mr-1 h-3 w-3" aria-hidden="true" />Pinned</Badge>}
            </div>
            <p className="mt-1 whitespace-pre-line break-words text-sm text-slate-600">{a.body}</p>
            {a.createdAt && <p className="mt-1.5 text-xs text-slate-500"><time dateTime={a.createdAt}>{timeAgo(a.createdAt)}</time></p>}
          </li>
        ))}
      </ul>
      {items.length > COLLAPSED && (
        <button type="button" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}
          className="mt-3 text-sm font-semibold text-sky-600 hover:underline">
          {showAll ? 'Show fewer' : `Show all (${items.length})`}
        </button>
      )}
    </section>
  )
}
