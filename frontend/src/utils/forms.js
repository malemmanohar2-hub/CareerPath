/** Copies backend field errors ({field, message}) onto react-hook-form fields. Returns true if any were applied. */
export function applyFieldErrors(setError, fieldErrors = [], knownFields = []) {
  let applied = false
  fieldErrors.forEach(({ field, message }) => {
    if (!knownFields.length || knownFields.includes(field)) {
      setError(field, { type: 'server', message })
      applied = true
    }
  })
  return applied
}

export const EMAIL_PATTERN = {
  value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  message: 'Enter a valid email address',
}

export const PHONE_PATTERN = {
  value: /^[+]?[0-9 ()-]{7,20}$/,
  message: 'Enter a valid phone number',
}

export const NO_HTML = {
  value: /^[^<>]*$/,
  message: 'Must not contain < or >',
}
