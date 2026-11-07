import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarClock, CheckCircle2, ClipboardCheck, Clock, Hourglass, PlayCircle, XCircle } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatCard from '../../components/StatCard'
import LoadState from '../../components/LoadState'
import EmptyState from '../../components/EmptyState'
import Badge from '../../components/Badge'
import Avatar from '../../components/Avatar'
import CalendarDownloadButton from '../../components/CalendarDownloadButton'
import useAsync from '../../hooks/useAsync'
import useNow from '../../hooks/useNow'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { studentExamService } from '../../services/examService'
import { EXAM_STATE, formatClock, formatDuration, formatMarks, formatSpan, liveState } from '../../utils/studentExams'
import { formatDateTime } from '../../utils/dates'
import { lookup } from '../../utils/status'

const DAY = 86400000

/** One line under the facts that tells the student what the clock is doing. Always rendered so every card is the same height. */
function ClockLine({ exam, state, now }) {
  const opens = new Date(exam.opensAt).getTime()
  const closes = new Date(exam.closesAt).getTime()
  if (state === 'UPCOMING') {
    return <p className="flex items-center gap-1.5 text-sm text-sky-700"><CalendarClock className="h-4 w-4 shrink-0" aria-hidden /> Opens in {formatSpan(opens - now)}</p>
  }
  if (state === 'OPEN') {
    const urgent = closes - now < DAY
    return (
      <p className={`flex items-center gap-1.5 text-sm ${urgent ? 'font-semibold text-amber-800' : 'text-slate-600'}`}>
        <Clock className="h-4 w-4 shrink-0" aria-hidden /> Window closes in {formatSpan(closes - now)}
      </p>
    )
  }
  if (state === 'IN_PROGRESS') {
    const left = new Date(exam.deadlineAt).getTime() - now
    return (
      <p className="flex items-center gap-1.5 text-sm font-semibold text-amber-800">
        <Hourglass className="h-4 w-4 shrink-0" aria-hidden /> {left > 0 ? <>Time left <span className="tabular-nums">{formatClock(left)}</span></> : 'Time is up. Your answers are being submitted.'}
      </p>
    )
  }
  if (state === 'MISSED') {
    return <p className="text-sm text-red-700">The window closed before you started, so this exam was marked missed.</p>
  }
  return <p className="text-sm text-slate-600">Submitted {formatDateTime(exam.submittedAt)}</p>
}

function Fact({ label, value }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="text-sm font-semibold text-navy-900">{value}</dd>
    </div>
  )
}

