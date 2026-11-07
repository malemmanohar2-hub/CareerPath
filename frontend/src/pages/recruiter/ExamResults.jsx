import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, BarChart3, CheckCircle2, Download, Gavel, RefreshCw, RotateCcw, Timer, UserCheck, UserX, Users, XCircle } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatCard from '../../components/StatCard'
import DataTable from '../../components/DataTable'
import EmptyState from '../../components/EmptyState'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import LoadState from '../../components/LoadState'
import SelectField from '../../components/SelectField'
import TextField from '../../components/TextField'
import TextArea from '../../components/TextArea'
import Modal, { ConfirmDialog } from '../../components/Modal'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { adminExamService, recruiterExamService } from '../../services/examService'
import { parseApiError } from '../../services/api'
import { ADVANCE_OPTIONS, ATTEMPT_STATUS, EXAM_STATUS, fmtDuration, fmtMinutes, fmtPercent, fmtScore, plural, resultsCsv, rowSkillFit, SKILL_FIT, topicBars } from '../../utils/recruiterExams'
import { APPLICATION_STATUS, lookup } from '../../utils/status'
import { formatDateTime, fromDatetimeLocal, toDatetimeLocal } from '../../utils/dates'
import { saveBlob } from '../../utils/files'

const round2 = (v) => Math.round(Number(v) * 100) / 100
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const POLL_MS = 30000
const TAB_SWITCH_WARNING = 3

const FILTERS = {
  APPEARED: (r) => r.status === 'SUBMITTED' || r.status === 'IN_PROGRESS',
  ABSENT: (r) => r.status === 'ABSENT',
  PASSED: (r) => r.passed === true,
  FAILED: (r) => r.passed === false,
}

/** The route /recruiter/exams/:id, and (with `readOnly`) /admin/exams/:id. Reloads when the exam changes. */
export default function ExamResults({ readOnly = false }) {
  const { id } = useParams()
  return <Body key={id} id={id} readOnly={readOnly} />
}

