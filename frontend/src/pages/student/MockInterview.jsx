import { useCallback, useMemo, useRef, useState } from 'react'
import { Mic2, Sparkles } from 'lucide-react'
import Badge from '../../components/Badge'
import LoadState from '../../components/LoadState'
import InterviewScreen from '../../components/mockinterview/InterviewScreen'
import ResultsScreen from '../../components/mockinterview/ResultsScreen'
import SetupScreen from '../../components/mockinterview/SetupScreen'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { parseApiError } from '../../services/api'
import { assistantService } from '../../services/assistantService'
import { studentJobService } from '../../services/jobService'
import { mockInterviewService } from '../../services/mockInterviewService'
import { COMPLETED, COUNTS, answersByIndex, failureMessage, firstUnanswered, kindLabel } from '../../utils/mockInterview'

const BASIC_NOTE = 'Basic mode: feedback comes from a built-in checklist (length, structure, examples, key terms). Ask an administrator to enable full AI for richer coaching.'

/** The AI / Basic badge, same wording as the assistant. Renders nothing while the mode is unknown. */
function ModeBadge({ mode }) {
  if (mode === 'AI') return <span title="Feedback is written by AI"><Badge tone="success">AI coach</Badge></span>
  if (mode === 'BASIC') return <span title={BASIC_NOTE}><Badge tone="warning">Basic mode</Badge></span>
  return null
}

/** A results object for a completed session the server returned without one (should not happen, but the page must not crash). */
function fallbackResult(detail) {
  const scores = (detail.answers || []).map((a) => a.score)
  const overall = detail.questions.length ? Math.round((scores.reduce((s, v) => s + v, 0) * 100) / (10 * detail.questions.length)) : 0
  return {
    id: detail.id, status: COMPLETED, overallScore: overall, grade: overall >= 80 ? 'EXCELLENT' : overall >= 55 ? 'GOOD' : 'NEEDS_WORK',
    summary: `You scored ${overall}/100.`, categoryScores: [], topTips: ['Review each answer below and try again.'], answered: scores.length, total: detail.questions.length,
  }
}

/**
 * Mock Interview Coach: choose a round, answer one question at a time with instant feedback, then see a full report.
 * Phases: setup (with history) -> interview -> results. A finished session reopens on the results screen and an unfinished one
 * resumes at its first unanswered question.
 */
