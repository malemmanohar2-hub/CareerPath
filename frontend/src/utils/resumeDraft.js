/**
 * Pure logic for the Resume Builder: the draft shape (docs/API_ASSISTANT.md section 2), limits, normalising what the server
 * sends, sanitising what is sent back, list editing (add / remove / move), counts and completeness.
 *
 * In the browser every list entry carries a private `_id` so React keeps the right row when rows are moved; sanitizeDraft()
 * removes it again. Bullets, skill items and achievements are plain strings.
 */

export const TEMPLATES = [
  { id: 'classic', label: 'Classic', blurb: 'Centred serif heading, ruled sections' },
  { id: 'modern', label: 'Modern', blurb: 'Navy header band, accent headings, skill chips' },
  { id: 'compact', label: 'Compact', blurb: 'Dense, small type: fits more on one page' },
]
const TEMPLATE_IDS = TEMPLATES.map((t) => t.id)

export const LIMITS = {
  education: 8, skills: 10, items: 30, projects: 10, experience: 10, certifications: 10, achievements: 10,
  bullets: 8, links: 6, bulletChars: 300, summaryChars: 700, field: 200,
}
export const SUMMARY_WORDS = { min: 25, max: 80 }

let seq = 0
const uid = () => `r${++seq}`

export const newLink = () => ({ _id: uid(), label: '', url: '' })
export const newEducation = () => ({ _id: uid(), institution: '', degree: '', field: '', startYear: '', endYear: '', grade: '' })
export const newSkillGroup = () => ({ _id: uid(), category: '', items: [] })
export const newProject = () => ({ _id: uid(), name: '', tech: '', link: '', bullets: [] })
export const newExperience = () => ({ _id: uid(), company: '', role: '', start: '', end: '', bullets: [] })
export const newCertification = () => ({ _id: uid(), name: '', issuer: '', year: '' })

/** What a new row of each list looks like. */
export const FACTORIES = {
  education: newEducation, skills: newSkillGroup, projects: newProject, experience: newExperience,
  certifications: newCertification, links: newLink, achievements: () => '', bullets: () => '',
}

export const emptyDraft = () => ({
  template: 'classic',
  personal: { fullName: '', headline: '', email: '', phone: '', location: '', links: [] },
  summary: '',
  education: [], skills: [], projects: [], experience: [], certifications: [], achievements: [],
})

// ---------------------------------------------------------------------------------------------------------------- text

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/g

/** Typing filter: the server rejects `<` and `>`, so they never get into the draft (newlines stay while typing). */
export const cleanInput = (value) => String(value ?? '').replace(/[<>]/g, '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')

