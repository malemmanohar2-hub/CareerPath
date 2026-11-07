export const MAX_RESUME_BYTES = 5 * 1024 * 1024
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024

/** Friendly client-side pre-check only; the server re-validates the real file contents. Returns an error or null. */
export function validateResumeFile(file) {
  if (!file) return 'Choose a PDF file.'
  if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') return 'Only PDF files are accepted.'
  if (file.size === 0) return 'This file is empty.'
  if (file.size > MAX_RESUME_BYTES) return 'Resume must be 5 MB or smaller.'
  return null
}

export function validatePhotoFile(file) {
  if (!file) return 'Choose an image.'
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return 'Only PNG, JPEG or WebP images are accepted.'
  if (file.size > MAX_PHOTO_BYTES) return 'Photo must be 2 MB or smaller.'
  return null
}

export function formatBytes(n) {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

export function formatDate(value) {
  if (!value) return ''
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

export function formatMonth(value) {
  if (!value) return ''
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short' })
}

/** Saves a Blob as a file download without navigating away. */
export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Turns '' into null and numeric strings into numbers, for optional numeric form fields. */
export function numOrNull(v) {
  if (v === '' || v === null || v === undefined) return null
  const n = Number(v)
  return Number.isNaN(n) ? null : n
}

export function emptyToNull(v) {
  return v === undefined || v === null || String(v).trim() === '' ? null : String(v).trim()
}
