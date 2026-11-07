import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CalendarClock, CheckCircle2, ClipboardCheck, Clock, FileText, HelpCircle, Hourglass, Lock, Plus, Target } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatCard from '../../components/StatCard'
import EmptyState from '../../components/EmptyState'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import LoadState from '../../components/LoadState'
import SelectField from '../../components/SelectField'
import Modal, { ConfirmDialog } from '../../components/Modal'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { recruiterExamService } from '../../services/examService'
import { jobService } from '../../services/jobService'
import { parseApiError } from '../../services/api'
import { EXAM_STATUS, appeared, appearedPercent, fmtMinutes, plural } from '../../utils/recruiterExams'
import { lookup } from '../../utils/status'
import { formatDateTime } from '../../utils/dates'

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)

const FILTERS = {
  DRAFT: (e) => e.status === 'DRAFT',
  PUBLISHED: (e) => e.status === 'PUBLISHED',
  CLOSED: (e) => e.status === 'CLOSED',
  PENDING: (e) => e.status === 'PUBLISHED' && num(e.stats?.notStarted) > 0,
}

/** Small dialog to pick the job a new exam is for. A job can have only one exam. */
function CreateExamModal({ open, takenJobIds, onClose }) {
  const navigate = useNavigate()
  const [jobs, setJobs] = useState(null)
  const [error, setError] = useState(null)
  const [jobId, setJobId] = useState('')

  useEffect(() => {
    if (!open) return undefined
    let alive = true
    setJobs(null); setError(null); setJobId('')
    jobService.list({ page: 0, size: 100 })
      .then((r) => { if (alive) setJobs(r?.items || []) })
      .catch((e) => { if (alive) setError(parseApiError(e).message) })
    return () => { alive = false }
  }, [open])

  const available = (jobs || []).filter((j) => j.status !== 'ARCHIVED' && !takenJobIds.has(j.id))
  const go = () => { onClose(); navigate(`/recruiter/exams/new?jobId=${jobId}`) }

  return (
    <Modal open={open} onClose={onClose} title="Create an online exam"
      footer={(<>
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={go} disabled={!jobId}>Continue</Button>
      </>)}>
      {error && <Alert tone="error">{error}</Alert>}
      {!error && jobs === null && <p role="status">Loading your jobs...</p>}
      {jobs && available.length === 0 && (
        <p>Every job of yours already has an exam, or you have no active jobs yet. Open an existing exam from the list, or post a job first.</p>
      )}
      {jobs && available.length > 0 && (
        <>
          <p className="mb-3">Each job has one exam. Everyone you shortlist for it will be asked to take it.</p>
          <SelectField label="Job" placeholder="Choose a job" value={jobId} onChange={(e) => setJobId(e.target.value)}
            options={available.map((j) => ({ value: String(j.id), label: j.title }))} />
        </>
      )}
    </Modal>
  )
}

