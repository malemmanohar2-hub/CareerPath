import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Circle, ChevronDown, ChevronUp, Library, Lightbulb, Search } from 'lucide-react'
import Modal from './Modal'
import Badge from './Badge'
import Button from './Button'
import Alert from './Alert'
import PromptText from './PromptText'
import { CardSkeleton } from './Skeleton'
import useQuestionBank from '../hooks/useQuestionBank'
import { filterBank, questionKey, subtopicsOf, topicCounts } from '../utils/questionBank'
import { LIMITS, plural } from '../utils/recruiterExams'

const DIFFICULTY = [{ value: '', label: 'All' }, { value: 'MEDIUM', label: 'Medium' }, { value: 'HARD', label: 'Hard' }]
const NO_FILTER = { topic: '', subtopic: '', difficulty: '', q: '' }
/** A preview this long (or with this many lines) starts collapsed. */
const LONG_PROMPT = 240
const LONG_LINES = 5

// Memoised: with ~180 questions, a keystroke in the search box or a tick should not re-render every card.
const BankCard = memo(function BankCard({ q, checked, added, blocked, onToggle }) {
  const [expanded, setExpanded] = useState(false)
  const [explaining, setExplaining] = useState(false)
  const long = (q.prompt || '').length > LONG_PROMPT || (q.prompt || '').split('\n').length > LONG_LINES
  const disabled = added || (blocked && !checked)

  return (
    <article aria-label={`Bank question ${q.id}`} className={`card p-4 ${checked ? 'border-sky-500 ring-2 ring-sky-200' : ''} ${added ? 'opacity-70' : ''}`}>
      <div className="flex items-start gap-3">
        <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300" checked={checked} disabled={disabled}
          onChange={() => onToggle(q.id)} aria-label={`Select ${q.id}`} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-mono font-semibold text-slate-500">{q.id}</span>
            {q.subtopic && <span className="text-slate-500">{q.subtopic}</span>}
            <Badge tone={q.difficulty === 'HARD' ? 'danger' : 'warning'}>{q.difficulty === 'HARD' ? 'Hard' : 'Medium'}</Badge>
            <Badge tone="neutral">{plural(Number(q.marks) || 0, 'mark')}</Badge>
            {q.kind === 'MULTIPLE' && <Badge tone="info">Select all that apply</Badge>}
            {added && <Badge tone="success">Already added</Badge>}
          </div>

          {/* The fade is a mask, not a white gradient, so it looks right in dark mode too. */}
          <div className={`mt-2 text-sm text-slate-700 ${long && !expanded ? 'max-h-36 overflow-hidden' : ''}`}
            style={long && !expanded ? { WebkitMaskImage: 'linear-gradient(to bottom, #000 65%, transparent)', maskImage: 'linear-gradient(to bottom, #000 65%, transparent)' } : undefined}>
            <PromptText prompt={q.prompt} />
          </div>
          {long && (
            <button type="button" className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline" aria-expanded={expanded}
              aria-label={`${expanded ? 'Show less of' : 'Show more of'} ${q.id}`} onClick={() => setExpanded((v) => !v)}>
              {expanded ? <><ChevronUp className="h-3.5 w-3.5" aria-hidden /> Show less</> : <><ChevronDown className="h-3.5 w-3.5" aria-hidden /> Show more</>}
            </button>
          )}

          <ul className="mt-3 space-y-1.5" aria-label={`Options of ${q.id}`}>
            {(q.options || []).map((o, i) => (
              <li key={i} className={`flex items-start gap-2 text-sm ${o.correct ? 'font-medium text-emerald-700' : 'text-slate-600'}`}>
                {o.correct ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" aria-hidden />}
                <span className="whitespace-pre-wrap break-words">{o.label}</span>
                {o.correct && <span className="sr-only"> (correct answer)</span>}
              </li>
            ))}
          </ul>

          {q.explanation && (
            <div className="mt-2">
              <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-navy-800" aria-expanded={explaining}
                aria-label={`${explaining ? 'Hide' : 'Show'} explanation of ${q.id}`} onClick={() => setExplaining((v) => !v)}>
                <Lightbulb className="h-3.5 w-3.5" aria-hidden /> Explanation
              </button>
              {explaining && <p className="mt-1.5 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">{q.explanation}</p>}
            </div>
          )}
        </div>
      </div>
    </article>
  )
})

/**
 * Pick questions from the built-in bank. `existing` is a Set of question keys (see questionKey) already in the exam,
 * `remaining` is how many more questions the exam can take (the limit is 100). `onAdd(bankQuestions)` gets them in bank order.
 * `onClose` must be a stable function: Modal re-focuses itself whenever it changes.
 */
export default function QuestionBankPicker({ open, existing, remaining, onAdd, onClose }) {
  const { status, bank, error, reload } = useQuestionBank(open)
  const [filters, setFilters] = useState(NO_FILTER)
  const [selected, setSelected] = useState(() => new Set())

  useEffect(() => { if (open) { setFilters(NO_FILTER); setSelected(new Set()) } }, [open])

  const questions = useMemo(() => bank?.questions || [], [bank])
  const topics = useMemo(() => topicCounts(questions), [questions])
  const subtopics = useMemo(() => subtopicsOf(questions, filters.topic), [questions, filters.topic])
  const shown = useMemo(() => filterBank(questions, filters), [questions, filters])
  const isAdded = (q) => existing.has(questionKey(q.prompt, q.options))
  const selectableShown = shown.filter((q) => !isAdded(q))
  const full = selected.size >= remaining

  const setFilter = (patch) => setFilters((f) => ({ ...f, ...patch }))
  const toggle = useCallback((id) => setSelected((s) => {
    const next = new Set(s)
    if (next.has(id)) next.delete(id)
    else if (next.size < remaining) next.add(id)
    return next
  }), [remaining])
  const selectAllShown = () => setSelected((s) => {
    const next = new Set(s)
    for (const q of selectableShown) { if (next.size >= remaining) break; next.add(q.id) }
    return next
  })
  const add = () => {
    const picked = questions.filter((q) => selected.has(q.id))
    onAdd(picked)
  }

  return (
    <Modal open={open} onClose={onClose} title="Add from the question bank" size="xl"
      footer={(
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-500" aria-live="polite">
            {selected.size === 0 ? 'Nothing selected' : `${selected.size} selected`}
            {remaining < LIMITS.questions && ` · room for ${plural(Math.max(remaining, 0), 'more question')}`}
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button onClick={add} disabled={selected.size === 0}>Add {selected.size} selected</Button>
          </div>
        </div>
      )}>
      {status === 'error' && (
        <Alert tone="error" title="Could not load the question bank">
          <p>{error}</p>
          <Button variant="secondary" className="mt-3 !py-1.5" onClick={reload}>Try again</Button>
        </Alert>
      )}

      {(status === 'loading' || status === 'idle') && (
        <div role="status" aria-label="Loading the question bank" className="space-y-3 py-2">
          <CardSkeleton lines={4} /><CardSkeleton lines={4} /><CardSkeleton lines={4} />
        </div>
      )}

      {status === 'ready' && (
        <>
          {/* Filters stay at the top while the list scrolls. */}
          <div className="sticky top-0 z-10 -mx-1 space-y-3 bg-white px-1 pb-3 pt-1">
            <div role="group" aria-label="Topic" className="flex flex-wrap gap-2">
              <button type="button" aria-pressed={filters.topic === ''} onClick={() => setFilter({ topic: '', subtopic: '' })}
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${filters.topic === '' ? 'border-sky-500 bg-sky-50 text-sky-800' : 'border-slate-300 text-slate-600 hover:border-slate-400'}`}>
                All topics ({questions.length})
              </button>
              {topics.map((t) => (
                <button key={t.topic} type="button" aria-pressed={filters.topic === t.topic} onClick={() => setFilter({ topic: t.topic, subtopic: '' })}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold ${filters.topic === t.topic ? 'border-sky-500 bg-sky-50 text-sky-800' : 'border-slate-300 text-slate-600 hover:border-slate-400'}`}>
                  {t.topic} ({t.count})
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_1.2fr]">
              <div>
                <label htmlFor="bank-subtopic" className="sr-only">Subtopic</label>
                <select id="bank-subtopic" className="field-input" value={filters.subtopic} disabled={!filters.topic} onChange={(e) => setFilter({ subtopic: e.target.value })}>
                  <option value="">{filters.topic ? 'All subtopics' : 'Choose a topic for subtopics'}</option>
                  {filters.topic && subtopics.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div role="group" aria-label="Difficulty" className="inline-flex rounded-xl bg-slate-100 p-1">
                {DIFFICULTY.map((d) => (
                  <button key={d.label} type="button" aria-pressed={filters.difficulty === d.value} onClick={() => setFilter({ difficulty: d.value })}
                    className={`rounded-lg px-3 py-1 text-xs font-semibold ${filters.difficulty === d.value ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500 hover:text-navy-800'}`}>{d.label}</button>
                ))}
              </div>
              <div className="relative">
                <label htmlFor="bank-search" className="sr-only">Search questions</label>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
                <input id="bank-search" type="search" className="field-input pl-9" placeholder="Search the question text" value={filters.q} onChange={(e) => setFilter({ q: e.target.value })} />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <p className="text-slate-500" aria-live="polite">{plural(shown.length, 'question')} shown</p>
              <div className="flex gap-2">
                <Button variant="secondary" className="!px-3 !py-1.5" onClick={selectAllShown} disabled={selectableShown.length === 0 || full}>Select all shown ({selectableShown.length})</Button>
                <Button variant="ghost" className="!px-3 !py-1.5" onClick={() => setSelected(new Set())} disabled={selected.size === 0}>Clear</Button>
              </div>
            </div>
            {remaining <= 0 && <Alert tone="warning">This exam already has {LIMITS.questions} questions, the most an exam can have. Remove some to add more.</Alert>}
            {remaining > 0 && full && <Alert tone="info">That is the most this exam can take: {LIMITS.questions} questions in all. Clear a selection to pick a different one.</Alert>}
          </div>

          {shown.length === 0 ? (
            <div className="flex flex-col items-center py-12 text-center">
              <Library className="mb-3 h-8 w-8 text-slate-300" aria-hidden />
              <p className="font-semibold text-slate-700">No questions match</p>
              <p className="mt-1 text-sm text-slate-500">Try another topic, difficulty or search.</p>
              <Button variant="secondary" className="mt-4" onClick={() => setFilters(NO_FILTER)}>Clear filters</Button>
            </div>
          ) : (
            <ul className="space-y-3 pb-2" aria-label="Bank questions">
              {shown.map((q) => (
                <li key={q.id}>
                  <BankCard q={q} checked={selected.has(q.id)} added={isAdded(q)} blocked={full} onToggle={toggle} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Modal>
  )
}