const oneLine = (value, max) => String(value ?? '').replace(/[<>]/g, '').replace(CONTROL, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
const text = (value, max = LIMITS.field) => (typeof value === 'string' || typeof value === 'number' ? oneLine(value, max) : '')

export const wordCount = (value) => String(value ?? '').trim().split(/\s+/).filter(Boolean).length

/** 'empty' | 'short' | 'good' | 'long' against the 25-80 word target. */
export function summaryStatus(value) {
  const n = wordCount(value)
  return n === 0 ? 'empty' : n < SUMMARY_WORDS.min ? 'short' : n > SUMMARY_WORDS.max ? 'long' : 'good'
}

/** Why a link is not usable, or null. Empty is fine (the row is simply dropped on save). */
export function urlProblem(value) {
  const v = String(value ?? '').trim()
  if (!v) return null
  if (/^https?:\/\/[^\s<>]+$/i.test(v)) {
    try { new URL(v); return null } catch { return 'That is not a valid web address.' }
  }
  return 'Start the link with http:// or https://'
}

/** A usable http(s) URL from what was typed ("github.com/me" becomes https://github.com/me), or ''. */
export function toUrl(value) {
  const v = String(value ?? '').trim().replace(CONTROL, '')
  if (!v) return ''
  const candidate = /^https?:\/\//i.test(v) ? v : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(v) ? `https://${v}` : ''
  return candidate && !urlProblem(candidate) ? candidate.slice(0, LIMITS.field) : ''
}

const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' } }

// ----------------------------------------------------------------------------------------------------------- normalise

const arr = (v) => (Array.isArray(v) ? v : [])
const strings = (v, max, count, chars = LIMITS.field) => arr(v).filter((s) => typeof s === 'string' || typeof s === 'number').map((s) => oneLine(s, chars)).filter(Boolean).slice(0, count).slice(0, max)

/** Anything the server may send (or null) as a complete, well-formed draft with ids, limits applied. */
export function normaliseDraft(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}
  const p = r.personal && typeof r.personal === 'object' ? r.personal : {}
  const bullets = (v) => strings(v, LIMITS.bullets, LIMITS.bullets, LIMITS.bulletChars)
  return {
    template: TEMPLATE_IDS.includes(r.template) ? r.template : 'classic',
    personal: {
      fullName: text(p.fullName), headline: text(p.headline), email: text(p.email), phone: text(p.phone), location: text(p.location),
      links: arr(p.links).filter((l) => l && typeof l === 'object').slice(0, LIMITS.links).map((l) => ({ _id: uid(), label: text(l.label), url: text(l.url) })),
    },
    summary: typeof r.summary === 'string' ? cleanInput(r.summary).slice(0, LIMITS.summaryChars) : '',
    education: arr(r.education).filter((e) => e && typeof e === 'object').slice(0, LIMITS.education).map((e) => ({
      _id: uid(), institution: text(e.institution), degree: text(e.degree), field: text(e.field), startYear: text(e.startYear), endYear: text(e.endYear), grade: text(e.grade),
    })),
    skills: arr(r.skills).filter((g) => g && typeof g === 'object').slice(0, LIMITS.skills).map((g) => ({ _id: uid(), category: text(g.category), items: strings(g.items, LIMITS.items, LIMITS.items, 80) })),
    projects: arr(r.projects).filter((x) => x && typeof x === 'object').slice(0, LIMITS.projects).map((x) => ({ _id: uid(), name: text(x.name), tech: text(x.tech), link: text(x.link), bullets: bullets(x.bullets) })),
    experience: arr(r.experience).filter((x) => x && typeof x === 'object').slice(0, LIMITS.experience).map((x) => ({ _id: uid(), company: text(x.company), role: text(x.role), start: text(x.start), end: text(x.end), bullets: bullets(x.bullets) })),
    certifications: arr(r.certifications).filter((c) => c && typeof c === 'object').slice(0, LIMITS.certifications).map((c) => ({ _id: uid(), name: text(c.name), issuer: text(c.issuer), year: text(c.year) })),
    achievements: strings(r.achievements, LIMITS.achievements, LIMITS.achievements),
  }
}

// ------------------------------------------------------------------------------------------------------------ sanitise

const anyText = (...v) => v.some((s) => String(s ?? '').trim() !== '')

/**
 * The body for PUT /students/resume-builder: no private ids, trimmed one-line strings without `<`, `>` or control characters,
 * empty rows and bullets dropped, links only when they are http(s), everything within the server's limits.
 */
export function sanitizeDraft(draft) {
  const d = normaliseDraft(draft) // also enforces limits and types
  const dropEmpty = (list, ...keys) => list.filter((e) => anyText(...keys.map((k) => (Array.isArray(e[k]) ? e[k].join('') : e[k]))))
  const strip = ({ _id, ...rest }) => rest // eslint-disable-line no-unused-vars
  const links = d.personal.links.map((l) => ({ label: l.label, url: toUrl(l.url) })).filter((l) => l.url).map((l) => ({ label: l.label || hostOf(l.url), url: l.url }))
  const dedupe = (items) => items.filter((s, i) => items.findIndex((x) => x.toLowerCase() === s.toLowerCase()) === i)
  return {
    template: d.template,
    personal: { fullName: d.personal.fullName, headline: d.personal.headline, email: d.personal.email, phone: d.personal.phone, location: d.personal.location, links },
    summary: oneLine(d.summary, LIMITS.summaryChars),
    education: dropEmpty(d.education, 'institution', 'degree', 'field', 'startYear', 'endYear', 'grade').map(strip),
    skills: dropEmpty(d.skills, 'category', 'items').map((g) => ({ category: g.category, items: dedupe(g.items) })),
    projects: dropEmpty(d.projects, 'name', 'tech', 'link', 'bullets')
      .map((x) => ({ name: x.name, tech: x.tech, link: toUrl(x.link), bullets: x.bullets }))
      .filter((x) => anyText(x.name, x.tech, x.link, x.bullets.join(''))), // a row holding only an unusable link is nothing
    experience: dropEmpty(d.experience, 'company', 'role', 'start', 'end', 'bullets').map(strip),
    certifications: dropEmpty(d.certifications, 'name', 'issuer', 'year').map(strip),
    achievements: d.achievements,
  }
}

