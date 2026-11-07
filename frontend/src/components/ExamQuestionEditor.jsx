import { ArrowDown, ArrowUp, Copy, Plus, Trash2, X } from 'lucide-react'
import Button from './Button'
import PromptText, { parsePrompt } from './PromptText'
import { LIMITS, TOPIC_SUGGESTIONS } from '../utils/recruiterExams'

/**
 * One question of the exam builder. Fully controlled: every change goes up through onChange(patch).
 * `errors` is { topic?, prompt?, marks?, options?, labels: { [optionKey]: message } }.
 */
export default function ExamQuestionEditor({ q, index, total, errors = {}, disabled, onChange, onMove, onDuplicate, onDelete }) {
  const idBase = `q-${q.key}`
  const single = q.kind === 'SINGLE'
  const labelErrors = errors.labels || {}
  const hasCode = parsePrompt(q.prompt).some((p) => p.type === 'code')

  const setKind = (kind) => {
    if (kind === q.kind) return
    // Going back to a single answer keeps only the first correct option.
    let seen = false
    const options = kind === 'SINGLE' ? q.options.map((o) => { const keep = o.correct && !seen; if (o.correct) seen = true; return { ...o, correct: keep } }) : q.options
    onChange({ kind, options })
  }
  const setOption = (key, patch) => onChange({ options: q.options.map((o) => (o.key === key ? { ...o, ...patch } : o)) })
  const markCorrect = (key, checked) => onChange({
    options: q.options.map((o) => (single ? { ...o, correct: o.key === key } : o.key === key ? { ...o, correct: checked } : o)),
  })
  const removeOption = (key) => onChange({ options: q.options.filter((o) => o.key !== key) })
  const addOption = () => onChange({ options: [...q.options, { key: `${q.key}-o${Date.now()}${q.options.length}`, label: '', correct: false }] })

  return (
    <section className="card p-5" aria-label={`Question ${index + 1}`} id={idBase}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-sky-100 to-navy-100 text-sm font-bold text-navy-700">{index + 1}</span>
          <div role="group" aria-label={`Answer type of question ${index + 1}`} className="inline-flex rounded-xl bg-slate-100 p-1">
            {[['SINGLE', 'Single answer'], ['MULTIPLE', 'Multiple answers']].map(([value, label]) => (
              <button key={value} type="button" disabled={disabled} aria-pressed={q.kind === value} onClick={() => setKind(value)}
                className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${q.kind === value ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500 hover:text-navy-800'}`}>{label}</button>
            ))}
          </div>
        </div>
        {!disabled && (
          <div className="flex items-center gap-1">
            <Button type="button" variant="ghost" className="!p-2" disabled={index === 0} onClick={() => onMove(-1)} aria-label={`Move question ${index + 1} up`}><ArrowUp className="h-4 w-4" aria-hidden /></Button>
            <Button type="button" variant="ghost" className="!p-2" disabled={index === total - 1} onClick={() => onMove(1)} aria-label={`Move question ${index + 1} down`}><ArrowDown className="h-4 w-4" aria-hidden /></Button>
            <Button type="button" variant="ghost" className="!p-2" onClick={onDuplicate} aria-label={`Duplicate question ${index + 1}`}><Copy className="h-4 w-4" aria-hidden /></Button>
            <Button type="button" variant="ghost" className="!p-2 !text-red-600" onClick={onDelete} aria-label={`Delete question ${index + 1}`}><Trash2 className="h-4 w-4" aria-hidden /></Button>
          </div>
        )}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-[1fr_7rem]">
        <div>
          <label htmlFor={`${idBase}-topic`} className="field-label">Topic</label>
          <input id={`${idBase}-topic`} className="field-input" list={`${idBase}-topics`} value={q.topic} maxLength={LIMITS.topic} disabled={disabled}
            aria-invalid={errors.topic ? 'true' : 'false'} onChange={(e) => onChange({ topic: e.target.value })} />
          <datalist id={`${idBase}-topics`}>{TOPIC_SUGGESTIONS.map((t) => <option key={t} value={t} />)}</datalist>
          {errors.topic && <p role="alert" className="field-error">{errors.topic}</p>}
        </div>
        <div>
          <label htmlFor={`${idBase}-marks`} className="field-label">Marks</label>
          <input id={`${idBase}-marks`} type="number" inputMode="numeric" min={LIMITS.marks[0]} max={LIMITS.marks[1]} className="field-input" value={q.marks} disabled={disabled}
            aria-invalid={errors.marks ? 'true' : 'false'} onChange={(e) => onChange({ marks: e.target.value })} />
          {errors.marks && <p role="alert" className="field-error">{errors.marks}</p>}
        </div>
      </div>

      <div className="mt-4">
        <label htmlFor={`${idBase}-prompt`} className="field-label">Question</label>
        <textarea id={`${idBase}-prompt`} rows={3} className="field-input resize-y" value={q.prompt} maxLength={LIMITS.prompt} disabled={disabled}
          aria-invalid={errors.prompt ? 'true' : 'false'} onChange={(e) => onChange({ prompt: e.target.value })} />
        {errors.prompt
          ? <p role="alert" className="field-error">{errors.prompt}</p>
          : <p className="mt-1.5 text-xs text-slate-500">To show code, put it between lines that contain three backticks, for example <code className="rounded bg-slate-100 px-1 font-mono">```python</code></p>}
        {hasCode && (
          <div className="mt-3 rounded-xl border border-dashed border-slate-300 p-3" aria-label={`Preview of question ${index + 1}`} role="group">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Preview</p>
            <div className="text-sm text-slate-700"><PromptText prompt={q.prompt} /></div>
          </div>
        )}
      </div>

      <fieldset className="mt-4" disabled={disabled}>
        <legend className="field-label">Options <span className="font-normal text-slate-500">({single ? 'select the one correct answer' : 'tick every correct answer'})</span></legend>
        <ul className="space-y-2">
          {q.options.map((o, i) => (
            <li key={o.key}>
              <div className="flex items-center gap-2">
                <input type={single ? 'radio' : 'checkbox'} name={`${idBase}-correct`} checked={o.correct} onChange={(e) => markCorrect(o.key, e.target.checked)}
                  aria-label={`Option ${i + 1} of question ${index + 1} is correct`} className="h-4 w-4 shrink-0 border-slate-300 text-emerald-600" />
                <input className="field-input" value={o.label} maxLength={LIMITS.option} placeholder={`Option ${i + 1}`} aria-label={`Option ${i + 1} text of question ${index + 1}`}
                  aria-invalid={labelErrors[o.key] ? 'true' : 'false'} onChange={(e) => setOption(o.key, { label: e.target.value })} />
                {!disabled && q.options.length > LIMITS.options[0] && (
                  <Button type="button" variant="ghost" className="!p-2" onClick={() => removeOption(o.key)} aria-label={`Remove option ${i + 1} of question ${index + 1}`}><X className="h-4 w-4" aria-hidden /></Button>
                )}
              </div>
              {labelErrors[o.key] && <p role="alert" className="field-error ml-6">{labelErrors[o.key]}</p>}
            </li>
          ))}
        </ul>
        {errors.options && <p role="alert" className="field-error">{errors.options}</p>}
        {!disabled && q.options.length < LIMITS.options[1] && (
          <Button type="button" variant="ghost" className="mt-2 !px-2 !py-1 text-sm" onClick={addOption} aria-label={`Add an option to question ${index + 1}`}><Plus className="h-4 w-4" aria-hidden /> Add option</Button>
        )}
      </fieldset>
    </section>
  )
}
