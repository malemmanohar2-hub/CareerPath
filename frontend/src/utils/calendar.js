const pad = (n) => String(n).padStart(2, '0')

/** Local calendar key "YYYY-MM-DD" for a Date or ISO string. */
export function dayKey(d) {
  const x = d instanceof Date ? d : new Date(d)
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`
}

/**
 * 6 weeks x 7 days grid for the month containing `anchor`, Monday first.
 * Each cell: { date, key, inMonth }.
 */
export function monthGrid(anchor) {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1)
  const offset = (first.getDay() + 6) % 7 // Monday = 0
  const start = new Date(first.getFullYear(), first.getMonth(), 1 - offset)
  return Array.from({ length: 42 }, (_, i) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
    return { date, key: dayKey(date), inMonth: date.getMonth() === anchor.getMonth() }
  })
}

/** Groups items by the local day of `getDate(item)`, each day's list sorted by time. */
export function groupByDay(items, getDate) {
  const map = {}
  items.forEach((it) => { (map[dayKey(getDate(it))] ||= []).push(it) })
  Object.values(map).forEach((list) => list.sort((a, b) => new Date(getDate(a)) - new Date(getDate(b))))
  return map
}

export const addMonths = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1)

export const monthLabel = (d) => d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export function formatTime(iso) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}

export function formatDayLong(key) {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
}
