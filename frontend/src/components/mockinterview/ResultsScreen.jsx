import { useState } from 'react'
import { ChevronDown, History, ListChecks, RotateCcw, Sparkles, Target } from 'lucide-react'
import Badge from '../Badge'
import Button from '../Button'
import Confetti from '../Confetti'
import ProgressBar from '../ProgressBar'
import ScoreRing from '../ScoreRing'
import { FeedbackLists, ModelAnswer } from './FeedbackCard'
import { CELEBRATE_AT, categoryLabel, gradeInfo, scoreTone } from '../../utils/mockInterview'

function Review({ question, answer, open, onToggle }) {
  const id = `review-${question.index}`
  return (
    <li className="rounded-xl border border-slate-200 bg-white">
      <h3 className="!text-base">
        <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={id}
          className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left hover:bg-slate-50">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">{question.index + 1}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-navy-900">{question.text}</span>
            <span className="block text-xs text-slate-500">{categoryLabel(question.category)}</span>
          </span>
          {answer ? <Badge tone={scoreTone(answer.score * 10)}>{answer.score}/10</Badge> : <Badge tone="neutral">Not answered</Badge>}
          <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
        </button>
      </h3>
      {open && (
        <div id={id} className="space-y-4 border-t border-slate-100 px-4 py-4">
          {answer ? (
            <>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Your answer</p>
                <p className="mt-1 whitespace-pre-wrap break-words rounded-xl bg-slate-50 px-4 py-3 text-sm leading-relaxed text-slate-700">{answer.answer}</p>
              </div>
              <FeedbackLists strengths={answer.strengths} improvements={answer.improvements} idPrefix={id} />
              <ModelAnswer text={answer.sampleAnswer} id={`${id}-model`} />
            </>
          ) : (
            <p className="text-sm text-slate-600">You skipped this question, so it counted as 0. {question.tip}</p>
          )}
        </div>
      )}
    </li>
  )
}

/** The end-of-interview report: overall ring and grade, summary, category bars, top tips and a review of every question. */
export default function ResultsScreen({ result, questions, answers, onAgain, onBack }) {
  const grade = gradeInfo(result.grade)
  const [burst, setBurst] = useState(result.overallScore >= CELEBRATE_AT)
  const [openIndex, setOpenIndex] = useState(null)

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <section className="card relative overflow-hidden p-6 sm:p-8" aria-labelledby="result-h">
        <div className="pointer-events-none absolute -right-16 -top-16 h-52 w-52 rounded-full bg-sky-100/70 blur-2xl" aria-hidden />
        <div className="relative flex flex-wrap items-center gap-6 sm:gap-8">
          <ScoreRing value={result.overallScore} size={170} label="Overall interview score" caption="Overall" />
          <div className="min-w-[14rem] flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="result-h" className="text-2xl font-extrabold tracking-tight">Interview complete</h2>
              <Badge tone={grade.tone}>{grade.label}</Badge>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{result.summary}</p>
            <p className="mt-2 text-xs text-slate-500">{result.answered} of {result.total} questions answered</p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="card p-5 sm:p-6" aria-labelledby="cats-h">
          <h2 id="cats-h" className="flex items-center gap-2 text-base font-semibold"><Target className="h-4 w-4 text-sky-600" aria-hidden /> By category</h2>
          <div className="mt-4 space-y-4">
            {result.categoryScores.map((c) => <ProgressBar key={c.category} label={categoryLabel(c.category)} value={c.score} />)}
          </div>
        </section>
        <section className="card p-5 sm:p-6" aria-labelledby="tips-h">
          <h2 id="tips-h" className="flex items-center gap-2 text-base font-semibold"><Sparkles className="h-4 w-4 text-amber-500" aria-hidden /> Top tips for next time</h2>
          <ol className="mt-4 space-y-3 text-sm text-slate-700">
            {result.topTips.map((t, i) => (
              <li key={t} className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xs font-bold text-amber-800" aria-hidden>{i + 1}</span>
                <span>{t}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <section className="card p-5 sm:p-6" aria-labelledby="review-h">
        <h2 id="review-h" className="flex items-center gap-2 text-base font-semibold"><ListChecks className="h-4 w-4 text-sky-600" aria-hidden /> Question by question</h2>
        <ul className="mt-4 space-y-2">
          {questions.map((q) => (
            <Review key={q.index} question={q} answer={answers[q.index]} open={openIndex === q.index}
              onToggle={() => setOpenIndex((i) => (i === q.index ? null : q.index))} />
          ))}
        </ul>
      </section>

      <div className="flex flex-wrap gap-3">
        <Button onClick={onAgain}><RotateCcw className="h-4 w-4" aria-hidden /> Practise again</Button>
        <Button variant="secondary" onClick={onBack}><History className="h-4 w-4" aria-hidden /> Back to history</Button>
      </div>
      {burst && <Confetti onDone={() => setBurst(false)} />}
    </div>
  )
}
