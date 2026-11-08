/** Helpers for the opt-in student leaderboard (docs/API_BEST_FIT_LEADERBOARD.md, part 2). Pure, so page, components and tests share them. */

export const SCOPES = [
  { value: 'college', label: 'My college' },
  { value: 'department', label: 'My department' },
]

export const PERIODS = [
  { value: 'week', label: 'This week' },
  { value: 'all', label: 'All time' },
]

export const DEFAULT_SCOPE = 'college'
export const DEFAULT_PERIOD = 'week'

/** Badge codes the server sends, with the words the UI shows. An unknown code is shown as a plain readable label. */
export const BADGES = {
  INTERVIEW_ACE: { label: 'Interview ace', description: 'Scored 80 or more in a mock interview' },
  EXAM_ACE: { label: 'Exam ace', description: 'Scored 80% or more in an employer exam' },
  ALL_ROUNDER: { label: 'All-rounder', description: 'Earned points from both interviews and exams' },
  PROFILE_STAR: { label: 'Profile star', description: 'A 100% complete profile' },
}

export function badgeInfo(code) {
  const known = BADGES[code]
  if (known) return known
  const text = String(code || '').toLowerCase().replace(/_/g, ' ')
  return { label: text ? text.charAt(0).toUpperCase() + text.slice(1) : 'Badge', description: '' }
}

/** How points are earned, for the "how points work" panel. Mirrors LeaderboardPoints on the server. */
export const POINT_RULES = [
  { key: 'interviews', label: 'Mock interviews', rule: 'Half your score for each completed interview scoring 30 or more. Your best 5 count.' },
  { key: 'exams', label: 'Employer exams', rule: '40% of your result for each submitted exam, plus 10 for passing. Your best 10 count.' },
  { key: 'profile', label: 'Profile', rule: 'Up to 20 for a complete profile (all-time board only).', allTimeOnly: true },
]

/** The medal groups on the podium. A tie shares a rank, so a medal can have several students and a medal can be missing (1, 1, 3). */
const MEDALS = [
  { rank: 1, key: 'gold', label: 'Gold', place: '1st' },
  { rank: 2, key: 'silver', label: 'Silver', place: '2nd' },
  { rank: 3, key: 'bronze', label: 'Bronze', place: '3rd' },
]

/**
 * Splits the top list into the podium and the rest. `podium` holds the medals that someone won, in the order they are drawn
 * (silver, gold, bronze: the winner in the middle), each with its rows. `rest` is everyone ranked 4 or lower.
 */
export function splitTop(top) {
  const rows = Array.isArray(top) ? top : []
  const won = MEDALS.map((m) => ({ ...m, rows: rows.filter((r) => r.rank === m.rank) })).filter((m) => m.rows.length > 0)
  const order = ['silver', 'gold', 'bronze']
  const podium = [...won].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
  return { podium, rest: rows.filter((r) => r.rank > 3) }
}

export function ordinal(n) {
  const v = Number(n)
  if (!Number.isFinite(v)) return ''
  const mod100 = v % 100
  if (mod100 >= 11 && mod100 <= 13) return `${v}th`
  return `${v}${{ 1: 'st', 2: 'nd', 3: 'rd' }[v % 10] || 'th'}`
}

export const pointsLabel = (n) => `${Number(n) || 0} ${Number(n) === 1 ? 'point' : 'points'}`

/** The rows of the "your points" breakdown. Profile points only exist on the all-time board, so the weekly one leaves them out. */
export function breakdownRows(breakdown, period) {
  const b = breakdown || {}
  const rows = [
    { key: 'interviews', label: 'Mock interviews', points: b.interviews || 0 },
    { key: 'exams', label: 'Employer exams', points: b.exams || 0 },
  ]
  if (period === 'all') rows.push({ key: 'profile', label: 'Profile', points: b.profile || 0 })
  return rows
}

/** One line telling the student where they stand. */
export function standing(you) {
  if (!you) return null
  if (you.rank == null) return 'You are on the board but have no points here yet.'
  return `You are ${ordinal(you.rank)} of ${you.outOf}.`
}

/** The word for the current choice, for the summary under the controls. */
export const scopeLabel = (value) => SCOPES.find((s) => s.value === value)?.label || 'My college'
export const periodLabel = (value) => PERIODS.find((p) => p.value === value)?.label || 'This week'
