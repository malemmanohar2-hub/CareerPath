import { useEffect, useRef } from 'react'
import { ArrowDown, ArrowUp, Check, ChevronDown, Circle, Plus, Trash2 } from 'lucide-react'
import { LIMITS, getIn } from '../../utils/resumeDraft'
import ImproveButton from './ImproveButton'
import { useEditor } from './editorContext'

/** Shared plumbing for the resume editor sections: collapsible cards, move/remove controls, the bullets editor. */

/** Row-level buttons: move up, move down, remove. They are real buttons, so the whole editor works from the keyboard. */
export function ItemControls({ listId, itemKey, index, count, noun, onMove, onRemove }) {
  const n = index + 1
  const base = 'inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors disabled:cursor-not-allowed disabled:opacity-35'
  const neutral = `${base} hover:bg-slate-100 hover:text-navy-800 disabled:hover:bg-transparent`
  const danger = `${base} hover:bg-red-50 hover:text-red-600`
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <button type="button" className={neutral} data-move={`${listId}:${itemKey}:up`} disabled={index === 0} onClick={() => onMove(-1)} aria-label={`Move ${noun} ${n} up`}>
        <ArrowUp className="h-4 w-4" aria-hidden />
      </button>
      <button type="button" className={neutral} data-move={`${listId}:${itemKey}:down`} disabled={index === count - 1} onClick={() => onMove(1)} aria-label={`Move ${noun} ${n} down`}>
        <ArrowDown className="h-4 w-4" aria-hidden />
      </button>
      <button type="button" className={danger} onClick={onRemove} aria-label={`Remove ${noun} ${n}`}>
        <Trash2 className="h-4 w-4" aria-hidden />
      </button>
    </div>
  )
}

/** After a row moves, put keyboard focus back on the button that moved it (or its twin when the row reached an end). */
export function useMoveFocus() {
  const request = useRef(null)
  useEffect(() => {
    const r = request.current
    if (!r) return
    request.current = null
    const find = (dir) => document.querySelector(`[data-move="${r.listId}:${r.key}:${dir}"]`)
    let el = find(r.dir)
    if (!el || el.disabled) el = find(r.dir === 'up' ? 'down' : 'up')
    el?.focus()
  })
  return (listId, key, delta) => { request.current = { listId, key, dir: delta < 0 ? 'up' : 'down' } }
}

/** A collapsible section with a tick once it is complete. */
export function SectionCard({ id, title, icon: Icon, done, optional, hint, open, onToggle, children }) {
  return (
    <section className="card overflow-hidden" aria-labelledby={`sec-${id}-h`}>
      <h2 id={`sec-${id}-h`} className="text-base">
        <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={`sec-${id}-body`}
          className="flex w-full items-center gap-3 px-5 py-4 text-left transition-colors hover:bg-slate-50 focus-visible:ring-inset">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700"><Icon className="h-[18px] w-[18px]" aria-hidden /></span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2 font-semibold text-navy-900">
              {title}
              {optional && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">Optional</span>}
            </span>
            {hint && <span className="mt-0.5 block text-xs font-normal text-slate-500">{hint}</span>}
          </span>
          {done
            ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><Check className="h-4 w-4" aria-hidden /><span className="sr-only">Section complete</span><span aria-hidden className="hidden sm:inline">Done</span></span>
            : <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400"><Circle className="h-4 w-4" aria-hidden /><span className="sr-only">Section incomplete</span></span>}
          <ChevronDown className={`h-5 w-5 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
        </button>
      </h2>
      <div id={`sec-${id}-body`} hidden={!open} className="border-t border-slate-100 px-5 pb-5 pt-4">{children}</div>
    </section>
  )
}

/** The add button of a list, which says why it is disabled when the list is full. */
export function AddButton({ children, disabled, full, onClick }) {
  return (
    <div className="mt-3">
      <button type="button" onClick={onClick} disabled={disabled}
        className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-3.5 py-2 text-sm font-semibold text-navy-700 transition-colors hover:border-sky-400 hover:bg-sky-50 hover:text-sky-700 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-slate-300 disabled:hover:bg-transparent">
        <Plus className="h-4 w-4" aria-hidden /> {children}
      </button>
      {disabled && full && <span className="ml-3 text-xs text-slate-500">{full}</span>}
    </div>
  )
}

/** One row of a list (education entry, project...): a header with its number and the move/remove controls, then the fields. */
export function ItemCard({ listId, itemKey, index, count, noun, title, onMove, onRemove, children }) {
  return (
    <li className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
      <div role="group" aria-label={`${noun} ${index + 1}`}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="min-w-0 truncate text-sm font-semibold text-navy-800"><span className="text-slate-400">{noun} {index + 1}</span>{title ? <span> &middot; {title}</span> : null}</p>
          <ItemControls listId={listId} itemKey={itemKey} index={index} count={count} noun={noun.toLowerCase()} onMove={onMove} onRemove={onRemove} />
        </div>
        {children}
      </div>
    </li>
  )
}

/**
 * Bullet points of one entry: add, edit (300 characters each, counter shown), move, remove, at most 8,
 * and an Improve button on each bullet. `path` points at the bullets array inside the draft.
 */
export function BulletsEditor({ path, kind, context, noun = 'bullet', placeholder }) {
  const { draft, set, add, remove, move } = useEditor()
  const bullets = getIn(draft, path) || []
  const listId = path.join('.')
  const full = bullets.length >= LIMITS.bullets
  return (
    <div className="mt-3">
      <p className="field-label !mb-1">Bullet points <span className="font-normal text-slate-500">(start with an action verb, add numbers where you can)</span></p>
      {bullets.length === 0 && <p className="mb-2 text-xs text-slate-500">No bullets yet. Two or three strong ones make a big difference.</p>}
      <ul className="space-y-2.5">
        {bullets.map((b, i) => (
          <li key={i} className="rounded-xl border border-slate-200 bg-white p-2.5">
            <div className="flex items-start gap-2">
              <textarea rows={2} maxLength={LIMITS.bulletChars} value={b} placeholder={placeholder || 'Built ... that ... resulting in ...'}
                aria-label={`${noun} ${i + 1} text`} onChange={(e) => set([...path, i], e.target.value)} className="field-input min-h-[2.75rem] min-w-0 flex-1 resize-y" />
              <ItemControls listId={listId} itemKey={i} index={i} count={bullets.length} noun={noun} onMove={(d) => move(path, i, d, i + d)} onRemove={() => remove(path, i)} />
            </div>
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
              <ImproveButton kind={kind} context={context} text={b} maxChars={LIMITS.bulletChars} label={`${noun} ${i + 1}`} onApply={(t) => set([...path, i], t)} />
              <span className={`text-[11px] tabular-nums ${b.length >= LIMITS.bulletChars ? 'text-red-600' : 'text-slate-400'}`} aria-label={`${b.length} of ${LIMITS.bulletChars} characters`}>{b.length}/{LIMITS.bulletChars}</span>
            </div>
          </li>
        ))}
      </ul>
      <AddButton onClick={() => add(path)} disabled={full} full={`At most ${LIMITS.bullets} bullets.`}>Add bullet</AddButton>
    </div>
  )
}
