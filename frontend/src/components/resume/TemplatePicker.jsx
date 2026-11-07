import { TEMPLATES } from '../../utils/resumeDraft'

/** A tiny drawing of each design, so the choice is visible before it is made. */
function Thumb({ id }) {
  const bar = 'rounded-sm bg-slate-300'
  return (
    <span className="relative block h-14 w-10 shrink-0 overflow-hidden rounded-[3px] border border-slate-300 bg-white p-1 shadow-sm" aria-hidden>
      {id === 'modern' && <span className="absolute inset-x-0 top-0 h-3.5 bg-navy-800" />}
      <span className={`relative block ${id === 'modern' ? 'mt-3' : ''}`}>
        <span className={`mx-auto block h-1 ${id === 'classic' ? 'w-6' : id === 'compact' ? 'w-5' : 'w-0'} rounded-sm bg-navy-700`} />
        {id === 'classic' && <span className="mt-0.5 block h-px w-full bg-navy-700" />}
        {[0, 1, 2, 3].map((i) => <span key={i} className={`mt-[3px] block h-[2px] ${bar} ${i % 2 ? 'w-4/5' : 'w-full'}`} />)}
        {id === 'compact' && [4, 5, 6].map((i) => <span key={i} className={`mt-[2px] block h-[2px] ${bar}`} />)}
        {id === 'modern' && <span className="mt-1 flex gap-0.5"><span className="h-1.5 w-2 rounded-full bg-sky-300" /><span className="h-1.5 w-2 rounded-full bg-sky-300" /></span>}
      </span>
    </span>
  )
}

/** Classic / Modern / Compact as real radio buttons: arrow keys move between them, the selected one is announced. */
export default function TemplatePicker({ value, onChange }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Template</legend>
      <div className="flex flex-wrap gap-2">
        {TEMPLATES.map((t) => (
          <label key={t.id} className="cursor-pointer">
            <input type="radio" name="resume-template" value={t.id} checked={value === t.id} onChange={() => onChange(t.id)} className="peer sr-only" />
            <span className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 transition-colors hover:border-slate-300 peer-checked:border-sky-500 peer-checked:bg-sky-50 peer-checked:ring-1 peer-checked:ring-sky-500 peer-focus-visible:ring-2 peer-focus-visible:ring-sky-500 peer-focus-visible:ring-offset-2">
              <Thumb id={t.id} />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-navy-900">{t.label}</span>
                <span className="hidden max-w-[10rem] text-[11px] leading-tight text-slate-500 xl:block">{t.blurb}</span>
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