function Body({ id, readOnly }) {
  const toast = useToast()
  useDocumentTitle('Exam results')
  const service = readOnly ? adminExamService : recruiterExamService
  const { data, loading, error, reload } = useAsync(() => service.results(id))
  const [filter, setFilter] = useState('')
  const [extend, setExtend] = useState(null)   // { value, error } | null
  const [deciding, setDeciding] = useState(null) // { advanceTo, rejectOthers, feedback, error } | null
  const [confirm, setConfirm] = useState(null) // { action: 'close' } | { action: 'reset', row }
  const [busy, setBusy] = useState(false)
  // Stable, because Modal re-focuses itself whenever its onClose changes: a new function on every keystroke would pull focus out of the field being typed in.
  const closeExtend = useCallback(() => setExtend(null), [])
  const closeDeciding = useCallback(() => setDeciding(null), [])
  const closeConfirm = useCallback(() => setConfirm(null), [])

  const exam = data?.exam
  const rows = useMemo(() => data?.rows || [], [data])
  const summary = data?.summary || {}
  const live = exam?.status === 'PUBLISHED'

  // Keep a live exam fresh without flashing the page: the old data stays on screen while the new data loads.
  useEffect(() => {
    if (!live) return undefined
    const t = setInterval(reload, POLL_MS)
    return () => clearInterval(t)
  }, [live, reload])

  const shown = filter ? rows.filter(FILTERS[filter]) : rows
  const pick = (key) => setFilter((f) => (f === key ? '' : key))
  const base = readOnly ? '/admin/exams' : '/recruiter/exams'

  const exportCsv = () => {
    saveBlob(new Blob([resultsCsv(shown, exam?.passPercent)], { type: 'text/csv;charset=utf-8' }), `exam-${id}-results.csv`)
  }

  const run = async (fn, success) => {
    setBusy(true)
    try {
      const out = await fn()
      toast.success(typeof success === 'function' ? success(out) : success)
      return true
    } catch (e) {
      toast.error(parseApiError(e).message)
      return false
    } finally {
      setBusy(false)
    }
  }

  const doExtend = async () => {
    const iso = fromDatetimeLocal(extend.value)
    if (!iso) { setExtend({ ...extend, error: 'Choose the new closing time.' }); return }
    if (new Date(iso) <= new Date()) { setExtend({ ...extend, error: 'The new closing time must be in the future.' }); return }
    if (exam?.opensAt && new Date(iso) <= new Date(exam.opensAt)) { setExtend({ ...extend, error: 'It must be after the exam opens.' }); return }
    if (await run(() => recruiterExamService.extend(id, iso), 'Closing time updated.')) { setExtend(null); reload() }
  }

  const doDecide = async () => {
    const d = deciding
    const feedback = d.feedback.trim()
    if (!d.advanceTo && !d.rejectOthers) { setDeciding({ ...d, error: 'Choose at least one thing to do.' }); return }
    if (d.rejectOthers && !feedback) { setDeciding({ ...d, error: 'Write the feedback the candidates will see.' }); return }
    const ok = await run(
      () => recruiterExamService.decide(id, { advanceTo: d.advanceTo || null, rejectOthers: d.rejectOthers, feedback: d.rejectOthers ? feedback : '' }),
      (r) => `Moved ${plural(num(r?.advanced), 'candidate')}${d.rejectOthers ? ` and rejected ${num(r?.rejected)}` : ''}.`,
    )
    if (ok) { setDeciding(null); reload() }
  }

  const doConfirm = async () => {
    const c = confirm
    const ok = c.action === 'close'
      ? await run(() => recruiterExamService.close(id), 'Exam closed. Anyone who had not started is marked absent.')
      : await run(() => recruiterExamService.resetAttempt(id, c.row.attemptId), `${c.row.studentName} can take the exam again.`)
    setConfirm(null)
    if (ok) reload()
  }

  const columns = [
    {
      key: 'candidate', header: 'Candidate', render: (r) => (
        <div className="min-w-[10rem]">
          {readOnly
            ? <p className="font-medium text-navy-900">{r.studentName}</p>
            : <Link to={`/recruiter/applications/${r.applicationId}`} className="font-medium text-navy-900 hover:underline">{r.studentName}</Link>}
          <p className="text-xs text-slate-500">{r.studentEmail}</p>
        </div>
      ),
    },
    { key: 'dept', header: 'Department', render: (r) => (<div><p>{r.department || '-'}</p>{r.cgpa != null && <p className="text-xs text-slate-500">CGPA {r.cgpa}</p>}</div>) },
    {
      key: 'status', header: 'Exam', render: (r) => {
        const s = lookup(ATTEMPT_STATUS, r.status)
        return (
          <div className="flex flex-col items-start gap-1">
            <Badge tone={s.tone}>{s.label}</Badge>
            {r.status === 'SUBMITTED' && r.passed != null && <Badge tone={r.passed ? 'success' : 'danger'}>{r.passed ? 'Passed' : 'Failed'}</Badge>}
            {r.autoSubmitted && <span className="text-xs text-slate-500">Auto-submitted</span>}
          </div>
        )
      },
    },
    {
      key: 'score', header: 'Score', render: (r) => {
        if (r.score == null) return <span className="text-slate-400">-</span>
        const pct = Math.max(0, Math.min(100, num(r.percent)))
        return (
          <div className="min-w-[8rem]">
            <p className="font-semibold text-navy-900">{fmtScore(r.score, r.maxScore)} <span className="font-normal text-slate-500">({fmtPercent(r.percent)})</span></p>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label={`${r.studentName} score`} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
              <div className={`h-full rounded-full ${r.passed ? 'bg-emerald-500' : 'bg-amber-500'}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
        )
      },
    },
    {
      key: 'fit', header: 'Skill fit', render: (r) => {
        const fit = SKILL_FIT[rowSkillFit(r, exam?.passPercent)]
        return fit ? <span title={fit.hint}><Badge tone={fit.tone}>{fit.label}</Badge></span> : <span className="text-slate-400">-</span>
      },
    },
    {
      key: 'topics', header: 'By topic', render: (r) => {
        const bars = topicBars(r)
        if (!bars.length) return <span className="text-slate-400">-</span>
        return (
          <ul className="min-w-[8rem] space-y-1" aria-label={`${r.studentName} topic scores`}>
            {bars.map((t) => (
              <li key={t.topic} title={`${t.topic}: ${fmtScore(t.score, t.max)} (${fmtPercent(t.percent)})`}>
                <div className="flex justify-between text-[11px] text-slate-500"><span>{t.topic}</span><span>{round2(t.score)}/{round2(t.max)}</span></div>
                <div className="h-1 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label={`${r.studentName} ${t.topic}`} aria-valuenow={Math.round(t.percent)} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full rounded-full bg-sky-500" style={{ width: `${t.percent}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )
      },
    },
    { key: 'time', header: 'Time taken', render: (r) => fmtDuration(r.timeTakenSeconds) },
    {
      key: 'tabs', header: 'Tab switches', render: (r) => (num(r.tabSwitches) >= TAB_SWITCH_WARNING
        ? <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800" title="Left the exam tab several times"><AlertTriangle className="h-3 w-3" aria-hidden /> {r.tabSwitches}</span>
        : <span>{num(r.tabSwitches)}</span>),
    },
    { key: 'application', header: 'Application', render: (r) => { const s = lookup(APPLICATION_STATUS, r.applicationStatus); return <Badge tone={s.tone}>{s.label}</Badge> } },
  ]
  if (!readOnly && live) {
    columns.push({
      key: 'actions', header: 'Actions', render: (r) => (r.status === 'NOT_STARTED' ? null : (
        <Button variant="ghost" className="!px-3 !py-1.5" disabled={busy} onClick={() => setConfirm({ action: 'reset', row: r })} aria-label={`Reset attempt of ${r.studentName}`}>
          <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Reset
        </Button>
      )),
    })
  }

  const st = exam ? lookup(EXAM_STATUS, exam.status) : null
  const failedOrAbsent = num(summary.failed) + num(summary.absent)

  return (
    <>
      <Link to={base} className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-navy-800">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Back to exams
      </Link>
      <LoadState loading={loading && !data} error={!data && error} onRetry={reload}>
        {exam && (
          <>
            <PageHeader title={exam.title}
              subtitle={`${exam.jobTitle}${exam.companyName ? ` · ${exam.companyName}` : ''} · ${formatDateTime(exam.opensAt)} to ${formatDateTime(exam.closesAt)} · ${fmtMinutes(exam.durationMinutes)} · pass at ${exam.passPercent}%`}
              actions={(
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Badge tone={st.tone}>{st.label}</Badge>
                  <Button variant="secondary" className="!py-1.5" onClick={reload} disabled={loading} aria-label="Refresh results"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden /> Refresh</Button>
                  <Button variant="secondary" className="!py-1.5" onClick={exportCsv} disabled={rows.length === 0}><Download className="h-4 w-4" aria-hidden /> Export CSV</Button>
                  {!readOnly && live && <Button variant="secondary" className="!py-1.5" disabled={busy} onClick={() => setExtend({ value: toDatetimeLocal(exam.closesAt), error: null })}><Timer className="h-4 w-4" aria-hidden /> Extend window</Button>}
                  {!readOnly && live && <Button variant="danger" className="!py-1.5" disabled={busy} onClick={() => setConfirm({ action: 'close' })}>Close exam</Button>}
                  {!readOnly && exam.status === 'CLOSED' && <Button className="!py-1.5" disabled={busy} onClick={() => setDeciding({ advanceTo: '', rejectOthers: false, feedback: '', error: null })}><Gavel className="h-4 w-4" aria-hidden /> Decide next step</Button>}
                </div>
              )} />

            {live && <Alert tone="info" className="mb-5">This exam is live. Results refresh on their own every 30 seconds.</Alert>}

            <section aria-label="Result summary" className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              <StatCard icon={Users} label="Assigned" value={num(summary.assigned)} tone="blue" hint={num(exam.stats?.notStarted) > 0 ? `${exam.stats.notStarted} yet to start` : undefined} onClick={() => setFilter('')} />
              <StatCard icon={UserCheck} label="Appeared" value={num(summary.appeared)} tone="violet" onClick={() => pick('APPEARED')} active={filter === 'APPEARED'} />
              <StatCard icon={UserX} label="Absent" value={num(summary.absent)} tone="rose" onClick={() => pick('ABSENT')} active={filter === 'ABSENT'} />
              <StatCard icon={CheckCircle2} label="Passed" value={num(summary.passed)} tone="green" onClick={() => pick('PASSED')} active={filter === 'PASSED'} />
              <StatCard icon={XCircle} label="Failed" value={num(summary.failed)} tone="amber" onClick={() => pick('FAILED')} active={filter === 'FAILED'} />
              <StatCard icon={BarChart3} label="Average score" value={fmtPercent(summary.averagePercent)} tone="navy" hint={summary.highestPercent != null ? `Highest ${fmtPercent(summary.highestPercent)}` : undefined} />
            </section>

            <DataTable columns={columns} rows={shown} rowKey="attemptId"
              empty={<EmptyState icon={Users} title={rows.length === 0 ? 'No candidates assigned yet' : 'No candidates in this view'}
                description={rows.length === 0 ? 'Shortlist candidates for this job and they are assigned the exam automatically.' : 'Click the highlighted card again to see everyone.'}
                action={rows.length > 0 && <Button variant="secondary" onClick={() => setFilter('')}>Show everyone</Button>} />} />
          </>
        )}
      </LoadState>

      <Modal open={!!extend} onClose={closeExtend} title="Extend the window"
        footer={(<><Button variant="secondary" onClick={closeExtend} disabled={busy}>Cancel</Button><Button onClick={doExtend} loading={busy}>Update closing time</Button></>)}>
        {extend && (
          <>
            <p className="mb-3">Candidates who have not started can begin until the new time. Anyone already writing keeps their own deadline.</p>
            <TextField label="Closes" type="datetime-local" value={extend.value} error={extend.error} onChange={(e) => setExtend({ value: e.target.value, error: null })} />
          </>
        )}
      </Modal>

      <Modal open={!!deciding} onClose={closeDeciding} title="Decide the next step"
        footer={(<><Button variant="secondary" onClick={closeDeciding} disabled={busy}>Cancel</Button><Button onClick={doDecide} loading={busy}>Apply</Button></>)}>
        {deciding && (
          <div className="space-y-4">
            <p>{plural(num(summary.passed), 'candidate')} passed and {plural(failedOrAbsent, 'candidate')} failed or did not appear. Only candidates still at the Assessment stage are moved, and each gets the usual status email.</p>
            <SelectField label="Move everyone who passed to" value={deciding.advanceTo} options={ADVANCE_OPTIONS} onChange={(e) => setDeciding({ ...deciding, advanceTo: e.target.value, error: null })} />
            <label className="flex items-start gap-2.5 text-sm text-slate-700">
              <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-slate-300" checked={deciding.rejectOthers} onChange={(e) => setDeciding({ ...deciding, rejectOthers: e.target.checked, error: null })} />
              <span>Reject everyone who failed or was absent</span>
            </label>
            {deciding.rejectOthers && (
              <TextArea label="Feedback they will see" rows={3} maxLength={500} value={deciding.feedback} onChange={(e) => setDeciding({ ...deciding, feedback: e.target.value, error: null })} />
            )}
            {deciding.error && <p role="alert" className="field-error">{deciding.error}</p>}
          </div>
        )}
      </Modal>

      <ConfirmDialog open={!!confirm} loading={busy} danger={confirm?.action === 'close'}
        title={confirm?.action === 'close' ? 'Close this exam now?' : 'Reset this attempt?'}
        confirmLabel={confirm?.action === 'close' ? 'Close exam' : 'Reset attempt'}
        message={confirm?.action === 'close'
          ? 'Candidates who have not started are marked absent and anyone still writing is submitted now. This cannot be undone.'
          : `${confirm?.row?.studentName}'s answers are erased and they can take the exam again from the start, within the window. They are emailed.`}
        onConfirm={doConfirm} onClose={closeConfirm} />
    </>
  )
}
