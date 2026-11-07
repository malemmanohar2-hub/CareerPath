/**
 * Practice achievements: streaks and badges, computed from the practice sessions kept in this browser.
 * A session is { at: ISO string, percent: 0-100, topics: [string] } (the format of utils/practice.js history).
 * Days are calendar days in the viewer's local time. A streak is alive while its last day is today or yesterday.
 */
import { loadHistory } from './practice'

export const LOG_KEY = 'campushire.practice.log'
export const SHOWN_KEY = 'campushire.achievements.shown'
export const LOG_LIMIT = 400
export const PRACTICE_TOPIC_NAMES = ['Quantitative Aptitude', 'Logical Reasoning', 'Verbal Ability', 'Coding & Technical']

const DAY_MS = 86400000

const browserStorage = () => {
  try { return globalThis.localStorage || null } catch { return null }
}

const validDate = (v) => (v != null && v !== '' && !Number.isNaN(new Date(v).getTime()) ? new Date(v) : null)

/** The local calendar day of a date as "YYYY-MM-DD". */
export function dayKey(value) {
  const d = value instanceof Date ? value : new Date(value)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** A whole-number day count for a "YYYY-MM-DD" key. Built from UTC parts so daylight-saving changes never shift it. */
export function dayNumber(key) {
  const [y, m, d] = String(key).split('-').map(Number)
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS)
}

/** Keeps well-formed sessions only, oldest first. Anything else is ignored. */
export function cleanSessions(list) {
  if (!Array.isArray(list)) return []
  return list
    .filter((s) => s && typeof s === 'object' && validDate(s.at) && Number.isFinite(Number(s.percent)))
    .map((s) => ({
      at: new Date(s.at).toISOString(),
      percent: Math.max(0, Math.min(100, Number(s.percent))),
      topics: Array.isArray(s.topics) ? s.topics.filter((t) => typeof t === 'string') : [],
    }))
    .sort((a, b) => new Date(a.at) - new Date(b.at))
}

/**
 * Current and best streak, in days.
 * `current` counts back from today, or from yesterday when there was no practice yet today (the streak is still alive).
 * Two or more sessions on one day count once. Gaps of a day or more end a run.
 */
export function computeStreaks(sessions, now = new Date()) {
  const days = [...new Set(cleanSessions(sessions).map((s) => dayKey(s.at)))].map(dayNumber).sort((a, b) => a - b)
  if (days.length === 0) return { current: 0, best: 0, practicedToday: false, lastDay: null }

  let best = 1
  let run = 1
  for (let i = 1; i < days.length; i++) {
    run = days[i] === days[i - 1] + 1 ? run + 1 : 1
    if (run > best) best = run
  }

  const today = dayNumber(dayKey(now))
  const last = days[days.length - 1]
  const alive = last === today || last === today - 1
  return { current: alive ? run : 0, best, practicedToday: last === today, lastDay: last }
}

/** The topics of PRACTICE_TOPIC_NAMES that appear in the sessions (matched case-insensitively). */
export function topicsTried(sessions) {
  const seen = new Set(cleanSessions(sessions).flatMap((s) => s.topics.map((t) => t.trim().toLowerCase())))
  return PRACTICE_TOPIC_NAMES.filter((t) => seen.has(t.toLowerCase()))
}

/** First time a streak of `n` days was reached: the `at` of the first session on that day, or null. */
function streakReachedAt(sessions, n) {
  const firstOfDay = new Map()
  for (const s of sessions) {
    const k = dayKey(s.at)
    if (!firstOfDay.has(k)) firstOfDay.set(k, s.at)
  }
  const keys = [...firstOfDay.keys()].sort()
  let run = 0
  let prev = null
  for (const k of keys) {
    run = prev !== null && dayNumber(k) === prev + 1 ? run + 1 : 1
    prev = dayNumber(k)
    if (run >= n) return firstOfDay.get(k)
  }
  return null
}

const nth = (sessions, n) => (sessions.length >= n ? sessions[n - 1].at : null)
const firstWhere = (sessions, test) => sessions.find(test)?.at ?? null

