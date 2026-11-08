import api from './api'

const data = (r) => r.data
const BASE = '/students/leaderboard'

/** The opt-in leaderboard (docs/API_BEST_FIT_LEADERBOARD.md, part 2). Nobody is listed until they opt in; viewing needs no opt-in. */
export const leaderboardService = {
  /** scope: 'college' | 'department', period: 'week' | 'all' -> { scope, period, optedIn, you: { rank|null, points, outOf, breakdown } | null, top: [{ rank, displayName, department, points, badges, isYou }], generatedAt } */
  get: ({ scope = 'college', period = 'week' } = {}) => api.get(BASE, { params: { scope, period } }).then(data),
  /** -> { optIn } */
  setOptIn: (optIn) => api.put(`${BASE}/opt-in`, { optIn }).then(data),
}
