import { useState } from 'react'
import { CheckCircle2, CircleDashed, Lightbulb, RotateCcw, Target, Timer, XCircle } from 'lucide-react'
import Badge from './Badge'
import Button from './Button'
import Confetti from './Confetti'
import PromptText from './PromptText'
import ScoreRing from './ScoreRing'
import { CELEBRATE_AT, filterReview, formatElapsed, optionState, reviewCounts, weakTopics } from '../utils/practice'

const FILTERS = [['all', 'All'], ['wrong', 'Wrong only'], ['skipped', 'Skipped']]

const OPTION_STYLE = {
  'correct-picked': { box: 'border-emerald-400 bg-emerald-50 text-emerald-900', icon: CheckCircle2, iconCls: 'text-emerald-600', note: 'Correct, your answer' },
  'correct-missed': { box: 'border-emerald-300 bg-emerald-50 text-emerald-900', icon: CheckCircle2, iconCls: 'text-emerald-600', note: 'Correct answer' },
  'wrong-picked': { box: 'border-red-300 bg-red-50 text-red-900', icon: XCircle, iconCls: 'text-red-600', note: 'Your answer, wrong' },
  plain: { box: 'border-slate-200 bg-white text-slate-700', icon: null, iconCls: '', note: null },
}

const toneFor = (p) => (p >= 80 ? 'bg-emerald-500' : p >= 50 ? 'bg-sky-500' : 'bg-amber-500')
const headline = (p) => (p >= 80 ? 'Excellent work!' : p >= 50 ? 'Good effort, keep going.' : 'Room to grow. Review below and try again.')

function TopicBars({ byTopic }) {
  if (!byTopic?.length) return null
  return (
    <section className="card p-5 sm:p-6" aria-labelledby="by-topic-h">
      <h2 id="by-topic-h" className="text-base font-semibold">By topic</h2>
      <ul className="mt-4 space-y-3.5">
        {byTopic.map((t) => {
          const pct = Math.round(Number(t.percent) || 0)
          return (
            <li key={t.topic}>
              <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0 truncate font-medium text-slate-700">{t.topic}</span>
                <span className="shrink-0 text-xs text-slate-500"><span className="font-semibold text-navy-900">{pct}%</span> &middot; {t.score}/{t.max} marks</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-slate-100" role="meter" aria-label={`${t.topic} score`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                <div className={`h-full rounded-full transition-all duration-700 ${toneFor(pct)}`} style={{ width: `${pct}%` }} />
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function ReviewItem({ item, number }) {
  const status = item.skipped ? { tone: 'neutral', label: 'Skipped', icon: CircleDashed } : item.correct ? { tone: 'success', label: 'Correct', icon: CheckCircle2 } : { tone: 'danger', label: 'Wrong', icon: XCircle }
  const StatusIcon = status.icon
  return (
    <li>
      <article className="card p-5 sm:p-6" aria-label={`Question ${number}, ${status.label.toLowerCase()}`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-navy-900">Question {number}</span>
          <Badge tone={status.tone}><StatusIcon className="mr-1 h-3 w-3" aria-hidden /> {status.label}</Badge>
          <Badge tone="info">{item.topic}</Badge>
          <span className="ml-auto text-xs font-medium text-slate-500">{item.awarded}/{item.marks} marks</span>
        </div>
        <PromptText prompt={item.prompt} className="mt-3 text-sm leading-relaxed text-navy-900" />
        <ul className="mt-4 space-y-2" aria-label="Options">
          {item.options.map((o, i) => {
            const s = OPTION_STYLE[optionState(o)]
            const Icon = s.icon
            return (
              <li key={`${i}-${o.label}`} className={`flex items-start gap-2.5 rounded-xl border p-3 text-sm ${s.box}`}>
                {Icon ? <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${s.iconCls}`} aria-hidden /> : <span className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
                <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{o.label}</span>
                {s.note && <span className="shrink-0 text-xs font-semibold">{s.note}</span>}
              </li>
            )
          })}
        </ul>
        {item.explanation && (
          <div className="mt-4 rounded-xl border border-sky-200 bg-sky-50 p-3.5 text-sm text-sky-900">
            <p className="flex items-center gap-1.5 font-semibold"><Lightbulb className="h-4 w-4" aria-hidden /> Explanation</p>
            <p className="mt-1 whitespace-pre-wrap">{item.explanation}</p>
          </div>
        )}
      </article>
    </li>
  )
}

/** Score, per-topic bars and a reviewable list of every question. */
export default function PracticeResults({ result, elapsedMs, onAgain, onRetryWeak }) {
  const [filter, setFilter] = useState('all')
  const [burst, setBurst] = useState(() => Number(result.percent) >= CELEBRATE_AT)
  const pct = Math.round(Number(result.percent) || 0)
  const items = result.items || []
  const counts = reviewCounts(items)
  const shown = filterReview(items, filter)
  const weak = weakTopics(result.byTopic)

  return (
    <div className="space-y-6">
      {burst && <Confetti onDone={() => setBurst(false)} />}

      <section className="card relative overflow-hidden p-6 sm:p-8" aria-labelledby="result-h">
        <div className="pointer-events-none absolute -right-20 -top-20 h-60 w-60 rounded-full bg-sky-100/70 blur-3xl" aria-hidden />
        <div className="relative flex flex-wrap items-center gap-8">
          <ScoreRing value={pct} label="Practice score" caption="score" />
          <div className="min-w-[14rem] flex-1">
            <h2 id="result-h" className="text-xl font-bold">{headline(pct)}</h2>
            <dl className="mt-4 grid grid-cols-3 gap-4 text-center sm:max-w-md">
              {[['Correct', result.correctCount], ['Answered', result.answered], ['Total', result.total]].map(([label, n]) => (
                <div key={label} className="rounded-xl bg-slate-50 p-3"><dt className="text-xs text-slate-500">{label}</dt><dd className="text-2xl font-extrabold tabular-nums text-navy-900">{n}</dd></div>
              ))}
            </dl>
            <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
              <span>{result.score} of {result.max} marks</span>
              {elapsedMs != null && <span className="inline-flex items-center gap-1"><Timer className="h-4 w-4 text-sky-600" aria-hidden /> {formatElapsed(elapsedMs)}</span>}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button onClick={onAgain}><RotateCcw className="h-4 w-4" aria-hidden /> Practice again</Button>
              {weak.length > 0 && <Button variant="secondary" onClick={() => onRetryWeak(weak)}><Target className="h-4 w-4" aria-hidden /> Retry weak topics</Button>}
            </div>
            {weak.length > 0 && <p className="mt-2 text-xs text-slate-500">Weakest: {weak.join(', ')}</p>}
          </div>
        </div>
      </section>

      <TopicBars byTopic={result.byTopic} />

      <section aria-labelledby="review-h">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="review-h" className="text-base font-semibold">Review your answers</h2>
          <div role="group" aria-label="Filter the review" className="inline-flex gap-1 rounded-xl bg-slate-100 p-1">
            {FILTERS.map(([value, label]) => (
              <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}
                className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors ${filter === value ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500 hover:text-navy-800'}`}>
                {label} <span className="text-xs font-medium text-slate-400">{counts[value]}</span>
              </button>
            ))}
          </div>
        </div>
        {shown.length === 0
          ? <p className="card p-6 text-center text-sm text-slate-500">{filter === 'wrong' ? 'No wrong answers. Brilliant!' : 'Nothing was skipped.'}</p>
          : <ol className="space-y-4">{shown.map((it) => <ReviewItem key={it.questionId} item={it} number={items.indexOf(it) + 1} />)}</ol>}
      </section>
    </div>
  )
}
