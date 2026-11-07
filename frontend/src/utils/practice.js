/** Pure helpers for the aptitude practice pages: history, weak topics, question palette, answers, formatting. */

export const HISTORY_KEY = 'campushire.practice.history'
export const HISTORY_LIMIT = 10
export const COUNTS = [5, 10, 15, 20, 30]
export const DIFFICULTIES = [
  { value: 'ANY', label: 'Any' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'HARD', label: 'Hard' },
]
export const CELEBRATE_AT = 80

const browserStorage = () => {
  try { return globalThis.localStorage || null } catch { return null }
}

/** Keeps only well-formed entries, newest first, at most HISTORY_LIMIT. Anything else in storage is ignored. */
export function cleanHistory(value) {
  if (!Array.isArray(value)) return []
  return value
    .filter((e) => e && typeof e === 'object' && Number.isFinite(Number(e.percent)) && e.at && !Number.isNaN(new Date(e.at).getTime()))
    .map((e) => ({
      at: e.at,
      percent: Math.max(0, Math.min(100, Number(e.percent))),
      topics: Array.isArray(e.topics) ? e.topics.filter((t) => typeof t === 'string').slice(0, 12) : [],
      total: Number.isFinite(Number(e.total)) ? Number(e.total) : 0,
      correct: Number.isFinite(Number(e.correctCount ?? e.correct)) ? Number(e.correctCount ?? e.correct) : 0,
    }))
    .sort((a, b) => new Date(b.at) - new Date(a.at))
    .slice(0, HISTORY_LIMIT)
}

/** Reads the saved sessions; a missing, blocked or corrupt store simply means "no history". */
export function loadHistory(storage = browserStorage()) {
  try {
    const raw = storage?.getItem(HISTORY_KEY)
    return raw ? cleanHistory(JSON.parse(raw)) : []
  } catch {
    return []
  }
}

/** One history row from a check() result. */
export function historyEntry(result, topics = [], now = new Date()) {
  return {
    at: now.toISOString(),
    topics,
    percent: Math.round(Number(result?.percent) || 0),
    total: Number(result?.total) || 0,
    correct: Number(result?.correctCount) || 0,
  }
}

/** Adds a session, keeps the last HISTORY_LIMIT, saves, and returns the new list (even if saving was not possible). */
export function saveSession(entry, storage = browserStorage()) {
  const next = cleanHistory([entry, ...loadHistory(storage)])
  try { storage?.setItem(HISTORY_KEY, JSON.stringify(next)) } catch { /* private mode or full: the list just is not remembered */ }
  return next
}

export function clearHistory(storage = browserStorage()) {
  try { storage?.removeItem(HISTORY_KEY) } catch { /* nothing to clear */ }
}

export const bestScore = (history) => (history?.length ? Math.max(...history.map((h) => h.percent)) : null)

/**
 * The topics to practise again: lowest percentage first, only those below 100, at most `limit`.
 * Ties go to the topic the student attempted with more marks at stake, then alphabetical, so the result is stable.
 */
export function weakTopics(byTopic, limit = 3) {
  return [...(byTopic || [])]
    .filter((t) => t && t.topic && Number(t.percent) < 100)
    .sort((a, b) => (Number(a.percent) - Number(b.percent)) || (Number(b.max) - Number(a.max)) || a.topic.localeCompare(b.topic))
    .slice(0, limit)
    .map((t) => t.topic)
}

/** Selection rules for one question. Single choice replaces; multiple choice toggles. Returns a new array. */
export function nextSelection(kind, current = [], label) {
  if (kind === 'MULTIPLE') return current.includes(label) ? current.filter((x) => x !== label) : [...current, label]
  return current.length === 1 && current[0] === label ? current : [label]
}

export const isAnswered = (answers, id) => (answers?.[id] || []).length > 0

/** 'current' | 'answered' | 'unanswered' for each question, for the palette. */
export function paletteStatus(questions, answers, index) {
  return questions.map((q, i) => (i === index ? 'current' : isAnswered(answers, q.id) ? 'answered' : 'unanswered'))
}

export const unansweredCount = (questions, answers) => questions.filter((q) => !isAnswered(answers, q.id)).length

/** The body for POST /students/practice/check: every question, skipped ones with an empty selection. */
export const buildAnswers = (questions, answers) => questions.map((q) => ({ questionId: q.id, selected: answers?.[q.id] || [] }))

/** 'all' | 'wrong' | 'skipped' filter over the review items. "Wrong" means answered but not fully right. */
export function filterReview(items, filter) {
  if (filter === 'wrong') return items.filter((i) => !i.skipped && !i.correct)
  if (filter === 'skipped') return items.filter((i) => i.skipped)
  return items
}

export const reviewCounts = (items) => ({
  all: items.length,
  wrong: filterReview(items, 'wrong').length,
  skipped: filterReview(items, 'skipped').length,
})

/** 65000 -> "01:05", 3 725 000 -> "1:02:05". */
export function formatElapsed(ms) {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

/** The option the student picked, whether it is right, for the review marks. */
export function optionState(option) {
  if (option.correct && option.selected) return 'correct-picked'
  if (option.correct) return 'correct-missed'
  if (option.selected) return 'wrong-picked'
  return 'plain'
}

/** Short summary of what topics a session covered: "Quantitative Aptitude, Logical Reasoning +1". */
export function topicsLabel(topics, max = 2) {
  if (!topics?.length) return 'All topics'
  const shown = topics.slice(0, max).join(', ')
  return topics.length > max ? `${shown} +${topics.length - max}` : shown
}

/**
 * The topics named by a `?topics=A,B` link, matched case-insensitively against the topics the bank really has.
 * Unknown names are ignored, repeats collapse, and the result uses the bank's own spelling (so it can be used as-is).
 */
export function matchTopics(param, available = []) {
  const wanted = String(param || '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean)
  if (wanted.length === 0) return []
  const names = available.map((t) => (typeof t === 'string' ? t : t?.topic)).filter(Boolean)
  return names.filter((n) => wanted.includes(n.toLowerCase()))
}
