/** Labels, tones and small helpers shared by the recruiter and admin exam pages. See docs/API_EXAMS.md. */

export const EXAM_STATUS = {
  DRAFT: { tone: 'neutral', label: 'Draft' },
  PUBLISHED: { tone: 'success', label: 'Live' },
  CLOSED: { tone: 'warning', label: 'Closed' },
}

export const ATTEMPT_STATUS = {
  NOT_STARTED: { tone: 'neutral', label: 'Not started' },
  IN_PROGRESS: { tone: 'info', label: 'In progress' },
  SUBMITTED: { tone: 'success', label: 'Submitted' },
  ABSENT: { tone: 'danger', label: 'Absent' },
}

/** What a wrong answer costs, as a fraction of the question's marks. */
export const NEGATIVE_MARKING = [
  { value: '0', label: 'None' },
  { value: '0.25', label: '1/4 of the marks' },
  { value: '0.33', label: '1/3 of the marks' },
  { value: '0.5', label: '1/2 of the marks' },
  { value: '1', label: 'The full marks' },
]

export const TOPIC_SUGGESTIONS = ['Aptitude', 'Logical', 'Verbal', 'Technical', 'General']

export const ADVANCE_OPTIONS = [
  { value: '', label: 'Do not move anyone yet' },
  { value: 'TECHNICAL_INTERVIEW', label: 'Technical interview' },
  { value: 'HR_INTERVIEW', label: 'HR interview' },
  { value: 'SELECTED', label: 'Selected' },
]

export const LIMITS = { duration: [5, 240], pass: [1, 100], marks: [1, 20], options: [2, 6], questions: 100, title: 150, topic: 60, prompt: 2000, option: 500, instructions: 5000 }

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)

/** 62.5 -> "62.5%", 70 -> "70%", null -> a dash. */
export function fmtPercent(value) {
  if (value == null || value === '') return '-'
  const v = Math.round(Number(value) * 10) / 10
  return `${v}%`
}

/** "12.5 / 20" */
export function fmtScore(score, max) {
  if (score == null) return '-'
  const s = Math.round(Number(score) * 100) / 100
  return max == null ? `${s}` : `${s} / ${Math.round(Number(max) * 100) / 100}`
}

/** 750 -> "12 min 30 s", 45 -> "45 s", null -> a dash. */
export function fmtDuration(seconds) {
  if (seconds == null) return '-'
  const total = Math.max(0, Math.round(Number(seconds)))
  const m = Math.floor(total / 60)
  const s = total % 60
  if (m === 0) return `${s} s`
  return s === 0 ? `${m} min` : `${m} min ${s} s`
}

/** How many of the assigned candidates have started (or finished) the exam. */
export function appeared(stats = {}) {
  return n(stats.submitted) + n(stats.inProgress)
}

/** Share of assigned candidates who have appeared, 0-100. */
export function appearedPercent(stats = {}) {
  const assigned = n(stats.assigned)
  return assigned === 0 ? 0 : Math.min(100, Math.round((appeared(stats) / assigned) * 100))
}

/** "1 hour", "90 min" */
export function fmtMinutes(minutes) {
  const m = n(minutes)
  if (m >= 60 && m % 60 === 0) return `${m / 60} hour${m === 60 ? '' : 's'}`
  return `${m} min`
}

export function plural(count, one, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`
}

/**
 * One CSV cell. Quotes are doubled, and a cell that starts with = + - or @ gets a leading apostrophe so a spreadsheet
 * can never treat a candidate's name or a topic as a formula.
 */
export function csvCell(value) {
  let text = value == null ? '' : String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}

export function toCsv(header, rows) {
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n')
}

/** How a candidate's score compares with the exam's pass mark: a verdict on skill fit, not just pass or fail. */
export const SKILL_FIT = {
  STRONG: { tone: 'success', label: 'Strong', hint: 'Scored at least 20 points above the pass mark' },
  MEETS: { tone: 'info', label: 'Meets', hint: 'Reached the pass mark' },
  BELOW: { tone: 'warning', label: 'Below', hint: 'Under the pass mark' },
}
export const STRONG_MARGIN = 20

/** 'STRONG' when percent >= pass% + 20, 'MEETS' when >= pass%, otherwise 'BELOW'. null when there is no score to judge. */
export function skillFit(percent, passPercent) {
  if (percent == null || percent === '' || passPercent == null || passPercent === '') return null
  const p = Number(percent)
  const pass = Number(passPercent)
  if (!Number.isFinite(p) || !Number.isFinite(pass)) return null
  if (p >= pass + STRONG_MARGIN) return 'STRONG'
  return p >= pass ? 'MEETS' : 'BELOW'
}

/** Skill fit of a results row, only for submitted attempts. */
export function rowSkillFit(row, passPercent) {
  return row?.status === 'SUBMITTED' ? skillFit(row.percent, passPercent) : null
}

/**
 * Per-topic scores of a results row as [{ topic, score, max, percent }]. Reads `topicScores` and tolerates it being
 * missing by falling back to the older `topics` ({ topic, earned, max }).
 */
export function topicBars(row) {
  const raw = Array.isArray(row?.topicScores) && row.topicScores.length ? row.topicScores : (Array.isArray(row?.topics) ? row.topics : [])
  return raw.filter((t) => t && t.topic).map((t) => {
    const score = n(t.score ?? t.earned)
    const max = n(t.max)
    const percent = t.percent != null && Number.isFinite(Number(t.percent)) ? Number(t.percent) : (max > 0 ? (score / max) * 100 : 0)
    return { topic: t.topic, score, max, percent: Math.max(0, Math.min(100, percent)) }
  })
}

/** The results table as CSV. Correct answers never appear here (the results do not carry them). */
export function resultsCsv(rows = [], passPercent = null) {
  const header = ['Name', 'Email', 'Department', 'CGPA', 'Exam status', 'Score', 'Out of', 'Percent', 'Result', 'Time taken (s)', 'Tab switches', 'Application status', 'Topic scores', 'Skill fit']
  const body = rows.map((r) => [
    r.studentName, r.studentEmail, r.department, r.cgpa, ATTEMPT_STATUS[r.status]?.label || r.status,
    r.score, r.maxScore, r.percent, r.passed == null ? '' : r.passed ? 'Passed' : 'Failed',
    r.timeTakenSeconds, r.tabSwitches, r.applicationStatus,
    topicBars(r).map((t) => `${t.topic}: ${t.score}/${t.max}`).join('; '),
    SKILL_FIT[rowSkillFit(r, passPercent)]?.label || '',
  ])
  return toCsv(header, body)
}
