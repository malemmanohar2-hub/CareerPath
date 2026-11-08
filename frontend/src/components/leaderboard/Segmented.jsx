import { useRef } from 'react'

/**
 * A segmented control that is a real radio group: one tab stop, arrow keys (and Home / End) move and select, the selected option is
 * announced as checked. Used for the scope and period choices.
 */
export default function Segmented({ label, options, value, onChange, disabled = false }) {
  const refs = useRef([])
  const last = options.length - 1

  const onKeyDown = (e, i) => {
    const target = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: last }[e.key]
    if (target === undefined) return
    e.preventDefault()
    const next = (target + options.length) % options.length
    onChange(options[next].value)
    refs.current[next]?.focus()
  }

  return (
    <div role="radiogroup" aria-label={label} className="inline-flex max-w-full rounded-xl bg-slate-100 p-1">
      {options.map((o, i) => {
        const checked = o.value === value
        return (
          <button
            key={o.value}
            ref={(el) => { refs.current[i] = el }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 motion-reduce:transition-none ${
              checked ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500 hover:text-navy-800'}`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
