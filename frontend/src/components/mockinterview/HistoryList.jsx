import { useState } from 'react'
import { ChevronRight, History, Trash2, TrendingDown, TrendingUp } from 'lucide-react'
import Badge from '../Badge'
import { ConfirmDialog } from '../Modal'
import Sparkline from './Sparkline'
import { COMPLETED, dateLabel, gradeForScore, gradeInfo, kindLabel, scoreTone, trendOf } from '../../utils/mockInterview'

function Trend({ history }) {
  const t = trendOf(history)
  if (t.latest == null) return null
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
      <Sparkline scores={t.scores} />
      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <div><dt className="text-xs text-slate-500">Latest score</dt><dd className="text-lg font-extrabold tabular-nums text-navy-900">{t.latest}<span className="text-xs font-semibold text-slate-500">/100</span></dd></div>
        <div><dt className="text-xs text-slate-500">Best</dt><dd className="text-lg font-extrabold tabular-nums text-navy-900">{t.best}<span className="text-xs font-semibold text-slate-500">/100</span></dd></div>
        {t.delta != null && (
          <div>
            <dt className="text-xs text-slate-500">Since last time</dt>
            <dd className={`flex items-center gap-1 text-lg font-extrabold tabular-nums ${t.delta > 0 ? 'text-emerald-700' : t.delta < 0 ? 'text-amber-600' : 'text-slate-600'}`}>
              {t.delta > 0 ? <TrendingUp className="h-4 w-4" aria-hidden /> : t.delta < 0 ? <TrendingDown className="h-4 w-4" aria-hidden /> : null}
              {t.delta > 0 ? `+${t.delta}` : t.delta}
            </dd>
          </div>
        )}
      </dl>
    </div>
  )
}

/** The student's recent interviews (newest first) with the score trend, "open" and delete-with-confirm. */
export default function HistoryList({ history, onOpen, onDelete, openingId }) {
  const [target, setTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const confirm = async () => {
    setDeleting(true)
    try {
      await onDelete(target.id)
      setTarget(null)
    } catch {
      setTarget(null) // the page has already told the student what went wrong
    } finally {
      setDeleting(false)
    }
  }

  return (
    <section className="card p-5 sm:p-6" aria-labelledby="history-h">
      <h2 id="history-h" className="flex items-center gap-2 text-base font-semibold"><History className="h-4 w-4 text-sky-600" aria-hidden /> Your recent interviews</h2>
      {history.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">Nothing here yet. Finish your first mock interview and your scores and feedback will show up here, so you can watch yourself improve.</p>
      ) : (
        <div className="mt-4 space-y-4">
          <Trend history={history} />
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white" aria-label="Recent interviews">
            {history.map((h) => {
              const done = h.status === COMPLETED
              const label = `${kindLabel(h.kind)}${h.jobTitle ? `, ${h.jobTitle}` : ''}, ${dateLabel(h.createdAt)}`
              return (
                <li key={h.id} className="flex items-stretch">
                  <button type="button" onClick={() => onOpen(h.id)} disabled={openingId === h.id}
                    aria-label={`${done ? 'View results of' : 'Resume'} ${label}`}
                    className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-sky-50 disabled:opacity-60">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-navy-900">{kindLabel(h.kind)}{h.jobTitle ? ` · ${h.jobTitle}` : ''}</span>
                      <span className="block text-xs text-slate-500">{dateLabel(h.createdAt)} &middot; {h.answered} of {h.total} answered</span>
                    </span>
                    {done
                      ? <Badge tone={scoreTone(h.overallScore)}>{h.overallScore}/100</Badge>
                      : <Badge tone="warning">In progress</Badge>}
                    {done && h.overallScore != null && <span className="hidden text-xs text-slate-500 sm:inline">{gradeInfo(gradeForScore(h.overallScore)).label}</span>}
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                  </button>
                  <button type="button" onClick={() => setTarget(h)} aria-label={`Delete ${label}`}
                    className="flex w-12 shrink-0 items-center justify-center border-l border-slate-100 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600">
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
      <ConfirmDialog open={!!target} onClose={() => setTarget(null)} title="Delete this interview?" danger loading={deleting} confirmLabel="Delete"
        onConfirm={confirm}
        message="Its questions, your answers and the feedback will be removed for good. This cannot be undone." />
    </section>
  )
}
