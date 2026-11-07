import { LIMITS } from './recruiterExams'
import { fromDatetimeLocal, toDatetimeLocal } from './dates'

/** Pure helpers behind the exam builder: blank forms, mapping to and from the API, and the validation rules of docs/API_EXAMS.md. */

let counter = 0
export const nextKey = (prefix = 'k') => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}`

export function newOption(over = {}) {
  return { key: nextKey('o'), label: '', correct: false, ...over }
}

export function newQuestion(over = {}) {
  return { key: nextKey('q'), topic: 'General', prompt: '', kind: 'SINGLE', marks: 1, options: [newOption(), newOption(), newOption(), newOption()], ...over }
}

/** A copy of a question with fresh keys, for "Duplicate". */
export function cloneQuestion(q) {
  return { ...q, key: nextKey('q'), options: q.options.map((o) => ({ ...o, key: nextKey('o') })) }
}

/** A fresh form for a new exam: a short 20-minute exam that opens in an hour and stays open for two days. */
export function blankForm(jobId, jobTitle = '', now = Date.now()) {
  const opens = new Date(Math.ceil((now + 3600000) / 900000) * 900000)
  const closes = new Date(opens.getTime() + 2 * 86400000)
  return {
    jobId,
    title: jobTitle ? `${jobTitle} - online assessment` : '',
    instructions: '',
    durationMinutes: 20,
    passPercent: 50,
    negativeMarking: '0',
    shuffle: true,
    opensAt: toDatetimeLocal(opens.toISOString()),
    closesAt: toDatetimeLocal(closes.toISOString()),
    questions: [newQuestion()],
  }
}

/** API ExamView -> editable form. */
export function formFromExam(exam) {
  return {
    jobId: exam.jobId,
    title: exam.title || '',
    instructions: exam.instructions || '',
    durationMinutes: exam.durationMinutes,
    passPercent: exam.passPercent,
    negativeMarking: String(Number(exam.negativeMarking ?? 0)),
    shuffle: exam.shuffle !== false,
    opensAt: toDatetimeLocal(exam.opensAt),
    closesAt: toDatetimeLocal(exam.closesAt),
    questions: (exam.questions || []).map((q) => ({
      key: `q${q.id}`, topic: q.topic || 'General', prompt: q.prompt || '', kind: q.kind, marks: q.marks,
      options: (q.options || []).map((o) => ({ key: `o${o.id}`, label: o.label || '', correct: !!o.correct })),
    })),
  }
}

/** Editable form -> ExamRequest body. */
export function toPayload(form) {
  return {
    jobId: Number(form.jobId),
    title: form.title.trim(),
    instructions: form.instructions.trim(),
    durationMinutes: Number(form.durationMinutes),
    passPercent: Number(form.passPercent),
    negativeMarking: Number(form.negativeMarking),
    shuffle: !!form.shuffle,
    opensAt: fromDatetimeLocal(form.opensAt),
    closesAt: fromDatetimeLocal(form.closesAt),
    questions: form.questions.map((q) => ({
      topic: q.topic.trim() || 'General',
      prompt: q.prompt.trim(),
      kind: q.kind,
      marks: Number(q.marks),
      options: q.options.map((o) => ({ label: o.label.trim(), correct: !!o.correct })),
    })),
  }
}

const isInt = (v) => /^-?\d+$/.test(String(v).trim())
const noHtml = (s) => /[<>]/.test(s)

/** Totals for the summary panel: question count, marks, and marks per topic. */
export function summarise(form) {
  const topics = new Map()
  let marks = 0
  for (const q of form.questions) {
    const m = isInt(q.marks) ? Number(q.marks) : 0
    marks += m
    const t = q.topic.trim() || 'General'
    topics.set(t, (topics.get(t) || 0) + m)
  }
  return { count: form.questions.length, marks, topics: [...topics].map(([topic, value]) => ({ topic, marks: value })) }
}

/**
 * Checks the form the way the server will. `publish` adds the rules that only apply when going live
 * (at least one question, the window still ahead). Returns { ok, errors } where errors is
 * { title?, instructions?, durationMinutes?, passPercent?, negativeMarking?, opensAt?, closesAt?, questions?: { [key]: {...} }, general? }.
 */
export function validate(form, { publish = false, now = Date.now() } = {}) {
  const e = {}
  const title = form.title.trim()
  if (!title) e.title = 'Give the exam a title.'
  else if (title.length < 3) e.title = 'The title needs at least 3 characters.'
  else if (title.length > LIMITS.title) e.title = `Keep the title under ${LIMITS.title} characters.`
  else if (noHtml(title)) e.title = 'Must not contain < or >.'

  if (form.instructions.length > LIMITS.instructions) e.instructions = `Keep the instructions under ${LIMITS.instructions} characters.`
  else if (noHtml(form.instructions)) e.instructions = 'Must not contain < or >.'

  const [dMin, dMax] = LIMITS.duration
  if (!isInt(form.durationMinutes) || Number(form.durationMinutes) < dMin || Number(form.durationMinutes) > dMax) e.durationMinutes = `Enter whole minutes from ${dMin} to ${dMax}.`
  const [pMin, pMax] = LIMITS.pass
  const pass = Number(form.passPercent)
  if (String(form.passPercent).trim() === '' || !Number.isFinite(pass) || pass < pMin || pass > pMax) e.passPercent = `Enter a pass mark from ${pMin} to ${pMax}.`
  const neg = Number(form.negativeMarking)
  if (!Number.isFinite(neg) || neg < 0 || neg > 1) e.negativeMarking = 'Choose how wrong answers are marked.'

  const opens = fromDatetimeLocal(form.opensAt)
  const closes = fromDatetimeLocal(form.closesAt)
  if (!opens) e.opensAt = 'Choose when the exam opens.'
  if (!closes) e.closesAt = 'Choose when the exam closes.'
  else if (opens && new Date(closes) <= new Date(opens)) e.closesAt = 'The exam must close after it opens.'
  else if (publish && new Date(closes).getTime() <= now) e.closesAt = 'The closing time must be in the future to publish.'

  const qErrors = {}
  if (form.questions.length > LIMITS.questions) e.general = `An exam can have at most ${LIMITS.questions} questions.`
  if (publish && form.questions.length === 0) e.general = 'Add at least one question before publishing.'
  const [mMin, mMax] = LIMITS.marks
  const [oMin, oMax] = LIMITS.options
  for (const q of form.questions) {
    const qe = {}
    const prompt = q.prompt.trim()
    if (!prompt) qe.prompt = 'Write the question.'
    else if (prompt.length > LIMITS.prompt) qe.prompt = `Keep the question under ${LIMITS.prompt} characters.`
    // < and > are fine in a question or an option: code needs them, and they are only ever shown as plain text.
    if (q.topic.trim().length > LIMITS.topic) qe.topic = `Keep the topic under ${LIMITS.topic} characters.`
    else if (noHtml(q.topic)) qe.topic = 'Must not contain < or >.'
    if (!isInt(q.marks) || Number(q.marks) < mMin || Number(q.marks) > mMax) qe.marks = `${mMin} to ${mMax}.`
    if (q.options.length < oMin || q.options.length > oMax) qe.options = `A question needs ${oMin} to ${oMax} options.`
    const labels = {}
    for (const o of q.options) {
      const label = o.label.trim()
      if (!label) labels[o.key] = 'This option is empty.'
      else if (label.length > LIMITS.option) labels[o.key] = `Keep it under ${LIMITS.option} characters.`
    }
    if (Object.keys(labels).length) qe.labels = labels
    const correct = q.options.filter((o) => o.correct).length
    if (!qe.options) {
      if (q.kind === 'SINGLE' && correct !== 1) qe.options = 'Choose exactly one correct option.'
      else if (q.kind === 'MULTIPLE' && correct < 1) qe.options = 'Tick at least one correct option.'
    }
    if (Object.keys(qe).length) qErrors[q.key] = qe
  }
  if (Object.keys(qErrors).length) e.questions = qErrors

  return { ok: Object.keys(e).length === 0, errors: e }
}

/** Maps API fieldErrors onto the form: top-level names directly, "questions[0].prompt" style paths onto that question. */
export function mapServerErrors(form, fieldErrors = []) {
  const top = {}
  const questions = {}
  const rest = []
  const known = new Set(['title', 'instructions', 'durationMinutes', 'passPercent', 'negativeMarking', 'opensAt', 'closesAt'])
  for (const { field, message } of fieldErrors) {
    const m = /^questions\[(\d+)]\.(\w+)/.exec(field || '')
    if (m && form.questions[Number(m[1])]) {
      const key = form.questions[Number(m[1])].key
      const prop = ['prompt', 'topic', 'marks', 'options'].includes(m[2]) ? m[2] : 'prompt'
      questions[key] = { ...(questions[key] || {}), [prop]: message }
    } else if (known.has(field)) top[field] = message
    else rest.push(message)
  }
  return { errors: { ...top, ...(Object.keys(questions).length ? { questions } : {}) }, rest }
}
