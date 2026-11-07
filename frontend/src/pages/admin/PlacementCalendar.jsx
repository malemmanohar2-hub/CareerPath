import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import EmptyState from '../../components/EmptyState'
import Alert from '../../components/Alert'
import Button from '../../components/Button'
import EventCalendar, { eventType, groupEventsByDay } from '../../components/EventCalendar'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { calendarService } from '../../services/phase9Service'
import { parseApiError } from '../../services/api'
import { dayKey, formatDayLong, formatTime, monthGrid } from '../../utils/calendar'

const utcShort = (iso) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' })

/** The window to ask for: first day of the 42-day grid up to (not including) the day after its last day. */
export function rangeFor(month) {
  const cells = monthGrid(month)
  const last = cells[cells.length - 1].date
  return { from: cells[0].key, to: dayKey(new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1)) }
}

/** "All day" for a drive, "10:00 - 11:00" for something with an end, "17:00" otherwise. */
export function timeText(e) {
  if (e.type === 'DRIVE') return e.end && utcShort(e.end) !== utcShort(e.start) ? `All day, ${utcShort(e.start)} to ${utcShort(e.end)}` : 'All day'
  return e.end ? `${formatTime(e.start)} - ${formatTime(e.end)}` : formatTime(e.start)
}

const startMonth = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), 1) }

/** Placement office: drives, interviews and deadlines on one calendar. */
export default function PlacementCalendar() {
  useDocumentTitle('Placement calendar')
  const [month, setMonth] = useState(startMonth)
  const [selected, setSelected] = useState(() => dayKey(new Date()))
  const [state, setState] = useState({ events: [], loading: true, error: null })
  const latest = useRef(0)
  const { from, to } = useMemo(() => rangeFor(month), [month])

  const load = useCallback(async () => {
    const id = ++latest.current // only the newest request may update the screen
    setState({ events: [], loading: true, error: null })
    try {
      const events = await calendarService.range(from, to)
      if (id === latest.current) setState({ events: Array.isArray(events) ? events : [], loading: false, error: null })
    } catch (e) {
      if (id === latest.current) setState({ events: [], loading: false, error: parseApiError(e).message })
    }
  }, [from, to])

  useEffect(() => {
    load()
    return () => { latest.current += 1 }
  }, [load])

  const changeMonth = (next) => {
    setMonth(next)
    const now = new Date()
    setSelected(next.getFullYear() === now.getFullYear() && next.getMonth() === now.getMonth() ? dayKey(now) : dayKey(next))
  }

  const byDay = useMemo(() => groupEventsByDay(state.events), [state.events])
  const dayEvents = byDay[selected] || []
  const dayName = formatDayLong(selected)

  return (
    <>
      <PageHeader title="Placement calendar" subtitle="Placement drives, interviews and application deadlines in one place. Pick a day to see what is on." />
      {state.error && (
        <Alert tone="error" title="Could not load the calendar" className="mb-4">
          <p>{state.error}</p>
          <Button variant="secondary" className="mt-3 !py-1.5" onClick={load}>Try again</Button>
        </Alert>
      )}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div aria-busy={state.loading}>
          <EventCalendar events={state.events} month={month} onMonthChange={changeMonth} selected={selected} onSelect={setSelected} />
          <p role="status" className="mt-2 h-4 text-xs text-slate-500">{state.loading ? 'Loading events…' : ''}</p>
        </div>
        <section className="card p-5" aria-labelledby="day-heading">
          <h2 id="day-heading" className="text-base font-semibold">{dayName}</h2>
          {state.loading ? (
            <p className="mt-4 text-sm text-slate-500">Loading events…</p>
          ) : dayEvents.length === 0 ? (
            <div className="mt-4">
              <EmptyState icon={CalendarDays} title="Nothing scheduled" description={`No drives, interviews or deadlines on ${dayName}.`} />
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100" aria-label={`Events on ${dayName}`}>
              {dayEvents.map((e, i) => {
                const t = eventType(e.type)
                return (
                  <li key={`${e.type}-${e.start}-${i}`} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700">
                        <span className={`h-2 w-2 rounded-full ${t.dot}`} aria-hidden />{t.label}
                      </span>
                      <span>{timeText(e)}</span>
                    </div>
                    <p className="mt-1.5 font-medium text-navy-900">
                      {e.link ? <Link to={e.link} className="hover:underline focus-visible:underline">{e.title}</Link> : e.title}
                    </p>
                    {e.subtitle && <p className="text-sm text-slate-500">{e.subtitle}</p>}
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>
    </>
  )
}
