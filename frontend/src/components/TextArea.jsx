import { forwardRef, useId } from 'react'

const TextArea = forwardRef(function TextArea({ label, error, hint, rows = 3, className = '', ...rest }, ref) {
  const id = useId()
  return (
    <div className={className}>
      <label htmlFor={id} className="field-label">{label}</label>
      <textarea
        id={id}
        ref={ref}
        rows={rows}
        aria-invalid={error ? 'true' : 'false'}
        aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
        className="field-input resize-y"
        {...rest}
      />
      {error ? <p id={`${id}-err`} role="alert" className="field-error">{error}</p>
        : hint ? <p id={`${id}-hint`} className="mt-1.5 text-xs text-slate-500">{hint}</p> : null}
    </div>
  )
})

export default TextArea