function ExamCard({ exam, busy, onPublish, onClose, onDelete }) {
  const st = lookup(EXAM_STATUS, exam.status)
  const stats = exam.stats || {}
  const draft = exam.status === 'DRAFT'
  const pct = appearedPercent(stats)
  return (
    <article className="card card-hover flex h-full flex-col p-5" aria-label={exam.title}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold text-navy-900" title={exam.title}>{exam.title}</h2>
          <p className="mt-0.5 truncate text-sm text-slate-500">{exam.jobTitle}{exam.companyName ? ` · ${exam.companyName}` : ''}</p>
        </div>
        <Badge tone={st.tone}>{st.label}</Badge>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 text-sm text-slate-600">
        <div className="col-span-2 flex items-center gap-2"><CalendarClock className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
          <dt className="sr-only">Window</dt><dd>{formatDateTime(exam.opensAt)} to {formatDateTime(exam.closesAt)}</dd></div>
        <div className="flex items-center gap-2"><Clock className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
          <dt className="sr-only">Duration</dt><dd>{fmtMinutes(exam.durationMinutes)}</dd></div>
        <div className="flex items-center gap-2"><Target className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
          <dt className="sr-only">Pass mark</dt><dd>Pass at {exam.passPercent}%</dd></div>
        <div className="col-span-2 flex items-center gap-2"><HelpCircle className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
          <dt className="sr-only">Questions</dt><dd>{plural(num(exam.questionCount), 'question')} · {num(exam.totalMarks)} marks</dd></div>
      </dl>

      <div className="mt-4 flex-1">
        {draft ? (
          <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">
            {num(stats.eligible) > 0
              ? `${plural(num(stats.eligible), 'shortlisted candidate')} will get this exam when you publish.`
              : 'No one is shortlisted yet. Anyone you shortlist later gets the exam automatically.'}
          </p>
        ) : (
          <div>
            <div className="mb-1.5 flex items-center justify-between text-sm">
              <span className="font-medium text-slate-700">Appeared</span>
              <span className="font-semibold text-navy-900">{appeared(stats)} of {num(stats.assigned)}</span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${exam.title} appeared`}>
              <div className="h-full rounded-full bg-sky-500 transition-all" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {num(stats.notStarted) > 0 && `${num(stats.notStarted)} yet to start · `}{num(stats.passed)} passed · {num(stats.failed)} failed{num(stats.absent) > 0 ? ` · ${num(stats.absent)} absent` : ''}
            </p>
          </div>
        )}
      </div>

      <div className="mt-5 flex flex-wrap gap-1.5 border-t border-slate-100 pt-4">
        {draft && <Link to={`/recruiter/exams/${exam.id}/edit`} className="btn btn-secondary !px-3 !py-1.5" aria-label={`Edit ${exam.title}`}>Edit</Link>}
        {!draft && <Link to={`/recruiter/exams/${exam.id}/edit`} className="btn btn-ghost !px-3 !py-1.5" aria-label={`View questions of ${exam.title}`}><Lock className="h-3.5 w-3.5" aria-hidden /> Questions</Link>}
        {!draft && <Link to={`/recruiter/exams/${exam.id}`} className="btn btn-secondary !px-3 !py-1.5" aria-label={`Results of ${exam.title}`}>Results</Link>}
        {draft && <Button className="!px-3 !py-1.5" disabled={busy} onClick={() => onPublish(exam)} aria-label={`Publish ${exam.title}`}>Publish</Button>}
        {exam.status === 'PUBLISHED' && <Button variant="secondary" className="!px-3 !py-1.5" disabled={busy} onClick={() => onClose(exam)} aria-label={`Close ${exam.title}`}>Close early</Button>}
        {draft && <Button variant="ghost" className="!px-3 !py-1.5 !text-red-600" disabled={busy} onClick={() => onDelete(exam)} aria-label={`Delete ${exam.title}`}>Delete</Button>}
      </div>
    </article>
  )
}

export default function RecruiterExams() {
  useDocumentTitle('Online exams')
  const toast = useToast()
  const { data, loading, error, reload } = useAsync(recruiterExamService.list)
  const [filter, setFilter] = useState('')
  const [creating, setCreating] = useState(false)
  const [confirm, setConfirm] = useState(null) // { exam, action: 'publish' | 'close' | 'delete' }
  const [busy, setBusy] = useState(false)

  const exams = useMemo(() => (Array.isArray(data) ? data : []), [data])
  const shown = filter ? exams.filter(FILTERS[filter]) : exams
  const takenJobIds = useMemo(() => new Set(exams.map((e) => e.jobId)), [exams])
  const count = (key) => exams.filter(FILTERS[key]).length
  const waiting = exams.filter(FILTERS.PUBLISHED).reduce((sum, e) => sum + num(e.stats?.notStarted), 0)
  const pick = (key) => setFilter((f) => (f === key ? '' : key))

  const run = async () => {
    const { exam, action } = confirm
    setBusy(true)
    try {
      if (action === 'publish') {
        const done = await recruiterExamService.publish(exam.id)
        const n = num(done?.stats?.assigned)
        toast.success(n > 0 ? `Published. ${plural(n, 'candidate')} will appear and ${n === 1 ? 'was' : 'were'} emailed.` : 'Published. Candidates you shortlist from now on get it automatically.')
      } else if (action === 'close') {
        await recruiterExamService.close(exam.id)
        toast.success('Exam closed. Anyone who had not started is marked absent.')
      } else {
        await recruiterExamService.remove(exam.id)
        toast.success('Draft deleted.')
      }
      setConfirm(null)
      reload()
    } catch (e) {
      toast.error(parseApiError(e).message)
      setConfirm(null)
    } finally {
      setBusy(false)
    }
  }

  const createButton = <Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" aria-hidden /> Create exam</Button>
  const eligible = num(confirm?.exam?.stats?.eligible)

  return (
    <>
      <PageHeader title="Online exams"
        subtitle="Set an online assessment for a job. Everyone you shortlist is asked to take it, and you see who appeared and how they scored."
        actions={createButton} />

      <LoadState loading={loading && !data} error={!data && error} onRetry={reload}>
        {exams.length > 0 && (
          <section aria-label="Exam summary" className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard icon={FileText} label="Drafts" value={count('DRAFT')} tone="amber" onClick={() => pick('DRAFT')} active={filter === 'DRAFT'} />
            <StatCard icon={CheckCircle2} label="Live" value={count('PUBLISHED')} tone="green" onClick={() => pick('PUBLISHED')} active={filter === 'PUBLISHED'} />
            <StatCard icon={Lock} label="Closed" value={count('CLOSED')} tone="navy" onClick={() => pick('CLOSED')} active={filter === 'CLOSED'} />
            <StatCard icon={Hourglass} label="Yet to appear" value={waiting} tone="violet" hint="Candidates who have not started" onClick={() => pick('PENDING')} active={filter === 'PENDING'} />
          </section>
        )}

        {exams.length === 0 ? (
          <EmptyState icon={ClipboardCheck} title="No online exams yet"
            description="Create an exam for one of your jobs. When you shortlist candidates they receive it by email and on their dashboard."
            action={createButton} />
        ) : shown.length === 0 ? (
          <EmptyState icon={ClipboardCheck} title="No exams match this view" description="Click the highlighted card again to see every exam."
            action={<Button variant="secondary" onClick={() => setFilter('')}>Show all exams</Button>} />
        ) : (
          <section aria-label="Exams" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {shown.map((e) => (
              <ExamCard key={e.id} exam={e} busy={busy}
                onPublish={(x) => setConfirm({ exam: x, action: 'publish' })}
                onClose={(x) => setConfirm({ exam: x, action: 'close' })}
                onDelete={(x) => setConfirm({ exam: x, action: 'delete' })} />
            ))}
          </section>
        )}
      </LoadState>

      <CreateExamModal open={creating} takenJobIds={takenJobIds} onClose={() => setCreating(false)} />

      <ConfirmDialog open={!!confirm} loading={busy} danger={confirm?.action !== 'publish'}
        title={confirm?.action === 'publish' ? 'Publish this exam?' : confirm?.action === 'close' ? 'Close this exam now?' : 'Delete this draft?'}
        confirmLabel={confirm?.action === 'publish' ? 'Publish' : confirm?.action === 'close' ? 'Close exam' : 'Delete'}
        message={confirm?.action === 'publish'
          ? (eligible > 0
            ? `"${confirm?.exam?.title}" will be sent to ${plural(eligible, 'shortlisted candidate')}. They get an email and a notification, and their application moves to the Assessment stage. Questions can no longer be changed.`
            : `"${confirm?.exam?.title}" goes live. No one is shortlisted yet; anyone you shortlist later gets it automatically by email. Questions can no longer be changed.`)
          : confirm?.action === 'close'
            ? `Candidates who have not started will be marked absent and anyone still writing is submitted now. This cannot be undone.`
            : `"${confirm?.exam?.title}" and its questions will be permanently deleted.`}
        onConfirm={run} onClose={() => setConfirm(null)} />
    </>
  )
}
