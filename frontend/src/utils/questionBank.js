import { recruiterExamService } from '../services/examService'
import { NEGATIVE_MARKING } from './recruiterExams'
import { nextKey } from './examBuilder'
import { TECH_TOPIC, pickMatching } from './skillMatch'

/** Helpers behind the built-in question bank and exam templates. Shapes are described with the question-bank API. */

export const TOPIC_ORDER = ['Quantitative Aptitude', 'Logical Reasoning', 'Verbal Ability', 'Coding & Technical']
/** About this share of every template slot is HARD, where the pool allows. */
export const HARD_SHARE = 0.7

export const DEFAULT_INSTRUCTIONS = [
  'Read every question carefully before you answer.',
  'The timer starts when you press Start. When time runs out your answers are submitted automatically.',
  'Some questions allow more than one correct answer. They are marked "Select all that apply".',
  'Leaving a question unanswered never costs marks. Where wrong answers carry negative marking, it is shown before you start.',
  'Stay on this tab. Switching tabs or windows is recorded and shown to the recruiter.',
  'Work on your own, with no outside help. Good luck!',
].join('\n')

// ------------------------------------------------------------------ loading (one request per page load)

let cache = null
let inflight = null

/** The bank if it has already been fetched, so a dialog can open instantly. */
export const getCachedBank = () => cache
export function resetBankCache() { cache = null; inflight = null }

/** Fetches the bank once; a failure is never cached, so Retry really retries. */
export function loadBank() {
  if (cache) return Promise.resolve(cache)
  if (!inflight) {
    inflight = Promise.resolve().then(() => recruiterExamService.questionBank())
      .then((data) => {
        cache = { questions: Array.isArray(data?.questions) ? data.questions : [], templates: Array.isArray(data?.templates) ? data.templates : [] }
        return cache
      })
      .finally(() => { inflight = null })
  }
  return inflight
}

// ------------------------------------------------------------------ pure helpers

/** Fisher-Yates on a copy. `random` is injectable so tests are deterministic. */
export function shuffled(list, random = Math.random) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** `want` questions from a pool, about 70% HARD and the rest MEDIUM where it allows, then whatever remains. */
function pickFrom(pool, want, random) {
  const hard = shuffled(pool.filter((q) => q.difficulty === 'HARD'), random)
  const rest = shuffled(pool.filter((q) => q.difficulty !== 'HARD'), random)
  const chosen = hard.slice(0, Math.min(Math.round(want * HARD_SHARE), hard.length))
  chosen.push(...rest.slice(0, want - chosen.length))                       // medium fills the rest
  if (chosen.length < want) chosen.push(...hard.filter((q) => !chosen.includes(q)).slice(0, want - chosen.length)) // then leftover hard
  return chosen
}

/**
 * Picks questions for a template. For each composition slot, in order: draw without repeats from that topic,
 * about 70% HARD and the rest MEDIUM where the pool allows, falling back to whatever remains. Nothing is picked
 * twice across slots. Returns the questions topic by topic plus any slot the bank could not fill.
 *
 * `options.skills` (the job's skill names) makes the Coding & Technical slot prefer questions that test those skills:
 * at least half of the slot, rounded up, comes from matching questions when enough exist (spread across the skills),
 * and the rest from the general pool.
 */
export function sampleQuestions(bank, composition, random = Math.random, options = {}) {
  const skills = options.skills || []
  const used = new Set()
  const questions = []
  const shortfalls = []
  for (const slot of composition || []) {
    const want = Math.max(0, Math.floor(Number(slot.count) || 0))
    const pool = bank.filter((q) => q.topic === slot.topic && !used.has(q.id))
    let chosen = []
    if (slot.topic === TECH_TOPIC && skills.length > 0 && want > 0) {
      const preferred = pickMatching(pool, skills, Math.ceil(want / 2), { random, hardShare: HARD_SHARE })
      const taken = new Set(preferred.map((q) => q.id))
      chosen = [...preferred, ...pickFrom(pool.filter((q) => !taken.has(q.id)), want - preferred.length, random)]
    } else {
      chosen = pickFrom(pool, want, random)
    }
    chosen.forEach((q) => used.add(q.id))
    questions.push(...shuffled(chosen, random))
    if (chosen.length < want) shortfalls.push({ topic: slot.topic, wanted: want, got: chosen.length })
  }
  return { questions, shortfalls }
}

/** "Quantitative Aptitude 12, Logical Reasoning 10" in the order the topics first appear. */
export function describeTopics(questions) {
  const counts = new Map()
  for (const q of questions) counts.set(q.topic, (counts.get(q.topic) || 0) + 1)
  return [...counts].map(([topic, n]) => `${topic} ${n}`).join(', ')
}

export function templateSize(template) {
  return (template?.composition || []).reduce((sum, s) => sum + (Number(s.count) || 0), 0)
}

/** [{ topic, count }] for the filter chips, in the usual topic order. */
export function topicCounts(questions) {
  const counts = new Map()
  for (const q of questions) counts.set(q.topic, (counts.get(q.topic) || 0) + 1)
  const rank = (t) => { const i = TOPIC_ORDER.indexOf(t); return i === -1 ? TOPIC_ORDER.length : i }
  return [...counts].map(([topic, count]) => ({ topic, count })).sort((a, b) => rank(a.topic) - rank(b.topic))
}

export function subtopicsOf(questions, topic) {
  return [...new Set(questions.filter((q) => !topic || q.topic === topic).map((q) => q.subtopic).filter(Boolean))].sort((a, b) => a.localeCompare(b))
}

export function filterBank(questions, { topic = '', subtopic = '', difficulty = '', q = '' } = {}) {
  const needle = q.trim().toLowerCase()
  return questions.filter((x) => (!topic || x.topic === topic)
    && (!subtopic || x.subtopic === subtopic)
    && (!difficulty || x.difficulty === difficulty)
    && (!needle || (x.prompt || '').toLowerCase().includes(needle)))
}

/** Two prompts count as the same when they only differ in spacing or case. */
export const normalisePrompt = (text) => String(text || '').trim().replace(/\s+/g, ' ').toLowerCase()

/**
 * What makes a question "the same one" for the already-added check: its text and its set of options.
 * The text alone is not enough, because several questions share a stem ("Choose the grammatically correct sentence.")
 * and differ only in the options.
 */
export const questionKey = (prompt, options = []) =>
  `${normalisePrompt(prompt)}||${(options || []).map((o) => normalisePrompt(o && o.label)).sort().join('|')}`

/** A bank question in the builder's shape, with fresh keys so it can be added more than once across exams. */
export function bankToQuestion(bq) {
  return {
    key: nextKey('q'),
    topic: bq.topic,
    prompt: bq.prompt,
    kind: bq.kind,
    marks: bq.marks,
    options: (bq.options || []).map((o) => ({ key: nextKey('o'), label: o.label, correct: !!o.correct })),
  }
}

/** The builder's select only knows a few wrong-answer penalties; map a template's value to the nearest. */
export function nearestNegativeMarking(value) {
  const v = Number(value)
  if (!Number.isFinite(v)) return '0'
  return NEGATIVE_MARKING.reduce((best, o) => (Math.abs(Number(o.value) - v) < Math.abs(Number(best.value) - v) ? o : best)).value
}