export const BADGES = [
  { id: 'first', title: 'First practice', hint: 'Finish your first practice session.', icon: 'rocket',
    earnedAt: (s) => nth(s, 1) },
  { id: 'five', title: 'Five sessions', hint: 'Finish 5 practice sessions.', icon: 'medal',
    earnedAt: (s) => nth(s, 5) },
  { id: 'score80', title: 'Sharp mind', hint: 'Score 80% or more in a session.', icon: 'target',
    earnedAt: (s) => firstWhere(s, (x) => x.percent >= 80) },
  { id: 'perfect', title: 'Perfect score', hint: 'Score 100% in a session.', icon: 'crown',
    earnedAt: (s) => firstWhere(s, (x) => x.percent >= 100) },
  { id: 'alltopics', title: 'All-rounder', hint: 'Practise all four topics: quantitative, logical, verbal and coding.', icon: 'compass',
    earnedAt: (s) => {
      const seen = new Set()
      for (const x of s) {
        for (const t of x.topics) {
          const match = PRACTICE_TOPIC_NAMES.find((n) => n.toLowerCase() === t.trim().toLowerCase())
          if (match) seen.add(match)
        }
        if (seen.size === PRACTICE_TOPIC_NAMES.length) return x.at
      }
      return null
    } },
  { id: 'streak3', title: '3-day streak', hint: 'Practise on 3 days in a row.', icon: 'flame',
    earnedAt: (s) => streakReachedAt(s, 3) },
  { id: 'streak7', title: '7-day streak', hint: 'Practise on 7 days in a row.', icon: 'zap',
    earnedAt: (s) => streakReachedAt(s, 7) },
]

/** Every badge with `earned` and the time it was earned (`earnedAt`, an ISO string, or null while locked). */
export function computeBadges(sessions) {
  const clean = cleanSessions(sessions)
  return BADGES.map(({ id, title, hint, icon, earnedAt }) => {
    const at = earnedAt(clean)
    return { id, title, hint, icon, earned: at != null, earnedAt: at }
  })
}

/** Everything the panels need in one call. */
export function achievementSummary(sessions, now = new Date()) {
  const badges = computeBadges(sessions)
  return { streak: computeStreaks(sessions, now), badges, earnedCount: badges.filter((b) => b.earned).length, total: badges.length, topics: topicsTried(sessions) }
}

/** Badges earned that the person has not been told about yet. */
export const unseenBadges = (badges, shownIds) => badges.filter((b) => b.earned && !(shownIds || []).includes(b.id))

// ---- storage -------------------------------------------------------------------------------------------------------

/**
 * Practice history only keeps the last 10 sessions for the progress strip, which is too short for a 7-day streak or a
 * "5 sessions" badge. So each finished session is also appended here, to a longer log of just { at, percent, topics }.
 */
export function readLog(storage = browserStorage()) {
  try {
    const raw = storage?.getItem(LOG_KEY)
    return raw ? cleanSessions(JSON.parse(raw)) : []
  } catch {
    return []
  }
}

/** Adds one finished session to the log (ignoring a duplicate time). Returns the whole log, saved or not. */
export function recordSession(entry, storage = browserStorage()) {
  const one = cleanSessions([entry])
  if (one.length === 0) return readLog(storage)
  const known = readLog(storage)
  const next = known.some((s) => s.at === one[0].at) ? known : cleanSessions([...known, one[0]]).slice(-LOG_LIMIT)
  try { storage?.setItem(LOG_KEY, JSON.stringify(next)) } catch { /* private mode or full: achievements just are not kept longer */ }
  return next
}

/** Several session lists as one, oldest first, with a session that appears twice (same time) counted once. */
export function mergeSessions(...lists) {
  const merged = new Map()
  for (const s of lists.flatMap((l) => cleanSessions(l))) merged.set(s.at, s)
  return cleanSessions([...merged.values()])
}

/** All sessions known in this browser: the long log merged with the 10-session history (older users have only the latter). */
export function loadSessions(storage = browserStorage()) {
  return mergeSessions(loadHistory(storage), readLog(storage))
}

let memoryShown = null // used when storage is blocked, so a badge is still celebrated only once per page load

/** Ids of badges already celebrated, or null when nothing has ever been saved. */
export function loadShown(storage = browserStorage()) {
  try {
    const raw = storage?.getItem(SHOWN_KEY)
    if (raw != null) {
      const list = JSON.parse(raw)
      return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : null
    }
  } catch { /* fall through to memory */ }
  return memoryShown
}

export function saveShown(ids, storage = browserStorage()) {
  const list = [...new Set(ids)]
  memoryShown = list
  try { storage?.setItem(SHOWN_KEY, JSON.stringify(list)) } catch { /* memory copy still stops repeats in this tab */ }
  return list
}

/** Test helper: forget the in-memory copy. */
export const resetShownMemory = () => { memoryShown = null }

/**
 * First visit after this feature shipped: whatever is already earned counts as seen, so an existing student is not
 * greeted by a pile of old badges. Does nothing once something has been saved.
 */
export function seedShown(sessions, storage = browserStorage()) {
  if (loadShown(storage) !== null) return
  saveShown(computeBadges(sessions).filter((b) => b.earned).map((b) => b.id), storage)
}

/** Call after a session finished: returns the newly earned badges and remembers them as shown. */
export function claimNewBadges(sessions, storage = browserStorage()) {
  const shown = loadShown(storage) || []
  const fresh = unseenBadges(computeBadges(sessions), shown)
  if (fresh.length) saveShown([...shown, ...fresh.map((b) => b.id)], storage)
  return fresh
}
