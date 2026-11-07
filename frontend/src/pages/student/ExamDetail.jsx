import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, CalendarClock, CheckCircle2, Hourglass, PlayCircle, ShieldAlert, TriangleAlert } from 'lucide-react'
import LoadState from '../../components/LoadState'
import Badge from '../../components/Badge'
import Avatar from '../../components/Avatar'
import Alert from '../../components/Alert'
import ProgressRing from '../../components/ProgressRing'
import useAsync from '../../hooks/useAsync'
import useNow from '../../hooks/useNow'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { studentExamService } from '../../services/examService'
import { EXAM_STATE, formatDuration, formatMarks, formatSpan, liveState, negativeMarkingText, paceText, timeTaken } from '../../utils/studentExams'
import { formatDateTime } from '../../utils/dates'
import { lookup } from '../../utils/status'

function Fact({ label, value }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3.5">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-base font-bold text-navy-900">{value}</dd>
    </div>
  )
}

/** Fullscreen is only a nicety (it removes distractions), so it is asked for politely and ignored if refused. */
function askForFullscreen() {
  try {
    const p = document.documentElement.requestFullscreen?.()
    if (p && typeof p.catch === 'function') p.catch(() => {})
  } catch { /* not allowed here; the exam works without it */ }
}

function Result({ exam }) {
  const passed = !!exam.passed
  const taken = timeTaken(exam.startedAt, exam.submittedAt)
  return (
    <section className="card p-6" aria-labelledby="result-h">
      <h2 id="result-h" className="text-base font-semibold">Your result</h2>
      <div className="mt-5 flex flex-wrap items-center gap-8">
        <ProgressRing value={exam.percent ?? 0} label="Score" />
        <div className="min-w-[14rem] flex-1 space-y-3">
          <p className="text-2xl font-extrabold text-navy-900">{formatMarks(exam.score)} <span className="text-base font-semibold text-slate-500">out of {formatMarks(exam.maxScore)} marks</span></p>
          <p className="text-sm text-slate-600">You scored {formatMarks(exam.percent)}%. The pass mark was {formatMarks(exam.passPercent)}%.</p>
          <Badge tone={passed ? 'success' : 'warning'}>{passed ? 'Qualified' : 'Not qualified'}</Badge>
          <p className="text-xs text-slate-500">Submitted {formatDateTime(exam.submittedAt)}{taken ? ` · time taken ${taken}` : ''}</p>
        </div>
      </div>
      {passed ? (
        <Alert tone="success" title="You cleared this round" className="mt-5">
          The recruiter will decide the next step and you will be told by email. You can follow your application on the applications page.
        </Alert>
      ) : (
        <Alert tone="info" title="Thank you for taking the exam" className="mt-5">
          Your score was below the pass mark for this round. The recruiter makes the final decision and will contact you about your application.
        </Alert>
      )}
    </section>
  )
}

function Instructions({ exam }) {
  const pace = paceText(exam.questionCount, exam.durationMinutes)
  const rules = [
    `The exam has ${exam.questionCount} question${exam.questionCount === 1 ? '' : 's'} worth ${formatMarks(exam.totalMarks)} marks. You have ${formatDuration(exam.durationMinutes)}. The pass mark is ${formatMarks(exam.passPercent)}%.`,
    ...(pace ? [pace] : []),
    'The timer runs on our server. It starts when you press Start and keeps running if you close the page or lose your connection. You can come back with Resume until it runs out.',
    'You get one attempt. When the time is up, or the window closes, the answers you have saved are submitted automatically.',
    negativeMarkingText(exam.negativeMarking),
    'Your answers are saved as you select them. Check that the page says "Saved" before you leave a question.',
    'Switching to another tab or window is recorded, and the recruiter can see how many times it happened. Stay on this page until you submit.',
  ]
  return (
    <section className="card p-6" aria-labelledby="rules-h">
      <h2 id="rules-h" className="flex items-center gap-2 text-base font-semibold"><ShieldAlert className="h-4 w-4 text-amber-500" aria-hidden /> Read before you start</h2>
      <ol className="mt-4 list-decimal space-y-2.5 pl-5 text-sm text-slate-700">
        {rules.map((r) => <li key={r}>{r}</li>)}
      </ol>
      {exam.instructions && (
        <div className="mt-5 rounded-xl border border-sky-200 bg-sky-50 p-4">
          <h3 className="text-sm font-semibold text-sky-900">Instructions from the recruiter</h3>
          <p className="mt-1.5 whitespace-pre-line text-sm text-sky-900">{exam.instructions}</p>
        </div>
      )}
    </section>
  )
}

