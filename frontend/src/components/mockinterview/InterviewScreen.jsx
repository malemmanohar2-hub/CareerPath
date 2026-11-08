import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, ChevronDown, Flag, Lightbulb, LogOut, RotateCcw, Send, Timer } from 'lucide-react'
import Alert from '../Alert'
import Badge from '../Badge'
import Button from '../Button'
import { ConfirmDialog } from '../Modal'
import AnswerBox from './AnswerBox'
import FeedbackCard from './FeedbackCard'
import { useToast } from '../../context/ToastContext'
import { parseApiError } from '../../services/api'
import { categoryLabel, failureMessage, formatElapsed } from '../../utils/mockInterview'

/** "Question 2 of 5" with one dot per question: done, current, still to come. */
function Stepper({ questions, answers, current }) {
  const total = questions.length
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-navy-900">Question {current + 1} of {total}</p>
        <p className="text-xs text-slate-500">{Object.keys(answers).length} answered</p>
      </div>
      <ol className="mt-2 flex items-center gap-1.5" aria-label="Interview progress">
        {questions.map((q, i) => {
          const done = !!answers[q.index]
          const now = i === current
          return (
            <li key={q.index} aria-current={now ? 'step' : undefined} className="flex-1">
              <span className="sr-only">Question {i + 1}: {done ? 'answered' : now ? 'current' : 'not answered yet'}</span>
              <span aria-hidden className={`flex h-2 items-center justify-center rounded-full transition-colors ${done ? 'bg-emerald-500' : now ? 'bg-sky-500' : 'bg-slate-100'}`} />
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/** One question: the prompt, a collapsible "How to answer", then either the answer box or the feedback. Keyed by question, so it resets for each. */
function QuestionPane({ session, question, current, total, saved, timerOn, onSubmit, onNext, onFinish, onGone, onDirty, finishing }) {
  const toast = useToast()
  const [draft, setDraft] = useState('')
  const [revising, setRevising] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const [tipOpen, setTipOpen] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const busy = useRef(false)
  const heading = useRef(null)
  const last = current === total - 1

  const showFeedback = !!saved && !revising
  const dirty = !showFeedback && draft.trim() !== '' && draft !== (saved?.answer ?? '')

  useEffect(() => { heading.current?.focus({ preventScroll: true }) }, [])
  useEffect(() => { onDirty(dirty) }, [dirty, onDirty])
  useEffect(() => () => onDirty(false), [onDirty])
  useEffect(() => {
    if (!timerOn || showFeedback) return undefined
    const t = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [timerOn, showFeedback])

  const submit = async () => {
    if (busy.current) return
    const text = draft.trim()
    if (!text) {
      setError({ message: 'Write an answer first, even a rough one. You will get feedback to improve it.', retry: false })
      return
    }
    busy.current = true
    setSubmitting(true)
    setError(null)
    try {
      await onSubmit(question.index, text)
      setRevising(false)
    } catch (e) {
      const parsed = parseApiError(e)
      const f = failureMessage(parsed)
      toast.error(f.message)
      setError(f)
      if (parsed.status === 404 || parsed.status === 409) onGone(parsed.status)
    } finally {
      busy.current = false
      setSubmitting(false)
    }
  }

  const revise = () => { setDraft(saved.answer); setRevising(true); setError(null) }

  return (
    <div className="space-y-5">
      <section className="card p-5 sm:p-8" aria-labelledby={`q-${current}`}>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="info">{categoryLabel(question.category)}</Badge>
          {question.skill && <Badge tone="neutral">{question.skill}</Badge>}
          {session.jobTitle && <span className="truncate text-xs text-slate-500">for {session.jobTitle}</span>}
          {timerOn && !showFeedback && (
            <span role="timer" aria-live="off" aria-label="Time on this question" className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold tabular-nums text-slate-600">
              <Timer className="h-3.5 w-3.5" aria-hidden /> {formatElapsed(seconds)}
            </span>
          )}
        </div>
        <h2 id={`q-${current}`} ref={heading} tabIndex={-1} className="mt-4 text-xl font-semibold leading-snug outline-none sm:text-2xl">{question.text}</h2>

        <div className="mt-4">
          <button type="button" onClick={() => setTipOpen((o) => !o)} aria-expanded={tipOpen} aria-controls={`tip-${current}`}
            className="inline-flex items-center gap-2 rounded-lg px-2 py-1 text-sm font-semibold text-sky-700 hover:bg-sky-50">
            <Lightbulb className="h-4 w-4" aria-hidden /> How to answer
            <ChevronDown className={`h-4 w-4 transition-transform ${tipOpen ? 'rotate-180' : ''}`} aria-hidden />
          </button>
          {tipOpen && <p id={`tip-${current}`} className="mt-2 rounded-xl bg-sky-50 px-4 py-3 text-sm leading-relaxed text-sky-900">{question.tip}</p>}
        </div>

        {showFeedback ? (
          <div className="mt-6 border-t border-slate-100 pt-5">
            <p className="text-sm font-semibold text-slate-700">Your answer</p>
            <p className="mt-1.5 max-h-56 overflow-y-auto whitespace-pre-wrap break-words rounded-xl bg-slate-50 px-4 py-3 text-sm leading-relaxed text-slate-700">{saved.answer}</p>
          </div>
        ) : (
          <div className="mt-6 border-t border-slate-100 pt-5">
            <AnswerBox value={draft} onChange={(v) => { setDraft(v); if (error) setError(null) }} onSubmit={submit} disabled={submitting} />
            {error && (
              <Alert tone="error" className="mt-4">
                <p>{error.message}</p>
                {error.retry && <p className="mt-1">Your answer is still here. Press the button to try again.</p>}
              </Alert>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button onClick={submit} loading={submitting} disabled={draft.trim() === ''}>
                <Send className="h-4 w-4" aria-hidden /> {error?.retry ? 'Try again' : 'Get feedback'}
              </Button>
              {revising && <Button variant="ghost" onClick={() => { setRevising(false); setError(null) }} disabled={submitting}>Keep my earlier answer</Button>}
              <p className="text-xs text-slate-500"><kbd>Ctrl</kbd> + <kbd>Enter</kbd> to submit</p>
            </div>
          </div>
        )}
      </section>

      {showFeedback && (
        <>
          <FeedbackCard feedback={saved} index={current} />
          <div className="flex flex-wrap items-center gap-3">
            {last
              ? <Button onClick={onFinish} loading={finishing}><Flag className="h-4 w-4" aria-hidden /> Finish interview</Button>
              : <Button onClick={onNext}>Next question <ArrowRight className="h-4 w-4" aria-hidden /></Button>}
            <Button variant="secondary" onClick={revise}><RotateCcw className="h-4 w-4" aria-hidden /> Revise my answer</Button>
          </div>
        </>
      )}
    </div>
  )
}

/** The focused interview screen: stepper, one question at a time, timer toggle, finish early and leave (with a warning about unsent text). */
export default function InterviewScreen({ session, answers, current, onSubmit, onNext, onFinish, onQuit, onGone, finishing }) {
  const questions = session.questions
  const question = questions[current]
  const [timerOn, setTimerOn] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [confirm, setConfirm] = useState(null) // 'leave' | 'finish'
  const answered = Object.keys(answers).length

  // A typed but unsent answer is lost on reload or tab close: ask first.
  useEffect(() => {
    if (!dirty) return undefined
    const warn = (e) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const finish = () => (answered < questions.length ? setConfirm('finish') : onFinish())
  const leave = () => (dirty ? setConfirm('leave') : onQuit())

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Stepper questions={questions} answers={answers} current={current} />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" className="!px-3 !py-1.5" onClick={leave}><LogOut className="h-4 w-4" aria-hidden /> Leave interview</Button>
        <Button variant="ghost" className="!px-3 !py-1.5" onClick={() => setTimerOn((t) => !t)} aria-pressed={timerOn}>
          <Timer className="h-4 w-4" aria-hidden /> {timerOn ? 'Hide timer' : 'Show timer'}
        </Button>
        {answered > 0 && (
          <Button variant="secondary" className="ml-auto !px-3 !py-1.5" onClick={finish} loading={finishing}><Check className="h-4 w-4" aria-hidden /> Finish now</Button>
        )}
      </div>
      <QuestionPane key={question.index} session={session} question={question} current={current} total={questions.length}
        saved={answers[question.index]} timerOn={timerOn} onSubmit={onSubmit} onNext={onNext} onFinish={finish} onGone={onGone}
        onDirty={setDirty} finishing={finishing} />

      <ConfirmDialog open={confirm === 'leave'} onClose={() => setConfirm(null)} title="Leave without sending your answer?" confirmLabel="Leave"
        onConfirm={() => { setConfirm(null); onQuit() }}
        message="The answer you have typed has not been sent yet and will be lost. Everything you already submitted is saved, and you can resume this interview from your history." />
      <ConfirmDialog open={confirm === 'finish'} onClose={() => setConfirm(null)} title="Finish the interview now?" confirmLabel="Finish and see results" loading={finishing}
        onConfirm={() => { setConfirm(null); onFinish() }}
        message={`You have answered ${answered} of ${questions.length} questions. Questions you skip count as 0 in your score.`} />
    </div>
  )
}