/** A string that changes exactly when the sendable content changes (to tell "edited" from "same"). */
export const draftSignature = (draft) => JSON.stringify(sanitizeDraft(draft))

/** True when there is nothing a student would lose by overwriting the draft (the template choice does not count). */
export function isEmpty(draft) {
  const s = sanitizeDraft(draft)
  const p = s.personal
  return !anyText(p.fullName, p.headline, p.email, p.phone, p.location, s.summary) && p.links.length === 0
    && !s.education.length && !s.skills.length && !s.projects.length && !s.experience.length && !s.certifications.length && !s.achievements.length
}

/** Why "Use as my resume" is unavailable, or null. The server answers 409 for a draft without a name or content. */
export function publishBlocker(draft) {
  if (!String(draft?.personal?.fullName ?? '').trim()) return 'Add your full name to publish.'
  if (isEmpty({ ...draft, personal: { ...draft.personal, fullName: '' } })) return 'Add some content to publish.' // a name alone is not a resume
  return null
}

// ------------------------------------------------------------------------------------------------------------- lists

export const getIn = (obj, path) => path.reduce((o, k) => (o == null ? undefined : o[k]), obj)

/** Immutable set at a path such as ['projects', 0, 'bullets', 1]. */
export function setIn(obj, path, value) {
  if (!path.length) return value
  const [k, ...rest] = path
  const copy = Array.isArray(obj) ? [...obj] : { ...obj }
  copy[k] = setIn(obj?.[k], rest, value)
  return copy
}

/** Most rows a list may hold, by the name of the list (the last step of its path). */
export const maxFor = (path) => LIMITS[path[path.length - 1]] ?? Infinity

export function moveInArray(list, index, delta) {
  const to = index + delta
  if (index < 0 || index >= list.length || to < 0 || to >= list.length || delta === 0) return list
  const next = [...list]
  const [item] = next.splice(index, 1)
  next.splice(to, 0, item)
  return next
}

/** Appends `item` (default: a fresh row for that list) unless the list is full. Returns the same draft when nothing changed. */
export function addItem(draft, path, item) {
  const list = getIn(draft, path) || []
  if (list.length >= maxFor(path)) return draft
  const made = item !== undefined ? item : FACTORIES[path[path.length - 1]]?.() ?? ''
  return setIn(draft, path, [...list, made])
}

export function removeItem(draft, path, index) {
  const list = getIn(draft, path) || []
  if (index < 0 || index >= list.length) return draft
  return setIn(draft, path, list.filter((_, i) => i !== index))
}

export function moveItem(draft, path, index, delta) {
  const list = getIn(draft, path) || []
  const next = moveInArray(list, index, delta)
  return next === list ? draft : setIn(draft, path, next)
}

// ----------------------------------------------------------------------------------------------------------- counts

export const countSkills = (draft) => (draft.skills || []).reduce((n, g) => n + (g.items?.length || 0), 0)
export const countBullets = (draft) => [...(draft.projects || []), ...(draft.experience || [])].reduce((n, e) => n + (e.bullets?.filter((b) => b.trim()).length || 0), 0)

export const REQUIRED_SECTIONS = ['personal', 'summary', 'education', 'skills', 'projects']
export const SECTION_KEYS = ['personal', 'summary', 'education', 'skills', 'projects', 'experience', 'certifications', 'achievements']

/** Which sections count as complete, for the ticks and the progress line. */
export function completeness(draft) {
  const has = (v) => String(v ?? '').trim() !== ''
  const sections = {
    personal: has(draft.personal?.fullName) && has(draft.personal?.email) && has(draft.personal?.phone),
    summary: summaryStatus(draft.summary) === 'good',
    education: (draft.education || []).some((e) => has(e.institution) && has(e.degree)),
    skills: countSkills(draft) >= 6,
    projects: (draft.projects || []).some((p) => has(p.name) && p.bullets?.some(has)),
    experience: (draft.experience || []).some((e) => has(e.company) && has(e.role)),
    certifications: (draft.certifications || []).some((c) => has(c.name)),
    achievements: (draft.achievements || []).some(has),
  }
  const done = REQUIRED_SECTIONS.filter((k) => sections[k]).length
  return { sections, done, total: REQUIRED_SECTIONS.length, percent: Math.round((done / REQUIRED_SECTIONS.length) * 100) }
}

// ------------------------------------------------------------------------------------------------------ text and size

