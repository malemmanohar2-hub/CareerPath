/** Pure helpers for the placement certificate pages (docs/API_ADVANCED.md section 4). */

/** Codes are random URL-safe strings. Anything else cannot be a real certificate, so it is not even looked up. */
export const isPlausibleCode = (code) => /^[A-Za-z0-9_-]{4,64}$/.test(String(code || ''))

export const verifyPath = (code) => `/verify/${encodeURIComponent(code)}`
export const certificatePath = (code) => `/certificate/${encodeURIComponent(code)}`

/** The address printed on the certificate and copied by "Copy link": always the public verification page of this site. */
export const verifyUrl = (code, origin = globalThis.location?.origin || '') => `${origin}${verifyPath(code)}`

/** 'invalid' (404, unknown or malformed code) | 'rateLimited' (429) | 'offline' (no answer at all) | 'error' (anything else). */
export function lookupFailure(error) {
  const status = error?.response?.status
  if (status === 404 || status === 400) return 'invalid'
  if (status === 429) return 'rateLimited'
  if (!error?.response) return 'offline'
  return 'error'
}

export const FAILURE_COPY = {
  invalid: { title: 'This certificate could not be verified', text: 'The code does not match any certificate issued through CampusHire. Check the link or the code printed on the certificate and try again.' },
  rateLimited: { title: 'Too many lookups', text: 'Please wait a minute and try again. This limit protects certificate holders from automated guessing.' },
  offline: { title: 'We could not reach CampusHire', text: 'Check your internet connection and try again.' },
  error: { title: 'Something went wrong', text: 'We could not check this certificate right now. Please try again in a moment.' },
}

/** "Backend Engineer at Nimbus Labs". */
export const roleAtCompany = (c) => [c?.role, c?.company].filter(Boolean).join(' at ')

/** "Department of IT, Demo Institute": whichever parts exist. */
export const studiesAt = (c) => [c?.department, c?.college].filter(Boolean).join(', ')
