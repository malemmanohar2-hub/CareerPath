import { useState } from 'react'
import { Check, Lightbulb, Plus, Target } from 'lucide-react'
import Alert from './Alert'
import Button from './Button'
import ScoreRing from './ScoreRing'
import SelectField from './SelectField'
import useAsync from '../hooks/useAsync'
import { studentJobService } from '../services/jobService'
import { studentService } from '../services/studentService'
import { parseApiError } from '../services/api'
import { jobOptions, normalizeJobFit } from '../utils/jobMatch'

export const JOB_LIST_SIZE = 50

function Keywords({ label, empty, tone, items, icon: Icon }) {
  return (
    <div>
      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</h4>
      {items.length === 0
        ? <p className="mt-2 text-xs text-slate-500">{empty}</p>
        : <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={label}>
          {items.map((k) => <li key={k} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${tone}`}><Icon className="h-3 w-3" aria-hidden /> {k}</li>)}
        </ul>}
    </div>
  )
}

/** The result block: fit score, keywords found (green) and missing (amber), advice. */
export function FitResult({ fit }) {
  return (
    <div className="mt-5 animate-pop-in rounded-xl border border-slate-200 p-4 sm:p-5" aria-live="polite">
      <div className="flex flex-wrap items-center gap-5">
        <ScoreRing value={fit.score} size={112} stroke={10} label="Resume fit score" caption="fit" />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-navy-900">Fit for {fit.jobTitle || 'this job'}{fit.company ? ` at ${fit.company}` : ''}</h3>
          <p className="mt-1 text-sm text-slate-600">
            {fit.score >= 70 ? 'Your resume already speaks this job\'s language.' : fit.score >= 40 ? 'A decent start. A few keywords would make it stronger.' : 'Your resume says little about what this job asks for. Worth tailoring.'}
          </p>
        </div>
      </div>
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Keywords label="Keywords found" empty="None of the job's keywords appear in your resume yet." tone="bg-emerald-100 text-emerald-700" items={fit.keywordsFound} icon={Check} />
        <Keywords label="Keywords missing" empty="Nothing missing. Nice." tone="bg-amber-100 text-amber-800" items={fit.keywordsMissing} icon={Plus} />
      </div>
      {fit.advice.length > 0 && (
        <div className="mt-5">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Advice</h4>
          <ul className="mt-2 space-y-2" aria-label="Advice">
            {fit.advice.map((a) => <li key={a} className="flex items-start gap-2 text-sm text-slate-700"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden /> <span>{a}</span></li>)}
          </ul>
        </div>
      )}
    </div>
  )
}

/**
 * "Check your resume against a job": pick one of the open jobs, press Check, see how well the resume covers what the job asks for.
 * `resume` is the version to check (the active one).
 */
export default function ResumeFitPanel({ resume }) {
  const jobs = useAsync(() => studentJobService.browse({ size: JOB_LIST_SIZE }))
  const [jobId, setJobId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [fit, setFit] = useState(null)
  const options = jobOptions(jobs.data)

  const check = async () => {
    if (!jobId || !resume) return
    setBusy(true)
    setError(null)
    try {
      const answer = await studentService.resumeAnalysis(resume.id, jobId)
      const parsed = normalizeJobFit(answer)
      if (parsed) setFit(parsed)
      else { setFit(null); setError('The server did not return a fit for that job. Please try again.') }
    } catch (e) {
      setFit(null)
      setError(parseApiError(e).message)
    } finally {
      setBusy(false)
    }
  }

  const noJobs = !jobs.loading && options.length === 0

  return (
    <section className="card p-5 sm:p-6" aria-labelledby="fit-h">
      <h2 id="fit-h" className="flex items-center gap-2 text-base font-semibold"><Target className="h-4 w-4 text-sky-500" aria-hidden /> Check your resume against a job</h2>
      <p className="mt-0.5 text-sm text-slate-500">See which of a job's keywords your {resume ? `version ${resume.versionNo}` : 'resume'} already contains. Advisory only; it never affects your applications.</p>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <SelectField label="Job" value={jobId} onChange={(e) => { setJobId(e.target.value); setFit(null); setError(null) }}
          placeholder={jobs.loading ? 'Loading jobs...' : noJobs ? 'No open jobs right now' : 'Choose a job'} options={options} disabled={jobs.loading || noJobs} />
        <Button onClick={check} loading={busy} disabled={!jobId || !resume}>Check</Button>
      </div>
      {jobs.error && <p className="mt-2 text-xs text-red-600">We could not load the job list. {jobs.error}</p>}
      {error && <Alert tone="error" className="mt-4">{error}</Alert>}
      {fit && <FitResult fit={fit} />}
    </section>
  )
}
