import { useMemo } from 'react'
import { CheckCircle2, Clock, HelpCircle, Sparkles, Target, ThumbsUp } from 'lucide-react'
import Alert from './Alert'
import Button from './Button'
import { Skeleton } from './Skeleton'
import Switch from './Switch'
import useQuestionBank from '../hooks/useQuestionBank'
import { templateSize } from '../utils/questionBank'
import { fmtMinutes, plural } from '../utils/recruiterExams'
import { analyseSkills } from '../utils/skillMatch'

/**
 * "Start from a template" for a new exam: one card per ready-made exam shape. Choosing one calls
 * onApply(template, bankQuestions); the page does the sampling, so it can ask before replacing questions.
 * The first template (the short skill check) is promoted as the recommended one. When the job has skills, a switch decides whether
 * the technical questions are matched to them; `matchReport` is what the last applied template matched ({ text, noTechnical }).
 * It is an extra: if the bank cannot be loaded the rest of the builder still works.
 */
export default function ExamTemplatePanel({ appliedId, disabled, onApply, skills = [], matchEnabled = true, onMatchChange, matchReport = null }) {
  const { status, bank, error, reload } = useQuestionBank(true)
  const templates = bank?.templates || []
  const analysis = useMemo(() => (bank && skills.length ? analyseSkills(bank.questions, skills) : { matched: [], unmatched: [] }), [bank, skills])

  if (status === 'ready' && templates.length === 0) return null

  return (
    <section aria-label="Start from a template" className="card overflow-hidden">
      <div className="flex items-start gap-3 border-b border-slate-100 bg-gradient-to-r from-sky-50 to-transparent px-5 py-4">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-100 to-navy-100 text-navy-700"><Sparkles className="h-5 w-5" aria-hidden /></span>
        <div>
          <h2 className="text-base font-semibold">Start from a template</h2>
          <p className="text-sm text-slate-500">A short, ready-made exam: questions picked at random from our bank, matched to the job's skills where we can. You can still edit everything.</p>
        </div>
      </div>
      <div className="p-5">
        {(status === 'loading' || status === 'idle') && (
          <div role="status" aria-label="Loading templates" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-40 rounded-2xl" />)}
          </div>
        )}
        {status === 'error' && (
          <Alert tone="warning" title="Templates are not available right now">
            <p>{error} You can still add questions yourself.</p>
            <Button variant="secondary" className="mt-3 !py-1.5" onClick={reload}>Try again</Button>
          </Alert>
        )}
        {status === 'ready' && skills.length > 0 && (
          <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p id="skill-match-label" className="text-sm font-medium text-navy-900">Match questions to this job&apos;s skills</p>
                <p id="skill-match-help" className="text-xs text-slate-500">Job skills: {skills.join(', ')}. The technical questions prefer these skills; the rest come from the general pool.</p>
              </div>
              <Switch labelledBy="skill-match-label" describedBy="skill-match-help" checked={matchEnabled} onChange={(v) => onMatchChange?.(v)} disabled={disabled} />
            </div>
            {matchEnabled && analysis.unmatched.length > 0 && (
              <p className="mt-2 text-xs text-amber-800">
                <span className="font-semibold">No bank questions for: </span>{analysis.unmatched.join(', ')}. {analysis.unmatched.length === 1 ? 'This skill is' : 'These skills are'} not tested by a template; add your own questions for {analysis.unmatched.length === 1 ? 'it' : 'them'}.
              </p>
            )}
            {matchReport && (
              <p role="status" className="mt-2 text-xs font-medium text-emerald-800">
                {matchReport.text || (matchReport.noTechnical ? "This template has no technical questions, so the job's skills are not used." : '')}
              </p>
            )}
          </div>
        )}
        {status === 'ready' && (
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {templates.map((t, index) => {
              const applied = appliedId === t.id
              const recommended = index === 0
              return (
                <li key={t.id}>
                  <article aria-label={t.name} className={`card flex h-full flex-col p-4 ${applied ? 'border-sky-500 ring-2 ring-sky-200' : recommended ? 'border-sky-300 bg-sky-50/40 ring-1 ring-sky-200' : ''}`}>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-navy-900">{t.name}</h3>
                      {applied && <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Applied</span>}
                    </div>
                    {recommended && <span className="mt-1 inline-flex w-fit items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-800"><ThumbsUp className="h-3 w-3" aria-hidden /> Recommended</span>}
                    <p className="mt-1 text-xs text-slate-500">{t.description}</p>
                    <dl className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
                      <div className="flex items-center gap-1"><HelpCircle className="h-3.5 w-3.5 text-slate-400" aria-hidden /><dt className="sr-only">Questions</dt><dd>{plural(templateSize(t), 'question')}</dd></div>
                      <div className="flex items-center gap-1"><Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden /><dt className="sr-only">Duration</dt><dd>{fmtMinutes(t.durationMinutes)}</dd></div>
                      <div className="flex items-center gap-1"><Target className="h-3.5 w-3.5 text-slate-400" aria-hidden /><dt className="sr-only">Pass mark</dt><dd>Pass at {t.passPercent}%</dd></div>
                    </dl>
                    <ul className="mt-3 flex flex-1 flex-wrap content-start gap-1.5" aria-label={`${t.name} topics`}>
                      {(t.composition || []).map((c) => (
                        <li key={c.topic} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">{c.topic} × {c.count}</li>
                      ))}
                    </ul>
                    <Button variant={applied ? 'secondary' : 'primary'} className="mt-4 !py-1.5" disabled={disabled} onClick={() => onApply(t, bank.questions)} aria-label={`Use the ${t.name} template`}>
                      {applied ? 'Pick again' : 'Use this template'}
                    </Button>
                  </article>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </section>
  )
}
