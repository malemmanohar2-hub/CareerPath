import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, CheckCircle2, ChevronDown, Eraser, Flag, LayoutGrid, Loader2, ShieldAlert, TriangleAlert, X } from 'lucide-react'
import Alert from '../../components/Alert'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import Modal from '../../components/Modal'
import { FullPageSpinner } from '../../components/Spinner'
import useNow from '../../hooks/useNow'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import PromptText from '../../components/PromptText'
import { studentExamService } from '../../services/examService'
import { parseApiError } from '../../services/api'
import { formatClock, formatMarks, penaltyHint } from '../../utils/studentExams'

const MINUTE = 60000
const RETRY_MS = 3000
const SWITCH_DEBOUNCE_MS = 1500

const ANNOUNCE = { 10: '10 minutes remaining.', 5: '5 minutes remaining.', 1: '1 minute remaining.', 0: 'Time is up. Submitting your answers.' }

/** Which spoken warning applies to the time left, or null when none does. */
function bucketOf(remaining) {
  if (remaining <= 0) return 0
  if (remaining <= MINUTE) return 1
  if (remaining <= 5 * MINUTE) return 5
  if (remaining <= 10 * MINUTE) return 10
  return null
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function leaveFullscreen() {
  try {
    if (document.fullscreenElement) {
      const p = document.exitFullscreen?.()
      if (p && typeof p.catch === 'function') p.catch(() => {})
    }
  } catch { /* nothing to leave */ }
}

/** A 409 from the answer endpoint means the exam is over for this student. `examTimeUp` is the ordinary case. */
const isTimeUp = (e) => e?.response?.status === 409 && !!e.response.data?.fieldErrors?.some?.((f) => f.field === 'examTimeUp')

function PageMessage({ children }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <div className="card w-full max-w-md p-6">{children}</div>
    </div>
  )
}

