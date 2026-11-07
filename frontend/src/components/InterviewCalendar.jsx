import { ChevronLeft, ChevronRight } from 'lucide-react'
import { addMonths, dayKey, formatTime, groupByDay, monthGrid, monthLabel, WEEKDAYS } from '../utils/calendar'

const DOT = {
  SCHEDULED: 'bg-sky-500', RESCHEDULED: 'bg-violet-500', RESCHEDULE_REQUESTED: 'bg-amber-500',
  COMPLETED: 'bg-emerald-500', CANCELLED: 'bg-slate-300', NO_SHOW: 'bg-red-500',
}

/**
 * Month calendar of interviews. Controlled: the parent owns `month` (a Date) and `selected` (day key).
 * Each day is a button; screen readers hear the date and the interview count.
 */
export default function InterviewCalendar({ interviews, month, onMonthChange, selected, onSelect }) {
  const cells = monthGrid(month)
  const byDay = groupByDay(interviews, (i) => i.scheduledStart)
  const today = dayKey(new Date())

  return (
    <section className="card p-4 sm:p-5" aria-label="Interview calendar">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-base font-semibold">{monthLabel(month)}</h2>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => onMonthChange(addMonths(month, -1))} aria-label="Previous month" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><ChevronLeft className="h-4 w-4" /></button>
          <button type="button" onClick={() => { const n = new Date(); onMonthChange(new Date(n.getFullYear(), n.getMonth(), 1)); onSelect(today) }} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-sky-600 hover:bg-sky-50">Today</button>
          <button type="button" onClick={() => onMonthChange(addMonths(month, 1))} aria-label="Next month" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><ChevronRight className="h-4 w-4" /></button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-400" aria-hidden>
        {WEEKDAYS.map((d) => <div key={d} className="py-1">{d}</div>)}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1" role="grid" aria-label={monthLabel(month)}>
        {cells.map(({ date, key, inMonth }) => {
          const list = byDay[key] || []
          const isSel = selected === key
          return (
            <button key={key} type="button" role="gridcell" onClick={() => onSelect(key)} aria-selected={isSel}
              aria-label={`${date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}, ${list.length} interview${list.length === 1 ? '' : 's'}`}
              className={`flex min-h-[3.75rem] flex-col items-center rounded-xl p-1.5 text-sm transition-colors sm:min-h-[4.5rem] ${
                isSel ? 'bg-sky-50 ring-2 ring-sky-400' : 'hover:bg-slate-50'} ${inMonth ? 'text-navy-900' : 'text-slate-300'}`}>
              <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${key === today ? 'bg-navy-800 text-white' : ''}`}>{date.getDate()}</span>
              {list.length > 0 && (
                <span className="mt-1 flex flex-wrap justify-center gap-0.5" aria-hidden>
                  {list.slice(0, 3).map((i) => <span key={i.id} className={`h-1.5 w-1.5 rounded-full ${DOT[i.status] || 'bg-sky-500'}`} />)}
                  {list.length > 3 && <span className="text-[9px] font-bold text-slate-400">+{list.length - 3}</span>}
                </span>
              )}
              {list.length > 0 && <span className="mt-0.5 hidden text-[10px] font-medium text-slate-500 sm:block" aria-hidden>{formatTime(list[0].scheduledStart)}</span>}
            </button>
          )
        })}
      </div>
    </section>
  )
}
