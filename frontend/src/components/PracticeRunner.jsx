import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Flag, LogOut, SkipForward, Timer } from 'lucide-react'
import Alert from './Alert'
import Badge from './Badge'
import Button from './Button'
import PromptText from './PromptText'
import { ConfirmDialog } from './Modal'
import useNow from '../hooks/useNow'
import { practiceService } from '../services/practiceService'
import { parseApiError } from '../services/api'
import { buildAnswers, formatElapsed, isAnswered, nextSelection, paletteStatus, unansweredCount } from '../utils/practice'

const STATUS_STYLE = {
  current: 'border-sky-500 bg-sky-500 text-white shadow-glow',
  answered: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  unanswered: 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50',
}
const STATUS_WORD = { current: 'current', answered: 'answered', unanswered: 'not answered' }

/** One question per screen with a palette, a running clock and keyboard shortcuts. `onResult(result, elapsedMs)` gets the marked answers. */
export default function PracticeRunner({ questions, onResult, onQuit }) {
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState({}) // { [questionId]: [label] }
  const [confirm, setConfirm] = useState(false)
  const [quit, setQuit] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const started = useRef(Date.now())
  const now = useNow(1000)

  const q = questions[index]
  const total = questions.length
  const answered = total - unansweredCount(questions, answers)
  const statuses = useMemo(() => paletteStatus(questions, answers, index), [questions, answers, index])
  const multi = q.kind === 'MULTIPLE'
  const chosen = answers[q.id] || []
  const last = index === total - 1

  const go = (i) => setIndex((cur) => Math.max(0, Math.min(total - 1, typeof i === 'function' ? i(cur) : i)))
  const choose = (label) => setAnswers((a) => ({ ...a, [q.id]: nextSelection(q.kind, a[q.id] || [], label) }))
  const skip = () => { setAnswers((a) => ({ ...a, [q.id]: [] })); go((i) => i + 1) }

  // Keyboard: 1-6 pick an option, left/right arrows move between questions. Options are buttons, not native radios,
  // precisely so the arrow keys are free for this.
  const keyRef = useRef()
  keyRef.current = (e) => {
    if (confirm || quit || e.ctrlKey || e.metaKey || e.altKey) return
    const tag = e.target?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
    if (/^[1-6]$/.test(e.key)) {
      const option = q.options[Number(e.key) - 1]
      if (option) { e.preventDefault(); choose(option.label) }
    } else if (e.key === 'ArrowRight') { e.preventDefault(); go((i) => i + 1) }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go((i) => i - 1) }
  }
  useEffect(() => {
    const onKey = (e) => keyRef.current(e)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const finish = async () => {
    setSubmitting(true)
    setError(null)
    try {
      const result = await practiceService.check(buildAnswers(questions, answers))
      onResult(result, Date.now() - started.current)
    } catch (e) {
      setConfirm(false)
      setError(parseApiError(e).message)
    } finally {
      setSubmitting(false)
    }
  }

  const unanswered = total - answered
  const legendId = `practice-q-${q.id}`

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
        <div className="min-w-[10rem] flex-1">
          <p className="text-sm font-semibold text-navy-900">Question {index + 1} of {total}</p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label="Questions answered"
            aria-valuemin={0} aria-valuemax={total} aria-valuenow={answered} aria-valuetext={`${answered} of ${total} answered`}>
            <div className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-500 transition-all duration-300" style={{ width: `${(answered / total) * 100}%` }} />
          </div>
        </div>
        <p role="timer" aria-label="Elapsed time" className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-bold tabular-nums text-navy-900">
          <Timer className="h-4 w-4 text-sky-600" aria-hidden /> {formatElapsed(now - started.current)}
        </p>
        <Button variant="ghost" onClick={() => setQuit(true)}><LogOut className="h-4 w-4" aria-hidden /> Quit</Button>
        <Button onClick={() => setConfirm(true)}><Flag className="h-4 w-4" aria-hidden /> Finish</Button>
      </div>

      {error && <Alert tone="error" title="Could not check your answers">{error} Your answers are still here, so try again.</Alert>}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_16rem]">
        <section className="card p-5 sm:p-6" aria-label={`Question ${index + 1} of ${total}`}>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="info">{q.topic}</Badge>
            {q.subtopic && <Badge tone="neutral">{q.subtopic}</Badge>}
            {q.difficulty && <Badge tone={q.difficulty === 'HARD' ? 'warning' : 'neutral'}>{q.difficulty === 'HARD' ? 'Hard' : 'Medium'}</Badge>}
            {q.marks != null && <Badge tone="neutral">{q.marks} {Number(q.marks) === 1 ? 'mark' : 'marks'}</Badge>}
          </div>
          <PromptText prompt={q.prompt} className="mt-4 text-base leading-relaxed text-navy-900" />

          <p id={legendId} className="mb-2 mt-5 text-xs font-medium text-slate-500">{multi ? 'Select all that apply' : 'Select one answer'}</p>
          <div role={multi ? 'group' : 'radiogroup'} aria-labelledby={legendId} className="space-y-2.5">
            {q.options.map((o, i) => {
              const on = chosen.includes(o.label)
              return (
                <button key={`${i}-${o.label}`} type="button" role={multi ? 'checkbox' : 'radio'} aria-checked={on} onClick={() => choose(o.label)}
                  className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left text-sm transition-colors ${on ? 'border-sky-500 bg-sky-50 text-navy-900 ring-2 ring-sky-200' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'}`}>
                  <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center border ${multi ? 'rounded-md' : 'rounded-full'} ${on ? 'border-sky-500 bg-sky-500 text-white' : 'border-slate-300 bg-white'}`} aria-hidden>
                    {on && <Check className="h-3.5 w-3.5" />}
                  </span>
                  <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{o.label}</span>
                  {i < 6 && <kbd className="hidden shrink-0 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 sm:inline" aria-hidden>{i + 1}</kbd>}
                </button>
              )
            })}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-5">
            <Button variant="secondary" onClick={() => go(index - 1)} disabled={index === 0}><ArrowLeft className="h-4 w-4" aria-hidden /> Previous</Button>
            <Button variant="ghost" onClick={skip} disabled={last && !isAnswered(answers, q.id)}><SkipForward className="h-4 w-4" aria-hidden /> Skip</Button>
            <span className="flex-1" />
            {last
              ? <Button onClick={() => setConfirm(true)}><Flag className="h-4 w-4" aria-hidden /> Finish</Button>
              : <Button onClick={() => go(index + 1)}>Next <ArrowRight className="h-4 w-4" aria-hidden /></Button>}
          </div>
          <p className="mt-3 hidden text-xs text-slate-400 sm:block">Shortcuts: 1-6 choose an option, left and right arrows change question.</p>
        </section>

        <aside className="card h-fit p-4 lg:sticky lg:top-24" aria-label="Question palette">
          <h2 className="text-sm font-semibold">Questions</h2>
          <ol className="mt-3 grid grid-cols-6 gap-1.5 sm:grid-cols-8 lg:grid-cols-4">
            {questions.map((x, i) => (
              <li key={x.id}>
                <button type="button" onClick={() => go(i)} aria-label={`Question ${i + 1}, ${STATUS_WORD[statuses[i]]}`} aria-current={i === index ? 'step' : undefined}
                  className={`flex h-9 w-full items-center justify-center rounded-lg border text-xs font-bold tabular-nums transition-colors ${STATUS_STYLE[statuses[i]]}`}>{i + 1}</button>
              </li>
            ))}
          </ol>
          <dl className="mt-3 space-y-1 text-xs text-slate-500">
            <div className="flex justify-between"><dt>Answered</dt><dd className="font-semibold text-emerald-700">{answered}</dd></div>
            <div className="flex justify-between"><dt>Not answered</dt><dd className="font-semibold text-slate-700">{unanswered}</dd></div>
          </dl>
        </aside>
      </div>

      <ConfirmDialog open={confirm} title="Finish practice?" confirmLabel="Check my answers" loading={submitting} onConfirm={finish} onClose={() => !submitting && setConfirm(false)}
        message={unanswered > 0
          ? `You have ${unanswered} unanswered ${unanswered === 1 ? 'question' : 'questions'}. They will count as skipped. Check your answers now?`
          : 'You answered every question. Check your answers now?'} />
      <ConfirmDialog open={quit} danger title="Quit this session?" confirmLabel="Quit" onConfirm={onQuit} onClose={() => setQuit(false)}
        message="Your answers so far will be lost. Practice sessions are not saved." />
    </div>
  )
}
