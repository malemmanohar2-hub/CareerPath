import { parseApiError } from '../services/api'

/** Helpers for downloading .ics files (docs/API_ADVANCED.md section 3). */

export const ICS_TYPE = 'text/calendar;charset=utf-8'

/** A file name that is safe on every system: letters, digits, dots, dashes and underscores only, never empty, always ending in .ics. */
export function safeIcsName(name, fallback = 'campushire-calendar') {
  const base = String(name ?? '')
    .replace(/\.ics$/i, '')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 80)
  return `${base || fallback}.ics`
}

/** campushire-schedule.ics for the whole schedule, campushire-interview-12.ics for one interview. */
export const scheduleFilename = () => 'campushire-schedule.ics'
export const interviewFilename = (id) => safeIcsName(`campushire-interview-${id}`)

/**
 * Hands a Blob to the browser as a file download and releases the object URL afterwards.
 * The URL is revoked on a short timer, because some browsers start the download after the click returns.
 */
export function downloadIcs(blob, filename, { revokeAfterMs = 1000 } = {}) {
  const file = blob instanceof Blob && blob.type.startsWith('text/calendar') ? blob : new Blob([blob], { type: ICS_TYPE })
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = safeIcsName(filename)
  a.rel = 'noopener'
  a.style.display = 'none'
  document.body.appendChild(a)
  try {
    a.click()
  } finally {
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), revokeAfterMs)
  }
  return url
}

/**
 * The message of a failed download. Because the request asked for a Blob, an error body arrives as a Blob too,
 * so read the JSON message out of it before falling back to the generic wording.
 */
function readBlobText(blob) {
  if (typeof blob.text === 'function') return blob.text()
  return new Promise((resolve, reject) => { // older browsers (and jsdom) have no Blob.text()
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(blob)
  })
}

export async function downloadErrorMessage(error) {
  const body = error?.response?.data
  if (body instanceof Blob) {
    try {
      const parsed = JSON.parse(await readBlobText(body))
      if (typeof parsed?.message === 'string' && parsed.message) return parsed.message
    } catch { /* not JSON: use the generic message */ }
  }
  return parseApiError(error).message
}