function Body({ id }) {
  const navigate = useNavigate()
  const notice = useLocation().state?.notice // e.g. the server's reason when an exam ended under the student
  const { data: exam, loading, error, reload } = useAsync(() => studentExamService.get(id))
  const now = useNow(1000)
  const [agreed, setAgreed] = useState(false)
  useDocumentTitle(exam ? exam.title : 'Online exam')

  const begin = () => {
    askForFullscreen()
    navigate(`/student/exams/${id}/take`)
  }

  const state = exam ? liveState(exam, now) : null
  const s = lookup(EXAM_STATE, state)

  return (
    <>
      <Link to="/student/exams" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-sky-600 hover:underline">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Back to online exams
      </Link>
      <LoadState loading={loading} error={error} onRetry={reload}>
        {exam && (
          <div className="space-y-6">
            {notice && <Alert tone="info" title="Your exam has ended">{notice}</Alert>}
            <div className="card flex flex-wrap items-center justify-between gap-4 p-6">
              <div className="flex min-w-0 items-center gap-4">
                <Avatar name={exam.companyName} size="lg" />
                <div className="min-w-0">
                  <h1 className="text-2xl font-extrabold tracking-tight">{exam.title}</h1>
                  <p className="text-sm text-slate-600">{exam.jobTitle} &middot; {exam.companyName}</p>
                </div>
              </div>
              <Badge tone={s.tone}>{s.label}</Badge>
            </div>

            {state === 'SUBMITTED' && <Result exam={exam} />}

            {state === 'MISSED' && (
              <Alert tone="warning" title="You did not take this exam">
                The exam window closed on {formatDateTime(exam.closesAt)} before you started, so it was marked as missed. If something stopped you
                from taking it, contact the recruiter at {exam.companyName} as soon as possible; only they can reopen it for you.
              </Alert>
            )}

            <dl className="grid grid-cols-2 gap-3 md:grid-cols-4" aria-label="Exam details">
              <Fact label="Duration" value={formatDuration(exam.durationMinutes)} />
              <Fact label="Questions" value={exam.questionCount} />
              <Fact label="Total marks" value={formatMarks(exam.totalMarks)} />
              <Fact label="Pass mark" value={`${formatMarks(exam.passPercent)}%`} />
            </dl>

            <div className="card flex flex-wrap items-center gap-x-8 gap-y-2 p-5 text-sm text-slate-600">
              <p className="flex items-center gap-2"><CalendarClock className="h-4 w-4 text-slate-400" aria-hidden /> Opens <strong className="text-navy-900">{formatDateTime(exam.opensAt)}</strong></p>
              <p className="flex items-center gap-2"><CalendarClock className="h-4 w-4 text-slate-400" aria-hidden /> Closes <strong className="text-navy-900">{formatDateTime(exam.closesAt)}</strong></p>
            </div>

            {(state === 'UPCOMING' || state === 'OPEN' || state === 'IN_PROGRESS') && <Instructions exam={exam} />}

            {state === 'IN_PROGRESS' && (
              <section className="card p-6" aria-label="Resume">
                <Alert tone="warning" title="You have already started this exam">
                  The clock has been running since you started{exam.deadlineAt ? ` and stops at ${formatDateTime(exam.deadlineAt)}` : ''}. Your saved answers are waiting for you.
                </Alert>
                <button type="button" className="btn btn-primary mt-5" onClick={begin}><Hourglass className="h-4 w-4" aria-hidden /> Resume exam</button>
              </section>
            )}

            {state === 'OPEN' && (
              <section className="card p-6" aria-label="Start the exam">
                <label className="flex cursor-pointer items-start gap-3 text-sm text-slate-700">
                  <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-slate-300 text-sky-600" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
                  <span>I have read the instructions and I am ready to start. I understand that the timer cannot be paused.</span>
                </label>
                <button type="button" className="btn btn-primary mt-5" disabled={!agreed} onClick={begin}><PlayCircle className="h-4 w-4" aria-hidden /> Start exam</button>
                {!agreed && <p className="mt-2 text-xs text-slate-500">Tick the box above to enable the Start button.</p>}
              </section>
            )}

            {state === 'UPCOMING' && (
              <section className="card p-6" aria-label="Not open yet">
                <Alert tone="info" title={`Opens in ${formatSpan(new Date(exam.opensAt).getTime() - now)}`}>
                  You can start from {formatDateTime(exam.opensAt)}. Read the instructions now so you are ready.
                </Alert>
                <button type="button" className="btn btn-primary mt-5" disabled><PlayCircle className="h-4 w-4" aria-hidden /> Start exam</button>
              </section>
            )}

            {state === 'SUBMITTED' && (
              <p className="flex items-center gap-2 text-sm text-slate-500"><CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden /> This exam is complete. Answers cannot be changed after submission.</p>
            )}
            {state === 'MISSED' && (
              <p className="flex items-center gap-2 text-sm text-slate-500"><TriangleAlert className="h-4 w-4 text-amber-500" aria-hidden /> Missed exams cannot be retaken by students.</p>
            )}
          </div>
        )}
      </LoadState>
    </>
  )
}

/** Keyed on the id, so opening another exam from here always starts from a clean page. */
export default function StudentExamDetail() {
  const { id } = useParams()
  return <Body key={id} id={id} />
}