export default function MockInterview() {
  useDocumentTitle('Mock interview')
  const toast = useToast()
  const history = useAsync(mockInterviewService.list)
  const status = useAsync(assistantService.status) // only for the AI / Basic badge: a failure just hides it
  const jobsState = useAsync(() => studentJobService.browse({ size: 50 }))

  const [phase, setPhase] = useState('setup') // setup | interview | results
  const [session, setSession] = useState(null)
  const [answers, setAnswers] = useState({})
  const [current, setCurrent] = useState(0)
  const [result, setResult] = useState(null)
  const [finishing, setFinishing] = useState(false)
  const [openingId, setOpeningId] = useState(null)
  const [defaults, setDefaults] = useState(null)
  const [setupKey, setSetupKey] = useState(0)
  const finishBusy = useRef(false)
  const top = useRef(null)
  const toTop = () => top.current?.scrollIntoView?.({ block: 'start' }) // jsdom has no scrollIntoView

  const items = useMemo(() => (Array.isArray(history.data) ? history.data : []), [history.data])
  const jobs = useMemo(() => (jobsState.data?.items || []).map((v) => v.job).filter(Boolean), [jobsState.data])
  const { setData: setHistory } = history

  const refreshHistory = useCallback(() => {
    mockInterviewService.list().then((list) => setHistory(list)).catch(() => { /* the list on screen stays as it was */ })
  }, [setHistory])

  const backToSetup = useCallback((nextDefaults) => {
    setDefaults(nextDefaults || null)
    setSetupKey((k) => k + 1)
    setPhase('setup')
    setSession(null)
    setResult(null)
    setAnswers({})
    refreshHistory()
    toTop()
  }, [refreshHistory])

  /** Shows a session returned by start (empty) or by get (maybe partly answered, maybe finished). */
  const enter = useCallback((detail) => {
    const byIndex = answersByIndex(detail.answers)
    setSession({ id: detail.id, kind: detail.kind, jobId: detail.jobId ?? null, jobTitle: detail.jobTitle ?? null, mode: detail.mode, questions: detail.questions })
    setAnswers(byIndex)
    if (detail.status === COMPLETED) {
      setResult(detail.result || fallbackResult(detail))
      setPhase('results')
    } else {
      const next = firstUnanswered(detail.questions, byIndex)
      setCurrent(next === -1 ? detail.questions.length - 1 : next)
      setResult(null)
      setPhase('interview')
    }
    toTop()
  }, [])

  const start = async (settings) => {
    const created = await mockInterviewService.start(settings) // a failure goes back to the setup form, which shows it
    setDefaults({ ...settings, jobId: settings.jobId || null })
    enter({ ...created, answers: [] })
  }

  const open = async (id) => {
    setOpeningId(id)
    try {
      enter(await mockInterviewService.get(id))
    } catch (e) {
      const parsed = parseApiError(e)
      toast.error(failureMessage(parsed).message)
      if (parsed.status === 404) refreshHistory()
    } finally {
      setOpeningId(null)
    }
  }

  const remove = async (id) => {
    try {
      await mockInterviewService.remove(id)
      setHistory(items.filter((h) => h.id !== id))
      toast.success('Interview deleted.')
    } catch (e) {
      toast.error(failureMessage(parseApiError(e)).message)
      throw e
    }
  }

  const submitAnswer = async (index, text) => {
    const feedback = await mockInterviewService.answer(session.id, index, text) // errors are shown by the question screen
    setAnswers((prev) => ({ ...prev, [index]: { ...feedback, index, answer: text } }))
  }

  const finish = async () => {
    if (finishBusy.current) return
    finishBusy.current = true
    setFinishing(true)
    try {
      setResult(await mockInterviewService.finish(session.id))
      setPhase('results')
      toTop()
    } catch (e) {
      const parsed = parseApiError(e)
      toast.error(failureMessage(parsed).message)
      if (parsed.status === 409 || parsed.status === 404) gone(parsed.status)
    } finally {
      finishBusy.current = false
      setFinishing(false)
    }
  }

  /** The session changed under us: it was finished elsewhere (409) or deleted (404). Show where it stands now. */
  const gone = async (status) => {
    if (status === 404) { backToSetup(); return }
    try {
      const detail = await mockInterviewService.get(session.id)
      if (detail.status === COMPLETED) enter(detail) // otherwise it is still open and the student stays where they are
    } catch { /* the toast has already explained the problem */ }
  }

  const again = () => {
    const count = COUNTS.includes(session?.questions?.length) ? session.questions.length : 5
    backToSetup({ kind: session?.kind, jobId: session?.jobId, count })
  }

  const heading = phase === 'setup'
    ? { title: 'Mock interview', subtitle: 'Practise real interview questions and get instant, specific feedback on every answer. Choose a round, answer one question at a time, and see how you did.' }
    : phase === 'interview'
      ? { title: `${kindLabel(session?.kind)} interview`, subtitle: session?.jobTitle ? `Preparing for ${session.jobTitle}` : 'Take your time. Answer the way you would in the room.' }
      : { title: 'Your results', subtitle: `${kindLabel(session?.kind)}${session?.jobTitle ? ` for ${session.jobTitle}` : ''}` }
  const mode = phase === 'setup' ? status.data?.mode : session?.mode

  return (
    <>
      <div ref={top} className="scroll-mt-20" />
      <section className="relative mb-7 overflow-hidden rounded-3xl p-6 text-white shadow-lift sm:p-7" aria-labelledby="mi-hero-h">
        <div className="absolute inset-0" aria-hidden style={{ backgroundImage: 'linear-gradient(125deg, #0c1527 0%, #14223d 28%, #1b75c4 78%, #38a4f5 120%)' }} />
        <div className="pointer-events-none absolute -right-12 -top-14 h-56 w-56 rounded-full bg-sky-400/30 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-16 left-10 h-48 w-48 rounded-full bg-accent-500/30 blur-3xl" aria-hidden />
        <div className="relative flex flex-wrap items-start gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-sky-100"><Mic2 className="h-6 w-6" aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 id="mi-hero-h" className="text-2xl font-extrabold tracking-tight !text-white sm:text-3xl">{heading.title}</h1>
              <ModeBadge mode={mode} />
            </div>
            <p className="mt-1.5 max-w-2xl text-sm text-navy-100">{heading.subtitle}</p>
            {phase === 'setup' && status.data?.mode === 'BASIC' && (
              <p className="mt-2 flex items-start gap-1.5 text-xs text-navy-200"><Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {BASIC_NOTE}</p>
            )}
          </div>
        </div>
      </section>

      {phase === 'setup' && (
        <LoadState loading={history.loading} error={history.error} onRetry={history.reload}>
          <SetupScreen key={setupKey} defaults={defaults} history={items} jobs={jobs} jobsLoading={jobsState.loading}
            onStart={start} onOpen={open} onDelete={remove} openingId={openingId} />
        </LoadState>
      )}
      {phase === 'interview' && session && (
        <InterviewScreen session={session} answers={answers} current={current} finishing={finishing}
          onSubmit={submitAnswer} onNext={() => { setCurrent((c) => Math.min(c + 1, session.questions.length - 1)); toTop() }}
          onFinish={finish} onQuit={() => backToSetup()} onGone={gone} />
      )}
      {phase === 'results' && session && result && (
        <ResultsScreen result={result} questions={session.questions} answers={answers} onAgain={again} onBack={() => backToSetup()} />
      )}
    </>
  )
}
