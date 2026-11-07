/**
 * An on/off switch (role="switch"). Name it with `labelledBy` (the id of visible text) or `label`.
 * The on/off word is shown next to it so the state never depends on colour alone.
 */
export default function Switch({ checked, onChange, disabled = false, labelledBy, describedBy, label, id }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-2">
      <button
        type="button"
        id={id}
        role="switch"
        aria-checked={!!checked}
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        aria-label={labelledBy ? undefined : label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${checked ? 'bg-emerald-500' : 'bg-slate-300'}`}
      >
        <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`} aria-hidden="true" />
      </button>
      <span className="w-6 text-xs font-medium text-slate-600" aria-hidden="true">{checked ? 'On' : 'Off'}</span>
    </span>
  )
}
