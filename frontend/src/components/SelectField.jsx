import { forwardRef, useId } from 'react'

const SelectField = forwardRef(function SelectField({ label, error, options, placeholder, className = '', ...rest }, ref) {
  const id = useId()
  return (
    <div className={className}>
      <label htmlFor={id} className="field-label">{label}</label>
      <select
        id={id}
        ref={ref}
        aria-invalid={error ? 'true' : 'false'}
        aria-describedby={error ? `${id}-err` : undefined}
        className="field-input"
        {...rest}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((o) => {
          const opt = typeof o === 'string' ? { value: o, label: o } : o
          return <option key={opt.value} value={opt.value}>{opt.label}</option>
        })}
      </select>
      {error && <p id={`${id}-err`} role="alert" className="field-error">{error}</p>}
    </div>
  )
})

export default SelectField
