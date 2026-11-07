import { useEffect, useRef } from 'react'

/**
 * Re-fills a react-hook-form form when the record behind it is replaced (for example by the server's answer after a save).
 *
 * The form must already have been created with `defaultValues` built from the same record, so the first render is correct
 * and nothing is reset on mount. Resetting on mount from an effect runs after the fields are on screen, and anything the
 * user typed in between was silently replaced with the old values.
 *
 * `toValues` must be a stable function (declare it at module level).
 */
export default function useResetOnChange(record, reset, toValues) {
  const applied = useRef(record)
  useEffect(() => {
    if (!record || record === applied.current) return
    applied.current = record
    reset(toValues(record))
  }, [record, reset, toValues])
}
