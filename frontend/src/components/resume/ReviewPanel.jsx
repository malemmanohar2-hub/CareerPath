import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Lightbulb, Plus, Sparkles, Target, X } from 'lucide-react'
import Alert from '../Alert'
import Badge from '../Badge'
import Button from '../Button'
import ScoreRing from '../ScoreRing'
import SelectField from '../SelectField'
import useFocusTrap from '../../hooks/useFocusTrap'
import { parseApiError } from '../../services/api'
import { resumeBuilderService } from '../../services/resumeBuilderService'
import { studentJobService } from '../../services/jobService'
import { jobOptions } from '../../utils/jobMatch'
import { GRADES, normaliseReview } from '../../utils/resumeDraft'

const JOB_LIST_SIZE = 50

function Chips({ label, items, tone, icon: Icon, empty }) {
  return (
    <div>
      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</h4>
      {items.length === 0 ? <p className="mt-2 text-xs text-slate-500">{empty}</p> : (
        <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={label}>
          {items.map((k) => <li key={k} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${tone}`}><Icon className="h-3 w-3" aria-hidden /> {k}</li>)}
        </ul>
      )}
    </div>
  )
}

export function ReviewResult({ review, job }) {
  const grade = GRADES[review.grade]
  const passed = review.checks.filter((c) => c.ok).length
  return (
    <div className="animate-pop-in space-y-5" aria-live="polite">
      <div className="flex flex-wrap items-center gap-5">
        <ScoreRing value={review.score} size={112} stroke={10} label="Resume score" caption="score" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={grade.tone}>{grade.label}</Badge>
            <Badge tone={review.mode === 'AI' ? 'success' : 'neutral'}>{review.mode === 'AI' ? 'AI review' : 'Basic review'}</Badge>
          </div>
          <p className="mt-2 text-sm text-slate-600">{passed} of {review.checks.length} checks passed{job ? `, checked against ${job}` : ''}.</p>
        </div>
      </div>

      {review.aiSummary && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 p-3.5">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-sky-800"><Sparkles className="h-3.5 w-3.5" aria-hidden /> Overall assessment</h4>
          <p className="mt-1.5 text-sm text-slate-700">{review.aiSummary}</p>
        </div>
      )}

      {review.checks.length > 0 && (
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Checklist</h4>
          <ul className="mt-2 space-y-2" aria-label="Checklist">
            {review.checks.map((c) => (
              <li key={c.id} className="flex items-start gap-2.5 text-sm text-slate-700">
                {c.ok
                  ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                  : <X className="mt-0.5 h-4 w-4 shrink-0 text-red-500" aria-hidden />}
                <span><span className="sr-only">{c.ok ? 'Passed: ' : 'Needs attention: '}</span>{c.message}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {review.keywords && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Chips label="Keywords found" items={review.keywords.found} tone="bg-emerald-100 text-emerald-700" icon={Check} empty="None of the job's keywords appear yet." />
          <Chips label="Keywords missing" items={review.keywords.missing} tone="bg-amber-100 text-amber-800" icon={Plus} empty="Nothing missing. Nice." />
        </div>
      )}

      {review.tips.length > 0 && (
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Tips</h4>
          <ul className="mt-2 space-y-2" aria-label="Tips">
            {review.tips.map((t) => <li key={t} className="flex items-start gap-2 text-sm text-slate-700"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden /> <span>{t}</span></li>)}
          </ul>
        </div>
      )}
    </div>
  )
}

/**
 * "Review my resume": a side panel (full width on a phone). It reviews the SAVED draft, so `ensureSaved()` runs first.
 * The first time it opens it offers a review instead of running one. Optionally pick one of the open jobs to see keyword
 * coverage; picking a job also targets the editor's Improve suggestions (`onJob`).
 */
export default function ReviewPanel({ open, onClose, ensureSaved, rev, jobId, onJob }) {
  const panel = useRef(null)
  const [jobs, setJobs] = useState({ loading: false, options: [], error: null })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null) // { review, job, rev }

  useFocusTrap(panel, open, { onEscape: onClose, initialFocus: () => panel.current?.querySelector('[data-first-focus]') })

  // the job list is only fetched once, the first time the panel is opened
  const requested = useRef(false)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => {
    if (!open || requested.current) return
    requested.current = true
    setJobs((j) => ({ ...j, loading: true }))
    studentJobService.browse({ size: JOB_LIST_SIZE })
      .then((page) => mounted.current && setJobs({ loading: false, options: jobOptions(page), error: null }))
      .catch((e) => mounted.current && setJobs({ loading: false, options: [], error: parseApiError(e).message }))
  }, [open])

  const run = async () => {
    setBusy(true)
    setError(null)
    try {
      if (!(await ensureSaved())) { setError('Your latest changes could not be saved, so they cannot be reviewed yet. Check your connection and try again.'); return }
      const review = normaliseReview(await resumeBuilderService.review(jobId || null))
      if (!review) { setError('The server did not return a review. Please try again.'); return }
      setResult({ review, rev, job: jobs.options.find((o) => o.value === String(jobId))?.label || '' })
    } catch (e) {
      setError(parseApiError(e).message)
    } finally {
      setBusy(false)
    }
  }

  if (!open) return null
  const stale = result && result.rev !== rev

  return createPortal(
    <div className="no-print fixed inset-0 z-[55]">
      <div className="absolute inset-0 animate-fade-in bg-navy-950/50" onClick={onClose} aria-hidden />
      <aside ref={panel} role="dialog" aria-modal="true" aria-labelledby="review-title" tabIndex={-1}
        className="absolute inset-y-0 right-0 flex w-full max-w-md animate-slide-left flex-col bg-white shadow-lift outline-none">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <h2 id="review-title" className="flex items-center gap-2 text-lg font-bold"><Target className="h-5 w-5 text-sky-500" aria-hidden /> Review my resume</h2>
          <button type="button" onClick={onClose} aria-label="Close review" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"><X className="h-5 w-5" aria-hidden /></button>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {!result && !busy && !error && (
            <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4">
              <p className="text-sm font-semibold text-navy-900">Want a quick check before you apply?</p>
              <p className="mt-1 text-sm text-slate-600">I will score your resume, list what is missing and suggest fixes. It reviews your saved resume and takes a few seconds.</p>
              <Button className="mt-3" onClick={run} data-first-focus>Review now</Button>
            </div>
          )}

          <div>
            <SelectField label="Target a job (optional)" value={jobId || ''} onChange={(e) => { onJob(e.target.value || null); setResult(null) }}
              placeholder={jobs.loading ? 'Loading jobs...' : 'No specific job'} options={jobs.options} disabled={jobs.loading} />
            <p className="mt-1.5 text-xs text-slate-500">With a job, the review also shows which of its keywords your resume contains, and Improve suggestions aim at it.</p>
            {jobs.error && <p className="mt-1.5 text-xs text-red-600">We could not load the job list. {jobs.error}</p>}
          </div>

          {(result || busy || error) && (
            <Button onClick={run} loading={busy} variant={result ? 'secondary' : 'primary'} {...(result || error ? { 'data-first-focus': true } : {})}>{result || error ? 'Review again' : 'Review my resume'}</Button>
          )}
          {error && <Alert tone="error">{error}</Alert>}
          {stale && <Alert tone="info">You have edited your resume since this review. Review again to see the latest score.</Alert>}
          {result && <ReviewResult review={result.review} job={result.job} />}
        </div>
      </aside>
    </div>,
    document.body,
  )
}
