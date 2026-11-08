/** Pure helpers for the Mock Interview Coach (page, components and tests share them). */

export const COUNTS = [3, 5, 8]
export const TARGET_MIN_WORDS = 40
export const TARGET_MAX_WORDS = 180
export const MAX_ANSWER_CHARS = 3000
export const MAX_IN_PROGRESS = 5

/** The kinds of interview a student can practise. `icon` is a key the components map to a lucide icon. */
export const KINDS = [
  { value: 'HR', label: 'HR round', icon: 'users', description: 'Tell me about yourself, strengths, goals and why this company.' },
  { value: 'BEHAVIORAL', label: 'Behavioural', icon: 'messages', description: 'Tell me about a time when... Answer with the STAR method.' },
  { value: 'TECHNICAL', label: 'Technical', icon: 'code', description: 'Core CS and tools: Java, SQL, DSA, OS, networks and more.' },
  { value: 'MIXED', label: 'Mixed round', icon: 'shuffle', description: 'A realistic mix of HR, behavioural and technical questions.' },
]

export const CATEGORY_LABEL = { HR: 'HR', BEHAVIORAL: 'Behavioural', TECHNICAL: 'Technical' }
export const categoryLabel = (c) => CATEGORY_LABEL[c] || 'Question'
export const kindLabel = (kind) => KINDS.find((k) => k.value === kind)?.label || 'Interview'

export const GRADES = {
  EXCELLENT: { label: 'Excellent', tone: 'success' },
  GOOD: { label: 'Good', tone: 'info' },
  NEEDS_WORK: { label: 'Needs work', tone: 'warning' },
}
export const gradeInfo = (g) => GRADES[g] || { label: 'Done', tone: 'neutral' }

/** The server's grade bands (80 / 55), for sessions listed without a grade. */
export const gradeForScore = (score) => (score >= 80 ? 'EXCELLENT' : score >= 55 ? 'GOOD' : 'NEEDS_WORK')

/** Confetti for a result at or above this overall score. */
export const CELEBRATE_AT = 80

export function countWords(text) {
  const t = String(text || '').trim()
  return t ? t.split(/\s+/).length : 0
}

/** A gentle nudge about the length of the answer. level: empty | short | good | long. */
export function lengthHint(words) {
  if (words === 0) return { level: 'empty', text: `A good answer is about ${TARGET_MIN_WORDS} to ${TARGET_MAX_WORDS} words, roughly 30 to 90 seconds spoken.` }
  if (words < TARGET_MIN_WORDS) return { level: 'short', text: `Keep going: aim for at least ${TARGET_MIN_WORDS} words (${TARGET_MIN_WORDS - words} to go).` }
  if (words <= TARGET_MAX_WORDS) return { level: 'good', text: 'Nice length. Re-read it once for a concrete example or number.' }
  return { level: 'long', text: `Getting long: try to stay under ${TARGET_MAX_WORDS} words by keeping your strongest points.` }
}

/** 75 -> "1:15", 3725 -> "62:05". */
export function formatElapsed(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** answers: [{ index, ... }] -> { [index]: answer } */
export function answersByIndex(answers) {
  const map = {}
  for (const a of answers || []) map[a.index] = a
  return map
}

/** The question to continue with: the first unanswered one; -1 when every question has an answer. */
export function firstUnanswered(questions, byIndex) {
  const i = (questions || []).findIndex((q) => !byIndex[q.index])
  return i
}

export const IN_PROGRESS = 'IN_PROGRESS'
export const COMPLETED = 'COMPLETED'

/** Colour tone for a 0-10 question score or a 0-100 overall score (same thresholds as ScoreRing: 80 / 50). */
export function scoreTone(percent) {
  return percent >= 80 ? 'success' : percent >= 50 ? 'info' : 'warning'
}

/** Completed sessions with a score, oldest first (the order a trend reads in). */
export function scoredSessions(history) {
  return (history || []).filter((h) => h.status === COMPLETED && typeof h.overallScore === 'number')
    .slice().sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt) || a.id - b.id)
}

/** { scores, latest, best, delta } over the last `limit` completed sessions; delta is latest minus the one before (null when only one). */
export function trendOf(history, limit = 10) {
  const scores = scoredSessions(history).slice(-limit).map((h) => h.overallScore)
  if (scores.length === 0) return { scores, latest: null, best: null, delta: null }
  return {
    scores,
    latest: scores[scores.length - 1],
    best: Math.max(...scores),
    delta: scores.length > 1 ? scores[scores.length - 1] - scores[scores.length - 2] : null,
  }
}

/** SVG polyline points for 0-100 values inside a width x height box with padding. One value is drawn as a flat line. */
export function sparklinePoints(values, width = 120, height = 36, pad = 4) {
  if (!values.length) return []
  const innerW = width - pad * 2
  const innerH = height - pad * 2
  return values.map((v, i) => {
    const x = values.length === 1 ? width / 2 : pad + (innerW * i) / (values.length - 1)
    const y = pad + innerH * (1 - Math.max(0, Math.min(100, v)) / 100)
    return [Math.round(x * 10) / 10, Math.round(y * 10) / 10]
  })
}

/** The accessible text alternative of the sparkline. */
export function trendDescription(scores) {
  if (!scores.length) return 'No completed interviews yet.'
  const list = scores.join(', ')
  if (scores.length === 1) return `One completed interview, scoring ${scores[0]} out of 100.`
  const delta = scores[scores.length - 1] - scores[scores.length - 2]
  const direction = delta > 0 ? `up ${delta} points` : delta < 0 ? `down ${-delta} points` : 'unchanged'
  return `Your last ${scores.length} scores out of 100, oldest to newest: ${list}. The latest is ${direction} on the one before.`
}

/** A friendly message for a failed call, plus whether the student should simply try again. */
export function failureMessage(parsed) {
  const status = parsed?.status
  if (status === 429) return { message: parsed.message || 'You are going a little fast. Please wait a moment and try again.', retry: true }
  if (status === 409) return { message: parsed.message || 'This interview can no longer be changed.', retry: false }
  if (status === 404) return { message: 'This interview no longer exists.', retry: false }
  if (status === 0 || status == null) return { message: parsed?.message || 'Cannot reach the server. Your answer is still here, so try again.', retry: true }
  return { message: parsed?.message || 'Something went wrong. Please try again.', retry: status >= 500 || status === 400 }
}

/** Sessions that started in the last 24 hours and are still open: what counts towards the server's limit of five. */
export function openSessionCount(history, now = Date.now()) {
  return (history || []).filter((h) => h.status === IN_PROGRESS && now - new Date(h.createdAt).getTime() < 24 * 3600 * 1000).length
}

export const dateLabel = (iso) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}
