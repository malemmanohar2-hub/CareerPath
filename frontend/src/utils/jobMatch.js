/** Pure helpers for the job match card, the skills-in-demand widget and the resume-fit panel (docs/API_ADVANCED.md sections 1 and 2). */

export const PRACTICE_TOPICS = {
  technical: 'Coding & Technical',
  quant: 'Quantitative Aptitude',
  logic: 'Logical Reasoning',
  verbal: 'Verbal Ability',
}

export const VERDICTS = {
  STRONG: { label: 'Strong match', tone: 'success', ring: 'text-emerald-600' },
  GOOD: { label: 'Good match', tone: 'info', ring: 'text-sky-600' },
  PARTIAL: { label: 'Partial match', tone: 'warning', ring: 'text-amber-600' },
  LOW: { label: 'Low match', tone: 'danger', ring: 'text-red-600' },
}

/** The verdict implied by a 0-100 score (same cut-offs as the server): 80 strong, 60 good, 35 partial, below that low. */
export function verdictForScore(score) {
  const s = Number(score) || 0
  return s >= 80 ? 'STRONG' : s >= 60 ? 'GOOD' : s >= 35 ? 'PARTIAL' : 'LOW'
}

/** Label and tone for a verdict. An unknown or missing verdict falls back to the one the score implies. */
export function verdictMeta(verdict, score) {
  return VERDICTS[verdict] || VERDICTS[verdictForScore(score)]
}

const names = (list) => (Array.isArray(list) ? list : [])
  .map((s) => (typeof s === 'string' ? s : s?.name))
  .filter((n) => typeof n === 'string' && n.trim())

/** The server's answer with every list guaranteed to be an array and the score clamped to 0-100, so the card never has to guard. */
export function normalizeMatch(raw) {
  if (!raw || typeof raw !== 'object') return null
  const score = Math.max(0, Math.min(100, Math.round(Number(raw.score) || 0)))
  return {
    jobId: raw.jobId,
    score,
    verdict: VERDICTS[raw.verdict] ? raw.verdict : verdictForScore(score),
    matched: names(raw.matched),
    missing: names(raw.missing),
    bonus: names(raw.bonus),
    eligibility: raw.eligibility || 'NOT_VERIFIED',
    headline: typeof raw.headline === 'string' ? raw.headline : '',
    tips: (Array.isArray(raw.tips) ? raw.tips : []).filter((t) => typeof t === 'string' && t.trim()).slice(0, 4),
    practiceTopics: (Array.isArray(raw.practiceTopics) ? raw.practiceTopics : []).filter((t) => typeof t === 'string' && t.trim()),
  }
}

/** /student/practice with the topics pre-selected (`?topics=A,B`). No topics means a plain link. */
export function practiceLink(topics) {
  const list = (topics || []).filter(Boolean)
  return list.length ? `/student/practice?topics=${encodeURIComponent(list.join(','))}` : '/student/practice'
}

const VERBAL = /\b(communicat|english|writing|presentation|verbal|negotiat|public speaking|grammar|vocabulary)/i
const LOGIC = /\b(reasoning|logic|puzzle|problem[ -]solving|analytical|critical thinking)/i
const QUANT = /\b(math|quantitative|statistic|numerical|accounting|finance|probability|aptitude|calculus|algebra)/i

/** The practice topic that best fits a skill: the same simple keyword rules the server uses for `practiceTopics`. */
export function topicForSkill(skill) {
  const s = String(skill || '')
  if (VERBAL.test(s)) return PRACTICE_TOPICS.verbal
  if (LOGIC.test(s)) return PRACTICE_TOPICS.logic
  if (QUANT.test(s)) return PRACTICE_TOPICS.quant
  return PRACTICE_TOPICS.technical
}

/** The distinct practice topics for a list of skill names, in order of first appearance. */
export const topicsForSkills = (skills) => [...new Set((skills || []).map(topicForSkill))]

/**
 * Rows for the "Skills in demand" bars: the top `limit` skills, each with a width relative to the most wanted one
 * (the top skill is always full width, so differences are easy to see even when counts are small).
 */
export function demandRows(insights, limit = 6) {
  const list = (Array.isArray(insights?.inDemand) ? insights.inDemand : []).filter((r) => r && r.skill)
  const max = Math.max(1, ...list.map((r) => Number(r.jobs) || 0))
  return list.slice(0, limit).map((r) => ({
    skill: r.skill,
    jobs: Number(r.jobs) || 0,
    have: !!r.have,
    pct: Math.max(6, Math.round(((Number(r.jobs) || 0) / max) * 100)),
  }))
}

/** The gaps to close (at most `limit`), each with the practice topic that would help. */
export function gapRows(insights, limit = 5) {
  return (Array.isArray(insights?.gaps) ? insights.gaps : []).filter((r) => r && r.skill).slice(0, limit)
    .map((r) => ({ skill: r.skill, jobs: Number(r.jobs) || 0, topic: topicForSkill(r.skill) }))
}

/** "3 jobs" / "1 job". */
export const jobsLabel = (n) => `${n} ${n === 1 ? 'job' : 'jobs'}`

/** The resume-fit block of the analysis answer, made safe to render. Null when the answer has none. */
export function normalizeJobFit(raw) {
  const fit = raw?.jobFit
  if (!fit || typeof fit !== 'object') return null
  const strings = (l) => (Array.isArray(l) ? l : []).filter((x) => typeof x === 'string' && x.trim())
  return {
    jobId: fit.jobId,
    jobTitle: fit.jobTitle || '',
    company: fit.company || '',
    score: Math.max(0, Math.min(100, Math.round(Number(fit.score) || 0))),
    keywordsFound: strings(fit.keywordsFound),
    keywordsMissing: strings(fit.keywordsMissing),
    advice: strings(fit.advice),
  }
}

/** The open jobs offered in the resume-fit picker, from a paged browse answer ({ items: [{ job }] }) or a plain list. */
export function jobOptions(page) {
  const items = Array.isArray(page) ? page : Array.isArray(page?.items) ? page.items : []
  return items
    .map((v) => v?.job || v)
    .filter((j) => j && j.id != null && j.title)
    .map((j) => ({ value: String(j.id), label: j.companyName ? `${j.title} - ${j.companyName}` : j.title }))
}