/** The whole resume as plain lines (what a keyword check would read). */
export function draftToPlainText(draft) {
  const s = sanitizeDraft(draft)
  const lines = []
  const p = s.personal
  lines.push(p.fullName, p.headline, [p.email, p.phone, p.location].filter(Boolean).join(' | '), ...p.links.map((l) => `${l.label} ${l.url}`))
  if (s.summary) lines.push('Summary', s.summary)
  if (s.education.length) lines.push('Education', ...s.education.map((e) => [e.degree, e.field, e.institution, [e.startYear, e.endYear].filter(Boolean).join('-'), e.grade].filter(Boolean).join(', ')))
  if (s.skills.length) lines.push('Skills', ...s.skills.map((g) => [g.category && `${g.category}:`, g.items.join(', ')].filter(Boolean).join(' ')))
  if (s.projects.length) lines.push('Projects', ...s.projects.flatMap((x) => [[x.name, x.tech].filter(Boolean).join(' - '), ...x.bullets]))
  if (s.experience.length) lines.push('Experience', ...s.experience.flatMap((x) => [[x.role, x.company, [x.start, x.end].filter(Boolean).join('-')].filter(Boolean).join(', '), ...x.bullets]))
  if (s.certifications.length) lines.push('Certifications', ...s.certifications.map((c) => [c.name, c.issuer, c.year].filter(Boolean).join(', ')))
  if (s.achievements.length) lines.push('Achievements', ...s.achievements)
  return lines.filter(Boolean).join('\n')
}

// Rough capacity of one A4 page, in printed lines, per template. Only a fallback: the preview measures its real height when it can.
const PAGE_LINES = { classic: 54, modern: 50, compact: 66 }
const LINE_CHARS = { classic: 98, modern: 94, compact: 118 }

/** How many A4 pages the draft will roughly fill (at least 1), estimated from text length. */
export function estimatePages(draft, template = draft?.template || 'classic') {
  const s = sanitizeDraft(draft)
  const chars = LINE_CHARS[template] || 96
  const wrap = (str, width = chars) => Math.max(1, Math.ceil(String(str).length / width))
  let lines = 4 + (s.personal.links.length ? 1 : 0)
  if (s.summary) lines += 2 + wrap(s.summary)
  if (s.education.length) lines += 2 + s.education.length * 2
  if (s.skills.length) lines += 2 + s.skills.reduce((n, g) => n + wrap(`${g.category}: ${g.items.join(', ')}`), 0)
  for (const list of [s.projects, s.experience]) {
    if (list.length) lines += 2 + list.reduce((n, e) => n + 2 + e.bullets.reduce((m, b) => m + wrap(b, chars - 4), 0), 0)
  }
  if (s.certifications.length) lines += 2 + s.certifications.length
  if (s.achievements.length) lines += 2 + s.achievements.reduce((n, a) => n + wrap(a, chars - 4), 0)
  return Math.max(1, Math.ceil(lines / (PAGE_LINES[template] || 54)))
}

// ---------------------------------------------------------------------------------------------------------------- review

export const GRADES = {
  STRONG: { label: 'Strong', tone: 'success' },
  GOOD: { label: 'Good', tone: 'info' },
  NEEDS_WORK: { label: 'Needs work', tone: 'warning' },
}

/** The review answer made safe to render: score 0-100, a known grade, arrays that are arrays, keywords null unless a job was used. */
export function normaliseReview(raw) {
  if (!raw || typeof raw !== 'object') return null
  const score = Math.max(0, Math.min(100, Math.round(Number(raw.score) || 0)))
  const strs = (l) => (Array.isArray(l) ? l : []).filter((s) => typeof s === 'string' && s.trim())
  const kw = raw.keywords && typeof raw.keywords === 'object' ? raw.keywords : null
  return {
    score,
    grade: GRADES[raw.grade] ? raw.grade : score >= 80 ? 'STRONG' : score >= 55 ? 'GOOD' : 'NEEDS_WORK',
    checks: (Array.isArray(raw.checks) ? raw.checks : []).filter((c) => c && typeof c.message === 'string').map((c, i) => ({ id: String(c.id ?? i), ok: !!c.ok, message: c.message })),
    keywords: kw ? { found: strs(kw.found), missing: strs(kw.missing) } : null,
    tips: strs(raw.tips),
    mode: raw.mode === 'AI' ? 'AI' : 'BASIC',
    aiSummary: typeof raw.aiSummary === 'string' && raw.aiSummary.trim() ? raw.aiSummary.trim() : null,
  }
}