function ExamCard({ exam, now }) {
  const state = liveState(exam, now)
  const s = lookup(EXAM_STATE, state)
  const detail = `/student/exams/${exam.examId}`
  const submitted = state === 'SUBMITTED'

  return (
    <article className="card card-hover flex h-full flex-col p-5" aria-label={`${exam.title} for ${exam.jobTitle} at ${exam.companyName}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3.5">
          <Avatar name={exam.companyName} size="lg" />
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold">{exam.title}</h2>
            <p className="truncate text-sm text-slate-600">{exam.jobTitle} &middot; {exam.companyName}</p>
          </div>
        </div>
        <Badge tone={s.tone}>{s.label}</Badge>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        <Fact label="Duration" value={formatDuration(exam.durationMinutes)} />
        <Fact label="Questions" value={exam.questionCount} />
        <Fact label="Total marks" value={formatMarks(exam.totalMarks)} />
        <Fact label="Pass mark" value={`${formatMarks(exam.passPercent)}%`} />
      </dl>

      <div className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
        <p><span className="text-slate-500">Opens</span> {formatDateTime(exam.opensAt)}</p>
        <p><span className="text-slate-500">Closes</span> {formatDateTime(exam.closesAt)}</p>
      </div>

      <div className="mt-4 min-h-[3.25rem] flex-1">
        <ClockLine exam={exam} state={state} now={now} />
        {submitted && (
          <p className="mt-1.5 flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold text-navy-900">Score {formatMarks(exam.score)} / {formatMarks(exam.maxScore)} ({formatMarks(exam.percent)}%)</span>
            <Badge tone={exam.passed ? 'success' : 'warning'}>{exam.passed ? 'Qualified' : 'Not qualified'}</Badge>
          </p>
        )}
      </div>

      <div className="mt-4 flex gap-2">
        {state === 'OPEN' && (
          <Link to={detail} className="btn btn-primary flex-1" aria-label={`Start exam: ${exam.title}`}><PlayCircle className="h-4 w-4" aria-hidden /> Start exam</Link>
        )}
        {state === 'IN_PROGRESS' && (
          <Link to={`${detail}/take`} className="btn btn-primary flex-1" aria-label={`Resume exam: ${exam.title}`}><PlayCircle className="h-4 w-4" aria-hidden /> Resume</Link>
        )}
        {state === 'SUBMITTED' && (
          <Link to={detail} className="btn btn-secondary flex-1" aria-label={`View result: ${exam.title}`}>View result</Link>
        )}
        {state === 'UPCOMING' && (
          <>
            <button type="button" className="btn btn-primary flex-1" disabled aria-label={`${exam.title} opens ${formatDateTime(exam.opensAt)}`}>Opens {formatDateTime(exam.opensAt)}</button>
            <Link to={detail} className="btn btn-secondary" aria-label={`Read instructions: ${exam.title}`}>Instructions</Link>
          </>
        )}
        {state === 'MISSED' && (
          <Link to={detail} className="btn btn-secondary flex-1" aria-label={`View details: ${exam.title}`}>View details</Link>
        )}
      </div>
    </article>
  )
}

const FILTERS = {
  toTake: (state) => state === 'OPEN',
  upcoming: (state) => state === 'UPCOMING',
  inProgress: (state) => state === 'IN_PROGRESS',
  completed: (state) => state === 'SUBMITTED',
  missed: (state) => state === 'MISSED',
}

/** Online exams the student has been assigned. The cards at the top narrow the list. */
export default function StudentExams() {
  useDocumentTitle('Online exams')
  const { data, loading, error, reload } = useAsync(studentExamService.list)
  const now = useNow(1000)
  const [view, setView] = useState('all')
  const pick = (v) => setView((cur) => (cur === v ? 'all' : v))

  const exams = Array.isArray(data) ? data : []
  const withState = exams.map((e) => ({ exam: e, state: liveState(e, now) }))
  const count = (key) => withState.filter((x) => FILTERS[key](x.state)).length
  const shown = view === 'all' ? withState : withState.filter((x) => FILTERS[view](x.state))

  return (
    <>
      <PageHeader title="Online exams" subtitle="Written rounds for the jobs you have been shortlisted for. Every assigned exam must be taken before its window closes." actions={<CalendarDownloadButton />} />
      {exams.length > 0 && (
        <section aria-label="Exam summary" className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <StatCard icon={PlayCircle} label="To take now" value={count('toTake')} tone="green" onClick={() => pick('toTake')} active={view === 'toTake'} hint={count('toTake') > 0 ? 'Open and waiting for you' : undefined} />
          <StatCard icon={CalendarClock} label="Upcoming" value={count('upcoming')} tone="blue" onClick={() => pick('upcoming')} active={view === 'upcoming'} />
          <StatCard icon={Hourglass} label="In progress" value={count('inProgress')} tone="amber" onClick={() => pick('inProgress')} active={view === 'inProgress'} />
          <StatCard icon={CheckCircle2} label="Completed" value={count('completed')} tone="violet" onClick={() => pick('completed')} active={view === 'completed'} />
          <StatCard icon={XCircle} label="Missed" value={count('missed')} tone="rose" onClick={() => pick('missed')} active={view === 'missed'} />
        </section>
      )}
      <LoadState loading={loading} error={error} onRetry={reload}>
        {exams.length === 0 ? (
          <EmptyState icon={ClipboardCheck} title="No exams assigned yet"
            description="When a recruiter shortlists you for a job that has an online round, the exam appears here and you get an email."
            action={<Link to="/student/applications" className="btn btn-primary">View my applications</Link>} />
        ) : (
          <>
            {shown.length === 0 && <p className="card p-6 text-center text-sm text-slate-500">No exams in this group. Click the card again to see everything.</p>}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {shown.map(({ exam }) => <ExamCard key={exam.examId} exam={exam} now={now} />)}
            </div>
          </>
        )}
      </LoadState>
    </>
  )
}
