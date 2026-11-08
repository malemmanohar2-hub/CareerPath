import { useRef, useState } from 'react'
import { Code2, MessagesSquare, Play, Shuffle, Users } from 'lucide-react'
import Alert from '../Alert'
import Button from '../Button'
import HistoryList from './HistoryList'
import { COUNTS, KINDS, MAX_IN_PROGRESS, openSessionCount } from '../../utils/mockInterview'
import { parseApiError } from '../../services/api'

const ICONS = { users: Users, messages: MessagesSquare, code: Code2, shuffle: Shuffle }

/** Pick the round, an optional target job and the length, then start. Below it: the recent interviews and the score trend. */
export default function SetupScreen({ defaults, history, jobs, jobsLoading, onStart, onOpen, onDelete, openingId }) {
  const [kind, setKind] = useState(defaults?.kind || '')
  const [jobId, setJobId] = useState(defaults?.jobId ? String(defaults.jobId) : '')
  const [count, setCount] = useState(defaults?.count || 5)
  const [kindError, setKindError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const firstKind = useRef(null)
  const open = openSessionCount(history)

  const start = async () => {
    if (busy) return
    if (!kind) {
      setKindError(true)
      firstKind.current?.focus()
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onStart({ kind, jobId: jobId || null, count })
    } catch (e) {
      setError(parseApiError(e).message)
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <section className="card p-5 sm:p-6" aria-labelledby="kind-h">
        <fieldset aria-describedby={kindError ? 'kind-error' : undefined}>
          <legend id="kind-h" className="text-base font-semibold text-navy-900">1. Choose your round</legend>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {KINDS.map((k, i) => {
              const Icon = ICONS[k.icon]
              const on = kind === k.value
              return (
                <label key={k.value}
                  className={`card-hover relative flex cursor-pointer gap-3 rounded-2xl border p-4 focus-within:ring-2 focus-within:ring-sky-500 focus-within:ring-offset-2 ${on ? 'border-sky-500 bg-sky-50 ring-2 ring-sky-200' : 'border-slate-200 bg-white'}`}>
                  <input ref={i === 0 ? firstKind : undefined} type="radio" name="interview-kind" value={k.value} checked={on} className="sr-only"
                    onChange={() => { setKind(k.value); setKindError(false) }} />
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${on ? 'bg-sky-500 text-white' : 'bg-slate-100 text-slate-600'}`}><Icon className="h-5 w-5" aria-hidden /></span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-navy-900">{k.label}</span>
                    <span className="mt-0.5 block text-xs text-slate-500">{k.description}</span>
                  </span>
                </label>
              )
            })}
          </div>
          {kindError && <p id="kind-error" role="alert" className="field-error">Choose the kind of interview you want to practise.</p>}
        </fieldset>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="card p-5 sm:p-6" aria-labelledby="job-h">
          <h2 id="job-h" className="text-base font-semibold">2. Target job <span className="text-sm font-normal text-slate-500">(optional)</span></h2>
          <label htmlFor="mi-job" className="field-label mt-4">Prepare for a specific job</label>
          <select id="mi-job" className="field-input" value={jobId} onChange={(e) => setJobId(e.target.value)} disabled={jobsLoading}>
            <option value="">No specific job</option>
            {jobs.map((j) => <option key={j.id} value={j.id}>{j.title}{j.companyName ? ` · ${j.companyName}` : ''}</option>)}
          </select>
          <p className="mt-2 text-xs text-slate-500">With a job picked, most technical questions come from the skills it asks for.</p>
        </section>

        <section className="card p-5 sm:p-6" aria-labelledby="count-h">
          <fieldset>
            <legend id="count-h" className="text-base font-semibold text-navy-900">3. How many questions?</legend>
            <div className="mt-4 flex flex-wrap gap-2">
              {COUNTS.map((n) => (
                <label key={n}
                  className={`flex min-w-[3.25rem] cursor-pointer items-center justify-center rounded-xl border px-4 py-2 text-sm font-semibold transition-colors focus-within:ring-2 focus-within:ring-sky-500 focus-within:ring-offset-2 ${count === n ? 'border-sky-500 bg-sky-50 text-sky-700 ring-2 ring-sky-200' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'}`}>
                  <input type="radio" name="interview-count" value={n} checked={count === n} onChange={() => setCount(n)} className="sr-only" />
                  <span aria-hidden>{n}</span><span className="sr-only">{n} questions</span>
                </label>
              ))}
            </div>
            <p className="mt-3 text-xs text-slate-500">About {count * 2} to {count * 3} minutes. You get feedback after every answer.</p>
          </fieldset>
        </section>
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {open >= MAX_IN_PROGRESS && (
        <Alert tone="info">You have {open} interviews in progress. Finish or delete one below to start another.</Alert>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={start} loading={busy} className="!px-6 !py-3"><Play className="h-4 w-4" aria-hidden /> Start interview</Button>
        <p className="text-sm text-slate-500">Your answers are saved privately to your account so you can review them. Only you can see them.</p>
      </div>

      <HistoryList history={history} onOpen={onOpen} onDelete={onDelete} openingId={openingId} />
    </div>
  )
}
