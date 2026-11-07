import { forwardRef, useId, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'

/** Label + input + error, wired for react-hook-form via {...register('name')}. type="password" gets a visibility toggle. */
const TextField = forwardRef(function TextField(
  { label, error, hint, type = 'text', className = '', ...rest }, ref) {
  const id = useId()
  const [shown, setShown] = useState(false)
  const isPassword = type === 'password'

  return (
    <div className={className}>
      <label htmlFor={id} className="field-label">{label}</label>
      <div className="relative">
        <input
          id={id}
          ref={ref}
          type={isPassword && shown ? 'text' : type}
          aria-invalid={error ? 'true' : 'false'}
          aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
          className={`field-input ${isPassword ? 'pr-11' : ''}`}
          {...rest}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShown((s) => !s)}
            aria-label={shown ? 'Hide password' : 'Show password'}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-500 hover:text-navy-700"
          >
            {shown ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        )}
      </div>
      {error ? <p id={`${id}-err`} role="alert" className="field-error">{error}</p>
        : hint ? <p id={`${id}-hint`} className="mt-1.5 text-xs text-slate-500">{hint}</p> : null}
    </div>
  )
})

export default TextField
