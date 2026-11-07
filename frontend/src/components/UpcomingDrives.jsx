import { useEffect, useState } from 'react'
import { Flag } from 'lucide-react'
import Badge from './Badge'
import { driveService } from '../services/phase9Service'

const TONES = { UPCOMING: 'info', PLANNED: 'info', SCHEDULED: 'info', ONGOING: 'success', ACTIVE: 'success', OPEN: 'success' }

/** Drive statuses come from the server; show them in plain words, whatever they are. */
export function driveStatusLabel(status) {
  const text = String(status || '').replace(/_/g, ' ').toLowerCase()
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : 'Scheduled'
}

// A date-only string ("2026-11-10") is a calendar day, not an instant: parse it as local so it never shifts a day.
function toDate(value) {
  if (!value) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}
const fmt = (d) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

export function dateRange(start, end) {
  const a = toDate(start)
  const b = toDate(end)
  if (a && b) return a.getTime() === b.getTime() ? fmt(a) : `${fmt(a)} to ${fmt(b)}`
  const one = a || b
  return one ? fmt(one) : 'Dates to be announced'
}

/** Small card of the placement drives that have not finished. Renders nothing when there are none or the request fails. */
export default function UpcomingDrives() {
  const [drives, setDrives] = useState(null)

  useEffect(() => {
    let alive = true
    Promise.resolve()
      .then(() => driveService.upcoming())
      .then((list) => { if (alive) setDrives(Array.isArray(list) ? list : []) })
      .catch(() => { if (alive) setDrives([]) })
    return () => { alive = false }
  }, [])

  if (!drives || drives.length === 0) return null

  return (
    <section className="card p-6" aria-labelledby="drives-h">
      <h2 id="drives-h" className="flex items-center gap-2 text-base font-semibold"><Flag className="h-4 w-4 text-violet-500" aria-hidden="true" /> Upcoming placement drives</h2>
      <ul className="mt-4 space-y-3">
        {drives.map((d) => (
          <li key={d.id} className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-navy-900">{d.title}</p>
              <Badge tone={TONES[d.status] || 'neutral'}>{driveStatusLabel(d.status)}</Badge>
            </div>
            <p className="mt-1 text-xs text-slate-500">{dateRange(d.startDate, d.endDate)} &middot; {d.jobs ?? 0} {d.jobs === 1 ? 'job' : 'jobs'}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
