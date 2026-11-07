import { Check, X } from 'lucide-react'

const STAGES = ['Applied', 'Shortlisted', 'Interview', 'Selected']

/** Which of the 4 stages a status belongs to. */
export function stageOf(status) {
  switch (status) {
    case 'APPLIED': case 'UNDER_REVIEW': return 0
    case 'SHORTLISTED': return 1
    case 'ASSESSMENT': case 'TECHNICAL_INTERVIEW': case 'HR_INTERVIEW': return 2
    case 'SELECTED': case 'OFFER_ACCEPTED': case 'OFFER_DECLINED': return 3
    default: return -1
  }
}

/**
 * Horizontal progress through the hiring stages. For REJECTED / WITHDRAWN the furthest stage actually reached
 * (from the history) stays filled and the next one is marked as the end of the road.
 */
export default function ApplicationStepper({ status, history = [] }) {
  const ended = status === 'REJECTED' || status === 'WITHDRAWN'
  const reached = ended ? Math.max(0, ...history.map((h) => stageOf(h.toStatus))) : stageOf(status)
  return (
    <ol className="flex items-start" aria-label="Hiring stages">
      {STAGES.map((label, i) => {
        const done = i < reached || (i === reached && (status === 'SELECTED' || status === 'OFFER_ACCEPTED'))
        const current = i === reached && !done
        const stop = ended && i === reached + 1
        return (
          <li key={label} className="flex flex-1 items-start last:flex-none">
            <div className="flex w-16 flex-col items-center gap-1.5 text-center">
              <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold transition-colors ${
                stop ? 'bg-red-100 text-red-600 ring-2 ring-red-200' : done ? 'bg-emerald-500 text-white' : current && !ended ? 'bg-sky-500 text-white ring-4 ring-sky-100' : current ? 'bg-slate-300 text-white' : 'bg-slate-100 text-slate-400'}`}>
                {stop ? <X className="h-4 w-4" aria-hidden /> : done ? <Check className="h-4 w-4" aria-hidden /> : i + 1}
              </span>
              <span className={`text-[11px] font-medium ${done || current ? 'text-navy-900' : 'text-slate-400'}`}>{label}</span>
            </div>
            {i < STAGES.length - 1 && <span className={`mt-3.5 h-0.5 flex-1 rounded-full ${i < reached ? 'bg-emerald-400' : 'bg-slate-200'}`} aria-hidden />}
          </li>
        )
      })}
    </ol>
  )
}
