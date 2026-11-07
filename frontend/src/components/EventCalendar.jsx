import { ChevronLeft, ChevronRight } from 'lucide-react'
import { addMonths, dayKey, monthGrid, monthLabel, WEEKDAYS } from '../utils/calendar'

/** Colour AND words for every event type: the dot says it at a glance, the label says it to everyone. */
export const EVENT_TYPES = {
  DRIVE: { label: 'Drive', dot: 'bg-violet-500' },
  INTERVIEW: { label: 'Interview', dot: 'bg-sky-500' },
  JOB_DEADLINE: { label: 'Job deadline', dot: 'bg-amber-500' },
  OFFER_DEADLINE: { label: 'Offer deadline', dot: 'bg-rose-500' },
}
export const eventType = (type) => EVENT_TYPES[type] || { label: 'Event', dot: 'bg-slate-400' }

const pad = (n) => String(n).padStart(2, '0')
const utcKey = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
const MAX_SPAN_DAYS = 366

/**
 * Day keys ("YYYY-MM-DD") an event falls on. A drive covers every day from start to end inclusive and is read in UTC,
 * because the server sends midnight-UTC instants for the first and last day. Everything else sits on the viewer's local day.
 */
export function eventDayKeys(event) {
  const start = new Date(event.start)
  if (Number.isNaN(start.getTime())) return []
  if (event.type !== 'DRIVE') return [dayKey(start)]
  const end = event.end ? new Date(event.end) : start
  const last = Number.isNaN(end.getTime()) || end < start ? start : end
  const keys = []
  const cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()))
  const stop = Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), last.getUTCDate())
  while (cursor.getTime() <= stop && keys.length < MAX_SPAN_DAYS) {
    keys.push(utcKey(cursor))
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  return keys
}

/** { 'YYYY-MM-DD': [event, ...] }, all-day drives first, then by start time. */
export function groupEventsByDay(events) {
  const map = {}
  events.forEach((e) => eventDayKeys(e).forEach((k) => { (map[k] ||= []).push(e) }))
  Object.values(map).forEach((list) => list.sort((a, b) => (b.type === 'DRIVE') - (a.type === 'DRIVE') || new Date(a.start) - new Date(b.start)))
  return map
}

/** "5 November" in the viewer's language; used for the accessible name of a day. */
export const dayLabel = (date) => date.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })

/**
 * Month calendar of placement events. Controlled: the parent owns `month` (a Date), `selected` (day key) and the events.
 * Each day is a button; screen readers hear the date and the number of events.
 */
export default function EventCalendar({ events, month, onMonthChange, selected, onSelect }) {
  const cells = monthGrid(month)
  const byDay = groupEventsByDay(events)
  const today = dayKey(new Date())

  return (
    <section className="card p-4 sm:p-5" aria-label="Event calendar">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-base font-semibold">{monthLabel(month)}</h2>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => onMonthChange(addMonths(month, -1))} aria-label="Previous month" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><ChevronLeft className="h-4 w-4" aria-hidden /></button>
          <button type="button" onClick={() => { const n = new Date(); onMonthChange(new Date(n.getFullYear(), n.getMonth(), 1)); onSelect(today) }} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-sky-600 hover:bg-sky-50">Today</button>
          <button type="button" onClick={() => onMonthChange(addMonths(month, 1))} aria-label="Next month" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><ChevronRight className="h-4 w-4" aria-hidden /></button>
        </div>
      </div>

      <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600" aria-label="Key">
        {Object.entries(EVENT_TYPES).map(([type, t]) => (
          <li key={type} className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${t.dot}`} aria-hidden />{t.label}</li>
        ))}
      </ul>

      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-400" aria-hidden>
        {WEEKDAYS.map((d) => <div key={d} className="py-1">{d}</div>)}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1" role="grid" aria-label={monthLabel(month)}>
        {cells.map(({ date, key, inMonth }) => {
          const list = byDay[key] || []
          const isSel = selected === key
          return (
            <button key={key} type="button" role="gridcell" onClick={() => onSelect(key)} aria-selected={isSel}
              aria-label={`${dayLabel(date)}, ${list.length} event${list.length === 1 ? '' : 's'}`}
              className={`flex min-h-[3.75rem] flex-col items-center rounded-xl p-1.5 text-sm transition-colors sm:min-h-[4.75rem] ${
                isSel ? 'bg-sky-50 ring-2 ring-sky-400' : 'hover:bg-slate-50'} ${inMonth ? 'text-navy-900' : 'text-slate-300'}`}>
              <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${key === today ? 'bg-navy-800 text-white' : ''}`}>{date.getDate()}</span>
              {list.length > 0 && (
                <span className="mt-1 flex flex-wrap justify-center gap-0.5" aria-hidden>
                  {list.slice(0, 3).map((e, i) => <span key={`${e.type}-${e.start}-${i}`} className={`h-1.5 w-1.5 rounded-full ${eventType(e.type).dot}`} />)}
                  {list.length > 3 && <span className="text-[9px] font-bold text-slate-400">+{list.length - 3}</span>}
                </span>
              )}
              {list.length > 0 && <span className="mt-0.5 hidden w-full truncate text-[10px] font-medium text-slate-500 sm:block" aria-hidden>{list[0].title}</span>}
            </button>
          )
        })}
      </div>
    </section>
  )
}
