import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import useCountUp from '../hooks/useCountUp'

const TONES = {
  blue: 'from-sky-100 to-sky-50 text-sky-600',
  violet: 'from-violet-100 to-violet-50 text-violet-600',
  green: 'from-emerald-100 to-emerald-50 text-emerald-600',
  amber: 'from-amber-100 to-amber-50 text-amber-600',
  rose: 'from-rose-100 to-rose-50 text-rose-600',
  navy: 'from-navy-100 to-navy-50 text-navy-600',
}

/**
 * A summary figure. Three flavours:
 * - plain: just shows the number;
 * - `to`: the whole card is a link to the page that lists those items;
 * - `onClick`: the whole card is a button that narrows the list on the current page (`active` marks the one applied).
 */
export default function StatCard({ icon: Icon, label, value, hint, tone = 'blue', to, onClick, active }) {
  // Whole numbers count up when the card appears (not under test, not for reduced-motion users); anything else renders as given.
  const animated = useCountUp(value)
  const shownValue = typeof value === 'number' && Number.isFinite(value)
    ? (Number.isInteger(value) ? Math.round(animated) : Number(animated).toFixed(String(value).split('.')[1]?.length || 1))
    : value
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        {Icon && (
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${TONES[tone] || TONES.blue}`}>
            <Icon className="h-5 w-5" aria-hidden />
          </span>
        )}
      </div>
      <div className="mt-3 flex items-end justify-between gap-2">
        <p className="text-3xl font-extrabold tracking-tight text-navy-900 tabular-nums">{shownValue}</p>
        {(to || onClick) && <ArrowUpRight className="mb-1 h-4 w-4 shrink-0 text-slate-400" aria-hidden />}
      </div>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </>
  )

  if (to) return <Link to={to} className="card card-hover block cursor-pointer p-5">{body}</Link>
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={!!active}
        className={`card card-hover block w-full cursor-pointer p-5 text-left ${active ? 'border-sky-500 ring-2 ring-sky-200' : ''}`}
      >
        {body}
      </button>
    )
  }
  return <div className="card card-hover p-5">{body}</div>
}
