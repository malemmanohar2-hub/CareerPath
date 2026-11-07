import { APPLICATION_STATUS, lookup } from '../utils/status'
import { formatDateTime } from '../utils/dates'

/** Vertical timeline of an application's status history (oldest first). */
export default function ApplicationTimeline({ history }) {
  return (
    <ol className="relative ml-2 border-l border-slate-200" aria-label="Application progress">
      {history.map((h, i) => {
        const s = lookup(APPLICATION_STATUS, h.toStatus)
        const last = i === history.length - 1
        return (
          <li key={`${h.toStatus}-${h.changedAt}-${i}`} className="mb-4 ml-4 last:mb-0">
            <span className={`absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full ${last ? 'bg-sky-500 ring-4 ring-sky-100' : 'bg-slate-300'}`} aria-hidden />
            <p className={`text-sm ${last ? 'font-semibold text-navy-900' : 'text-slate-700'}`}>{s.label}</p>
            <p className="text-xs text-slate-500">{formatDateTime(h.changedAt)}</p>
            {h.remarks && <p className="mt-0.5 text-xs text-slate-600">&ldquo;{h.remarks}&rdquo;</p>}
          </li>
        )
      })}
    </ol>
  )
}
