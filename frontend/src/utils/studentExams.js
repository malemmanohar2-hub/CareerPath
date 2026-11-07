/** Badge tone + label for a student's exam state (see docs/API_EXAMS.md). */
export const EXAM_STATE = {
  UPCOMING: { tone: 'info', label: 'Upcoming' },
  OPEN: { tone: 'success', label: 'Open now' },
  IN_PROGRESS: { tone: 'warning', label: 'In progress' },
  SUBMITTED: { tone: 'neutral', label: 'Submitted' },
  MISSED: { tone: 'danger', label: 'Missed' },
}

/**
 * The state the server reported, moved forward by the clock: an exam that was UPCOMING when the list was loaded is OPEN
 * once its window starts, and an OPEN one is MISSED once the window has closed. (Anything the server has to decide,
 * such as an attempt running out of time, is left to the server.)
 */
export function liveState(exam, now = Date.now()) {
  if ((exam.state === 'UPCOMING' || exam.state === 'OPEN') && now >= new Date(exam.closesAt).getTime()) return 'MISSED'
  if (exam.state === 'UPCOMING' && now >= new Date(exam.opensAt).getTime()) return 'OPEN'
  return exam.state
}

/** Exams the student can do right now (not yet started, or started and still running). */
export const isWaiting = (state) => state === 'OPEN' || state === 'IN_PROGRESS'

/** 3725000 -> "1:02:05"; 65000 -> "01:05"; never negative. */
export function formatClock(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

/** Words for a span, e.g. "2 days 3 h", "5 h 10 min", "12 min", "under a minute". */
export function formatSpan(ms) {
  const mins = Math.max(0, Math.floor(ms / 60000))
  if (mins < 1) return 'under a minute'
  const days = Math.floor(mins / 1440)
  const hours = Math.floor((mins % 1440) / 60)
  const rest = mins % 60
  if (days > 0) return `${days} day${days === 1 ? '' : 's'}${hours ? ` ${hours} h` : ''}`
  if (hours > 0) return `${hours} h${rest ? ` ${rest} min` : ''}`
  return `${rest} min`
}

/** 90 -> "1 h 30 min", 45 -> "45 min". */
export function formatDuration(minutes) {
  if (minutes == null) return '-'
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} min`
  return m ? `${h} h ${m} min` : `${h} h`
}

/** "No marks are deducted ..." / "A wrong answer costs a quarter of the question's marks". */
export function negativeMarkingText(value) {
  const n = Number(value) || 0
  if (n <= 0) return 'There is no negative marking: a wrong answer costs nothing.'
  if (n >= 1) return 'A wrong answer costs the full marks of that question.'
  const pct = Math.round(n * 100)
  return `A wrong answer costs ${pct}% of that question's marks. Leaving a question unanswered costs nothing.`
}

/** Short form for the question header, e.g. "-25% for a wrong answer". Empty when there is no penalty. */
export function penaltyHint(value) {
  const n = Number(value) || 0
  if (n <= 0) return ''
  return n >= 1 ? 'Wrong answer: lose all marks' : `Wrong answer: -${Math.round(n * 100)}% of marks`
}

/** "12.5" -> "12.5", 12 -> "12", null -> "-". Marks are decimals when negative marking is on. */
export function formatMarks(n) {
  if (n == null) return '-'
  return String(Math.round(Number(n) * 100) / 100)
}

/** Seconds between two instants, as "mm:ss"-style words ("12 min 5 s"). */
export function timeTaken(startedAt, submittedAt) {
  if (!startedAt || !submittedAt) return ''
  const secs = Math.max(0, Math.round((new Date(submittedAt).getTime() - new Date(startedAt).getTime()) / 1000))
  const m = Math.floor(secs / 60)
  const s = secs % 60
  return m > 0 ? `${m} min ${s} s` : `${s} s`
}

/** For a short exam, how long there is per question ("That is about 2 minutes per question, so keep moving."). '' for a long one. */
export function paceText(questionCount, durationMinutes) {
  const q = Number(questionCount)
  const m = Number(durationMinutes)
  if (!(q > 0) || !(m > 0) || q > 20) return ''
  const secs = Math.round((m * 60) / q)
  const per = secs >= 90 ? `${Math.round(secs / 60 * 10) / 10} minutes` : `${secs} seconds`
  return `This is a short skill check: about ${per} per question, so do not spend too long on one.`
}
