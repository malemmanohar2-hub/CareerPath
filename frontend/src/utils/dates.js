const pad = (n) => String(n).padStart(2, '0')

/** ISO instant -> value for <input type="datetime-local"> in the user's local time. */
export function toDatetimeLocal(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** <input type="datetime-local"> value (local time) -> ISO instant string the API expects. */
export function fromDatetimeLocal(value) {
  if (!value) return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

export function formatDateTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

/** "3 days left", "5 hours left", "closed". */
export function timeLeft(iso, now = Date.now()) {
  const ms = new Date(iso).getTime() - now
  if (Number.isNaN(ms)) return ''
  if (ms <= 0) return 'Closed'
  const hours = Math.floor(ms / 3600000)
  if (hours < 1) return 'Closes within the hour'
  if (hours < 48) return `${hours} hour${hours === 1 ? '' : 's'} left`
  return `${Math.floor(hours / 24)} days left`
}

/** "just now", "5 min ago", "3 h ago", "2 days ago", then a plain date. */
export function timeAgo(iso, now = Date.now()) {
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return ''
  const s = Math.max(0, Math.floor((now - t) / 1000))
  if (s < 45) return 'just now'
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  if (s < 7 * 86400) { const d = Math.round(s / 86400); return `${d} day${d === 1 ? '' : 's'} ago` }
  return new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

export function formatSalary(min, max) {
  if (min == null && max == null) return 'Not disclosed'
  if (min != null && max != null) return `${min} - ${max} LPA`
  return `${min ?? max} LPA`
}


/** An offer's package as shown to people: 8.50 -> "8.5 LPA". */
export function formatPackage(lpa) {
  if (lpa == null || lpa === '') return '-'
  return `${Number(lpa)} LPA`
}

/** Time left to answer an offer: the job-deadline wording, but "Expired" once it has passed. */
export function offerTimeLeft(iso, now = Date.now()) {
  const left = timeLeft(iso, now)
  return left === 'Closed' ? 'Expired' : left
}