function Runner({ examId }) {
  const navigate = useNavigate()
  const toast = useToast()

  const [load, setLoad] = useState({ status: 'loading', message: '' })
  const [paper, setPaper] = useState(null)
  const [offset, setOffset] = useState(0) // server clock minus this device's clock, fixed when the paper arrives
  const [deadlineMs, setDeadlineMs] = useState(0)
  const [answers, setAnswers] = useState({}) // { [questionId]: [optionId] }
  const [marked, setMarked] = useState(() => new Set())
  const [index, setIndex] = useState(0)
  const [saveState, setSaveState] = useState('saved') // saved | saving | error
  const [violations, setViolations] = useState(0)
  const [dismissedAt, setDismissedAt] = useState(0)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [finishing, setFinishing] = useState(null) // null | manual | timeup | closed
  const [finishNote, setFinishNote] = useState('')
  const [announce, setAnnounce] = useState('')

  // What the student wants saved per question, what the server has confirmed, and the saves under way. Refs, not state:
  // they change far more often than the screen needs to, and the save loop must always see the newest values.
  const latest = useRef({}) // key -> { id, ids }
  const saved = useRef({}) // key -> JSON of the ids the server has
  const inflight = useRef(new Map()) // key -> promise
  const failed = useRef(new Set())
  const retryTimer = useRef(null)
  const finishingRef = useRef(false)
  const done = useRef(false)
  const alive = useRef(true)
  const lastSwitch = useRef(0)
  const lastBucket = useRef(undefined)

  useNow(1000) // re-renders every second; the actual time is read from Date.now() + offset at render
  useDocumentTitle(paper ? paper.title : 'Online exam')

  // ---------------------------------------------------------------- load (start is safe to repeat: it resumes)

  useEffect(() => {
    alive.current = true
    let cancelled = false
    studentExamService.start(examId).then((p) => {
      if (cancelled) return
      const serverNow = Date.parse(p.serverNow)
      const initial = {}
      for (const [qid, ids] of Object.entries(p.answers || {})) {
        initial[qid] = Array.isArray(ids) ? ids : []
        latest.current[qid] = { id: Number(qid), ids: initial[qid] }
        saved.current[qid] = JSON.stringify(initial[qid])
      }
      setOffset(Number.isNaN(serverNow) ? 0 : serverNow - Date.now())
      setDeadlineMs(Date.parse(p.deadlineAt))
      setAnswers(initial)
      setPaper(p)
      setLoad({ status: 'ready', message: '' })
    }).catch(async (e) => {
      if (cancelled) return
      const err = parseApiError(e)
      if (err.status === 409) {
        // Already handed in? Then the result is what they want to see.
        try {
          const detail = await studentExamService.get(examId)
          if (!cancelled && detail?.state === 'SUBMITTED') {
            navigate(`/student/exams/${examId}`, { replace: true })
            return
          }
        } catch { /* fall through to the server's own words */ }
      }
      if (!cancelled) setLoad({ status: 'error', message: err.message })
    })
    return () => {
      cancelled = true
      alive.current = false
      clearTimeout(retryTimer.current)
    }
  }, [examId, navigate])

  // ---------------------------------------------------------------- saving answers

  const refresh = () => setSaveState(inflight.current.size ? 'saving' : failed.current.size ? 'error' : 'saved')

  const scheduleRetry = () => {
    if (retryTimer.current) return
    retryTimer.current = setTimeout(() => {
      retryTimer.current = null
      for (const key of [...failed.current]) flush(key)
    }, RETRY_MS)
  }

  /** Sends the newest wanted answer for one question, and again if it changed while that was on its way. */
  function flush(key) {
    if (inflight.current.has(key)) return inflight.current.get(key)
    const run = (async () => {
      for (;;) {
        const { id, ids } = latest.current[key]
        const wanted = JSON.stringify(ids)
        if (saved.current[key] === wanted) {
          failed.current.delete(key)
          return
        }
        try {
          await studentExamService.saveAnswer(examId, id, ids)
          saved.current[key] = wanted
          failed.current.delete(key)
        } catch (e) {
          if (e?.response?.status === 409) {
            failed.current.delete(key)
            const err = parseApiError(e)
            finish(isTimeUp(e) ? 'timeup' : 'closed', isTimeUp(e) ? '' : err.message)
            return
          }
          failed.current.add(key)
          scheduleRetry()
          return
        }
      }
    })().finally(() => {
      inflight.current.delete(key)
      if (alive.current) refresh()
    })
    inflight.current.set(key, run)
    refresh()
    return run
  }

  /** Waits for every save to finish (and tries the failed ones once more) so nothing is lost when handing in. */
  async function settle() {
    clearTimeout(retryTimer.current)
    retryTimer.current = null
    for (const key of [...failed.current]) flush(key)
    await Promise.allSettled([...inflight.current.values()])
  }

  const choose = (q, optionId, clear = false) => {
    const key = String(q.id)
    const current = answers[key] || []
    let next
    if (clear) next = []
    else if (q.kind === 'MULTIPLE') next = current.includes(optionId) ? current.filter((x) => x !== optionId) : [...current, optionId]
    else next = [optionId]
    next = [...next].sort((a, b) => a - b)
    setAnswers((a) => ({ ...a, [key]: next }))
    latest.current[key] = { id: q.id, ids: next }
    flush(key)
  }

  // ---------------------------------------------------------------- handing in

  /**
   * manual: the student pressed Submit (an error stays on the page).
   * timeup: the clock ran out or the server said so (keeps trying until it works).
   * closed: the server refused further answers for another reason: submit once, then show them its message.
   */
  async function finish(mode, note = '') {
    if (finishingRef.current) return
    finishingRef.current = true
    done.current = true
    setFinishing(mode)
    setFinishNote(note)
    await settle()
    for (;;) {
      try {
        await studentExamService.submit(examId)
        break
      } catch (e) {
        const err = parseApiError(e)
        if (mode === 'manual') {
          done.current = false
          finishingRef.current = false
          setFinishing(null)
          toast.error(err.message)
          return
        }
        if (mode === 'closed') break
        setFinishNote(err.message)
        await sleep(RETRY_MS)
        if (!alive.current) return
      }
    }
    leaveFullscreen()
    if (alive.current) navigate(`/student/exams/${examId}`, { replace: true, state: note ? { notice: note } : undefined })
  }

  // ---------------------------------------------------------------- the clock

  const remaining = paper ? deadlineMs - (Date.now() + offset) : Infinity
  const timeIsUp = !!paper && remaining <= 0

  useEffect(() => {
    if (timeIsUp) finish('timeup')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeIsUp])

  const bucket = paper ? bucketOf(remaining) : null
  useEffect(() => {
    if (bucket !== lastBucket.current) {
      lastBucket.current = bucket
      if (bucket !== null) setAnnounce(ANNOUNCE[bucket])
    }
  }, [bucket])

  // ---------------------------------------------------------------- guards: leaving the window, closing the tab

  useEffect(() => {
    if (!paper) return undefined
    const report = () => {
      if (done.current) return
      const t = Date.now()
      if (t - lastSwitch.current < SWITCH_DEBOUNCE_MS) return // blur and visibilitychange are one switch
      lastSwitch.current = t
      studentExamService.reportViolation(examId, 'TAB_SWITCH')
        .then((r) => setViolations((v) => (typeof r?.tabSwitches === 'number' ? Math.max(v, r.tabSwitches) : v + 1)))
        .catch(() => setViolations((v) => v + 1))
    }
    const onVisibility = () => { if (document.hidden) report() }
    const onBeforeUnload = (e) => {
      if (done.current) return
      e.preventDefault()
      e.returnValue = ''
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('blur', report)
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', report)
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [paper, examId])

  // ---------------------------------------------------------------- render

  if (load.status === 'loading') return <FullPageSpinner />
  if (load.status === 'error') {
    return (
      <PageMessage>
        <Alert tone="error" title="You cannot take this exam right now">{load.message}</Alert>
        <Link to="/student/exams" className="btn btn-secondary mt-5 w-full"><ArrowLeft className="h-4 w-4" aria-hidden /> Back to my exams</Link>
      </PageMessage>
    )
  }

  const questions = paper.questions
  const q = questions[index]
  const answeredKeys = questions.filter((x) => (answers[String(x.id)] || []).length > 0)
  const answered = answeredKeys.length
  const unanswered = questions.length - answered
  const markedCount = questions.filter((x) => marked.has(x.id)).length
  const chosen = answers[String(q.id)] || []
  const last = index === questions.length - 1
  const penalty = penaltyHint(paper.negativeMarking)

  const timerTone = remaining <= MINUTE ? 'bg-red-100 text-red-700 animate-pulse' : remaining <= 5 * MINUTE ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-navy-900'
  const toggleMark = () => setMarked((m) => { const n = new Set(m); if (n.has(q.id)) n.delete(q.id); else n.add(q.id); return n })
  const go = (i) => { setIndex(Math.max(0, Math.min(questions.length - 1, i))); setPaletteOpen(false) }
  const block = (e) => e.preventDefault()
  const statusOf = (x) => {
    const has = (answers[String(x.id)] || []).length > 0
    return `${has ? 'answered' : 'not answered'}${marked.has(x.id) ? ', marked for review' : ''}`
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-bold text-navy-900">{paper.title}</h1>
            <p className="text-xs text-slate-500">{questions.length} questions &middot; {formatMarks(paper.totalMarks)} marks</p>
          </div>
          <p role="status" aria-live="polite" className={`flex items-center gap-1.5 text-xs font-medium ${saveState === 'error' ? 'text-red-600' : 'text-slate-500'}`}>
            {saveState === 'saving' && <><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Saving&hellip;</>}
            {saveState === 'saved' && <><CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden /> Saved</>}
            {saveState === 'error' && <><TriangleAlert className="h-3.5 w-3.5" aria-hidden /> Not saved, retrying</>}
          </p>
          <div role="timer" aria-label="Time remaining" className={`rounded-xl px-4 py-1.5 text-xl font-extrabold tabular-nums ${timerTone}`}>
            {formatClock(remaining)}
          </div>
          <Button onClick={() => setConfirmOpen(true)} disabled={!!finishing}>Submit exam</Button>
        </div>
        <p className="sr-only" role="status" aria-live="assertive">{announce}</p>
      </header>

      <div className="mx-auto max-w-6xl px-4 py-6">
        {violations > dismissedAt && (
          <Alert tone="warning" title="You left the exam window" className="mb-5">
            <div className="flex items-start justify-between gap-3">
              <p>This has happened {violations} time{violations === 1 ? '' : 's'}. Every switch is recorded and the recruiter can see the count. Please stay on this page until you submit.</p>
              <button type="button" onClick={() => setDismissedAt(violations)} aria-label="Dismiss warning" className="shrink-0 opacity-70 hover:opacity-100"><X className="h-4 w-4" /></button>
            </div>
          </Alert>
        )}

        <button type="button" className="btn btn-secondary mb-4 w-full lg:hidden" aria-expanded={paletteOpen} aria-controls="question-palette" onClick={() => setPaletteOpen((o) => !o)}>
          <LayoutGrid className="h-4 w-4" aria-hidden /> Questions ({answered}/{questions.length} answered) <ChevronDown className={`h-4 w-4 transition-transform ${paletteOpen ? 'rotate-180' : ''}`} aria-hidden />
        </button>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_17rem]">
          <main
            className="select-none"
            onCopy={block} onCut={block} onPaste={block} onContextMenu={block} onDragStart={block}
            aria-label={`Question ${index + 1} of ${questions.length}`}
          >
            <section className="card p-6">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-navy-900">Question {index + 1} of {questions.length}</p>
                <Badge tone="info">{q.topic}</Badge>
                <Badge tone="neutral">{formatMarks(q.marks)} mark{Number(q.marks) === 1 ? '' : 's'}</Badge>
                {penalty && <Badge tone="warning">{penalty}</Badge>}
                {marked.has(q.id) && <Badge tone="warning">Marked for review</Badge>}
              </div>
              <PromptText prompt={q.prompt} className="mt-4 text-base leading-relaxed text-navy-900" />

              <fieldset className="mt-5">
                <legend className="mb-2 text-xs font-medium text-slate-500">{q.kind === 'MULTIPLE' ? 'Select all that apply' : 'Select one answer'}</legend>
                <div className="space-y-2.5">
                  {q.options.map((o) => {
                    const on = chosen.includes(o.id)
                    return (
                      <label key={o.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-sm transition-colors ${on ? 'border-sky-500 bg-sky-50 text-navy-900 ring-2 ring-sky-200' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'}`}>
                        <input
                          type={q.kind === 'MULTIPLE' ? 'checkbox' : 'radio'}
                          name={`q-${q.id}`}
                          className="mt-0.5 h-4 w-4 shrink-0 border-slate-300 text-sky-600"
                          checked={on}
                          onChange={() => choose(q, o.id)}
                        />
                        <span className="whitespace-pre-wrap">{o.label}</span>
                      </label>
                    )
                  })}
                </div>
              </fieldset>

              <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-5">
                <button type="button" className="btn btn-secondary" onClick={() => go(index - 1)} disabled={index === 0}><ArrowLeft className="h-4 w-4" aria-hidden /> Previous</button>
                <button type="button" className="btn btn-ghost" onClick={toggleMark} aria-pressed={marked.has(q.id)}><Flag className="h-4 w-4" aria-hidden /> {marked.has(q.id) ? 'Unmark review' : 'Mark for review'}</button>
                <button type="button" className="btn btn-ghost" onClick={() => choose(q, null, true)} disabled={chosen.length === 0}><Eraser className="h-4 w-4" aria-hidden /> Clear answer</button>
                <span className="flex-1" />
                {last
                  ? <button type="button" className="btn btn-primary" onClick={() => setConfirmOpen(true)}>Review and submit</button>
                  : <button type="button" className="btn btn-primary" onClick={() => go(index + 1)}>Next <ArrowRight className="h-4 w-4" aria-hidden /></button>}
              </div>
            </section>
          </main>

          <aside id="question-palette" className={`${paletteOpen ? 'block' : 'hidden'} lg:block`} aria-label="Question navigator">
            <div className="card sticky top-24 p-5">
              <h2 className="text-sm font-semibold">Questions</h2>
              <p className="mt-0.5 text-xs text-slate-500">{answered} of {questions.length} answered</p>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden>
                <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${(answered / questions.length) * 100}%` }} />
              </div>
              <ol className="mt-4 grid grid-cols-5 gap-2">
                {questions.map((x, i) => {
                  const has = (answers[String(x.id)] || []).length > 0
                  const flagged = marked.has(x.id)
                  const tone = flagged ? 'border-amber-300 bg-amber-100 text-amber-800' : has ? 'border-emerald-200 bg-emerald-100 text-emerald-700' : 'border-slate-200 bg-white text-slate-600'
                  return (
                    <li key={x.id}>
                      <button
                        type="button"
                        onClick={() => go(i)}
                        aria-label={`Question ${i + 1}, ${statusOf(x)}`}
                        aria-current={i === index ? 'step' : undefined}
                        className={`relative flex h-9 w-full items-center justify-center rounded-lg border text-sm font-semibold transition-colors hover:brightness-95 ${tone} ${i === index ? 'ring-2 ring-sky-500 ring-offset-1' : ''}`}
                      >
                        {i + 1}
                      </button>
                    </li>
                  )
                })}
              </ol>
              <ul className="mt-4 space-y-1.5 text-xs text-slate-500">
                <li className="flex items-center gap-2"><span className="h-3 w-3 rounded border border-emerald-200 bg-emerald-100" aria-hidden /> Answered</li>
                <li className="flex items-center gap-2"><span className="h-3 w-3 rounded border border-slate-200 bg-white" aria-hidden /> Not answered</li>
                <li className="flex items-center gap-2"><span className="h-3 w-3 rounded border border-amber-300 bg-amber-100" aria-hidden /> Marked for review</li>
              </ul>
              <p className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-500"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden /> Leaving this window is recorded.</p>
            </div>
          </aside>
        </div>
      </div>

      <Modal
        open={confirmOpen}
        onClose={() => { if (finishing !== 'manual') setConfirmOpen(false) }}
        title="Submit your exam?"
        footer={(
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)} disabled={finishing === 'manual'}>Keep working</Button>
            <Button onClick={() => finish('manual')} loading={finishing === 'manual'}>Submit exam</Button>
          </>
        )}
      >
        <ul className="space-y-1.5">
          <li><strong className="text-navy-900">{answered}</strong> of {questions.length} questions answered</li>
          <li className={unanswered > 0 ? 'font-medium text-amber-800' : ''}><strong>{unanswered}</strong> not answered</li>
          <li><strong className="text-navy-900">{markedCount}</strong> marked for review</li>
        </ul>
        {unanswered > 0 && <p className="mt-3 text-amber-800">You still have unanswered questions. They score no marks.</p>}
        <p className="mt-3">After you submit you cannot change your answers.</p>
      </Modal>

      {(finishing === 'timeup' || finishing === 'closed') && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-navy-950/60 p-6" role="alert">
          <div className="card flex w-full max-w-sm flex-col items-center p-8 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-sky-600" aria-hidden />
            <p className="mt-4 text-base font-semibold text-navy-900">{finishing === 'timeup' ? 'Time is up' : 'This exam has ended'}</p>
            <p className="mt-1 text-sm text-slate-600">Submitting your answers&hellip;</p>
            {finishNote && <p className="mt-3 text-sm text-slate-600">{finishNote}</p>}
          </div>
        </div>
      )}
    </div>
  )
}

/** Keyed on the exam id so a different exam never inherits another one's answers or timers. */
export default function StudentExamRunner() {
  const { id } = useParams()
  return <Runner key={id} examId={id} />
}
