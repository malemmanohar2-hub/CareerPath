import { useState } from 'react'
import { CheckCircle2, ChevronDown, Lightbulb, Sparkles, TriangleAlert } from 'lucide-react'
import Badge from '../Badge'
import ScoreRing from '../ScoreRing'

/** Strengths (green) and improvements (amber) as two lists. Used for the live feedback and again in the results review. */
export function FeedbackLists({ strengths = [], improvements = [], idPrefix }) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <section aria-labelledby={`${idPrefix}-good`} className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
        <h3 id={`${idPrefix}-good`} className="flex items-center gap-2 text-sm font-semibold text-emerald-900"><CheckCircle2 className="h-4 w-4" aria-hidden /> What worked</h3>
        {strengths.length === 0 ? <p className="mt-2 text-sm text-emerald-900">Nothing stood out yet. The improvement tips will help.</p> : (
          <ul className="mt-2 space-y-2 text-sm text-emerald-900">
            {strengths.map((s) => <li key={s} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" aria-hidden />{s}</li>)}
          </ul>
        )}
      </section>
      <section aria-labelledby={`${idPrefix}-fix`} className="rounded-xl border border-amber-200 bg-amber-50 p-4">
        <h3 id={`${idPrefix}-fix`} className="flex items-center gap-2 text-sm font-semibold text-amber-900"><TriangleAlert className="h-4 w-4" aria-hidden /> To improve</h3>
        {improvements.length === 0 ? <p className="mt-2 text-sm text-amber-900">Nothing to fix. Great answer.</p> : (
          <ul className="mt-2 space-y-2 text-sm text-amber-900">
            {improvements.map((s) => <li key={s} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-600" aria-hidden />{s}</li>)}
          </ul>
        )}
      </section>
    </div>
  )
}

/** "Show a model answer": collapsed by default, so students try first. The text is rendered as plain text. */
export function ModelAnswer({ text, id }) {
  const [open, setOpen] = useState(false)
  if (!text) return null
  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={id}
        className="flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left text-sm font-semibold text-navy-900 hover:bg-slate-50">
        <span className="flex items-center gap-2"><Lightbulb className="h-4 w-4 text-amber-500" aria-hidden /> {open ? 'Hide the model answer' : 'Show a model answer'}</span>
        <ChevronDown className={`h-4 w-4 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {open && <p id={id} className="whitespace-pre-wrap border-t border-slate-100 px-4 py-3 text-sm leading-relaxed text-slate-700">{text}</p>}
    </div>
  )
}

/** The instant feedback after an answer: score ring (0-10), strengths, improvements and the optional model answer. */
export default function FeedbackCard({ feedback, index }) {
  const score = Math.max(0, Math.min(10, Number(feedback.score) || 0))
  const verdict = score >= 8 ? 'Strong answer' : score >= 5 ? 'Decent answer, room to grow' : 'Needs more work'
  return (
    <section className="card animate-pop-in p-5 sm:p-6" aria-labelledby={`fb-${index}`}>
      <div className="flex flex-wrap items-center gap-5">
        <ScoreRing value={score} max={10} unit="/10" size={116} stroke={11} label="Score for this answer" />
        <div className="min-w-[12rem] flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id={`fb-${index}`} className="text-lg font-semibold">{verdict}</h2>
            {feedback.mode === 'AI'
              ? <span title="Feedback written by AI"><Badge tone="success"><Sparkles className="mr-1 h-3 w-3" aria-hidden /> AI feedback</Badge></span>
              : <span title="Feedback from the built-in checklist"><Badge tone="neutral">Basic feedback</Badge></span>}
          </div>
          <p className="mt-1 text-sm text-slate-500">Read the notes below, then move on or revise your answer to try for a higher score.</p>
        </div>
      </div>
      <div className="mt-5 space-y-4">
        <FeedbackLists strengths={feedback.strengths} improvements={feedback.improvements} idPrefix={`fb-${index}`} />
        <ModelAnswer text={feedback.sampleAnswer} id={`model-${index}`} />
      </div>
    </section>
  )
}
