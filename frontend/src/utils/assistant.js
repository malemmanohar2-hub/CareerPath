/** Pure helpers for the CampusHire Assistant: limits, page hints, suggested questions, request building and the browser history. */

// docs/API_ASSISTANT.md: 1-20 messages, roles alternate and start and end with the student, each at most 4000 characters.
export const MAX_CHARS = 4000
export const MAX_SENT = 20
export const MAX_KEPT = 40

export const PAGES = ['dashboard', 'resume', 'practice', 'jobs', 'exams', 'interviews', 'other']

/** The `page` hint for the route the student is on. */
export function pageForPath(pathname = '') {
  const p = String(pathname).replace(/\/+$/, '') || '/'
  if (p === '/student') return 'dashboard'
  if (/^\/student\/resume(\/|$)/.test(p)) return 'resume'
  if (/^\/student\/practice(\/|$)/.test(p)) return 'practice'
  if (/^\/student\/(jobs|saved|companies|applications)(\/|$)/.test(p)) return 'jobs'
  if (/^\/student\/exams(\/|$)/.test(p)) return 'exams'
  if (/^\/student\/(interviews|mock-interview)(\/|$)/.test(p)) return 'interviews'
  return 'other'
}

export const SUGGESTIONS = {
  dashboard: [
    'How do I improve my placement readiness?',
    'Explain time complexity with an example',
    'How should I introduce myself in an HR interview?',
    'What is the STAR method?',
  ],
  resume: [
    'How do I write a strong resume summary?',
    'How do I describe a college project on my resume?',
    'Should I include my CGPA on my resume?',
    'What makes a resume ATS-friendly?',
  ],
  practice: [
    'Give me a trick for percentage problems',
    'How do I solve time and work questions quickly?',
    'Explain the difference between permutations and combinations',
    'How should I prepare for logical reasoning?',
  ],
  jobs: [
    'How does eligibility work for a job?',
    'How do I choose which jobs to apply for?',
    'What should I check before I apply?',
    'How can I stand out when many students apply?',
  ],
  exams: [
    'How do online exams work on CampusHire?',
    'What happens if my connection drops during an exam?',
    'How is negative marking calculated?',
    'Any tips to manage time in a timed test?',
  ],
  interviews: [
    'How do I prepare for a video interview?',
    'What are common HR interview questions?',
    'How do I answer "Tell me about yourself"?',
    'What should I ask the interviewer?',
  ],
  other: [
    'How do I use CampusHire to get placed?',
    'Explain time complexity with an example',
    'What is the STAR method?',
    'How do I prepare for a technical interview?',
  ],
}

export const suggestionsFor = (page) => SUGGESTIONS[page] || SUGGESTIONS.other

/** The three sample questions on the dashboard hero card. */
export const HERO_QUESTIONS = SUGGESTIONS.dashboard.slice(1)

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g

/** Text as the server will accept it: LF line breaks, no control characters, no leading or trailing blank space. */
export const cleanText = (value) => String(value ?? '').replace(/\r\n?/g, '\n').replace(CONTROL, '').trim()

/** { ok, text, error } for what the student typed. */
export function validateInput(value) {
  const text = cleanText(value)
  if (!text) return { ok: false, text, error: 'Type a question first.' }
  if (text.length > MAX_CHARS) return { ok: false, text, error: `Messages can be at most ${MAX_CHARS.toLocaleString('en-US')} characters. Yours has ${text.length.toLocaleString('en-US')}.` }
  return { ok: true, text, error: null }
}

const clip = (s) => (s.length > MAX_CHARS ? `${s.slice(0, MAX_CHARS - 1)}…` : s)

/**
 * The `messages` array for the request from a conversation: only real turns (no failed or empty ones), roles forced to
 * alternate (when two of the same role meet, the later one wins), starting with and ending in the student's message,
 * at most MAX_SENT long, each at most MAX_CHARS. Returns [] when there is no student message at all.
 */
export function buildPayloadMessages(messages) {
  const turns = []
  for (const m of Array.isArray(messages) ? messages : []) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || m.error || m.streaming) continue
    const content = cleanText(m.content)
    if (!content) continue
    const turn = { role: m.role, content: clip(content) }
    if (turns.length && turns[turns.length - 1].role === turn.role) turns[turns.length - 1] = turn
    else turns.push(turn)
  }
  while (turns.length && turns[turns.length - 1].role !== 'user') turns.pop()
  let out = turns.slice(-MAX_SENT)
  while (out.length && out[0].role !== 'user') out = out.slice(1)
  return out
}

/** What is worth keeping in the browser: finished, successful turns, newest MAX_KEPT, starting with a student message. */
export function keepable(messages) {
  let list = (Array.isArray(messages) ? messages : [])
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && !m.error && !m.streaming && typeof m.content === 'string' && m.content.trim())
    .map(({ id, role, content }) => ({ id, role, content }))
    .slice(-MAX_KEPT)
  while (list.length && list[0].role !== 'user') list = list.slice(1)
  return list
}

const storageOf = (storage) => {
  if (storage) return storage
  try { return globalThis.localStorage || null } catch { return null }
}

export const historyKey = (userId) => `campushire.assistant.history.${userId ?? 'anon'}`
export const profileKey = (userId) => `campushire.assistant.profile.${userId ?? 'anon'}`

/** Reads the saved conversation; a missing, blocked or corrupt store is an empty conversation. */
export function loadHistory(userId, storage) {
  try {
    const raw = storageOf(storage)?.getItem(historyKey(userId))
    const parsed = raw ? JSON.parse(raw) : null
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.messages) ? parsed.messages : []
    return keepable(list.map((m, i) => ({ id: m?.id || `h${i}`, role: m?.role, content: m?.content })))
  } catch {
    return []
  }
}

export function saveHistory(userId, messages, storage) {
  try {
    const s = storageOf(storage)
    const list = keepable(messages)
    if (!s) return
    if (list.length) s.setItem(historyKey(userId), JSON.stringify({ v: 1, messages: list }))
    else s.removeItem(historyKey(userId))
  } catch { /* private mode or full: the conversation just is not remembered */ }
}

export function clearHistory(userId, storage) {
  try { storageOf(storage)?.removeItem(historyKey(userId)) } catch { /* nothing to clear */ }
}

/** "Use my profile to personalise answers": on unless the student switched it off. */
export function loadIncludeProfile(userId, storage) {
  try { return storageOf(storage)?.getItem(profileKey(userId)) !== 'off' } catch { return true }
}

export function saveIncludeProfile(userId, value, storage) {
  try { storageOf(storage)?.setItem(profileKey(userId), value ? 'on' : 'off') } catch { /* not remembered */ }
}
