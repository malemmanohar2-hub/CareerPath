import { describe, expect, it } from 'vitest'
import {
  buildPayloadMessages, cleanText, HERO_QUESTIONS, keepable, loadHistory, MAX_CHARS, MAX_KEPT, MAX_SENT, PAGES, pageForPath, saveHistory,
  SUGGESTIONS, suggestionsFor, validateInput,
} from './assistant'

const turn = (role, content, extra = {}) => ({ id: `${role}-${content}`, role, content, ...extra })
const memory = () => {
  const m = new Map()
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), map: m }
}

describe('pageForPath', () => {
  it.each([
    ['/student', 'dashboard'], ['/student/', 'dashboard'],
    ['/student/resume', 'resume'], ['/student/resume/builder', 'resume'],
    ['/student/practice', 'practice'],
    ['/student/jobs', 'jobs'], ['/student/jobs/12', 'jobs'], ['/student/saved', 'jobs'], ['/student/applications', 'jobs'], ['/student/companies/3', 'jobs'],
    ['/student/exams', 'exams'], ['/student/exams/4', 'exams'],
    ['/student/interviews', 'interviews'],
    ['/student/profile', 'other'], ['/student/settings', 'other'], ['/recruiter', 'other'], ['', 'other'],
  ])('%s -> %s', (path, page) => expect(pageForPath(path)).toBe(page))

  it('only ever returns a page the contract allows', () => {
    for (const p of ['/student', '/student/resume', '/student/x', '/x']) expect(PAGES).toContain(pageForPath(p))
  })
})

describe('suggestions', () => {
  it('has about four chips for every page, and a fallback', () => {
    for (const p of PAGES) expect(SUGGESTIONS[p].length, p).toBe(4)
    expect(suggestionsFor('nope')).toBe(SUGGESTIONS.other)
  })
  it('puts the required dashboard questions first', () => {
    expect(SUGGESTIONS.dashboard).toEqual([
      'How do I improve my placement readiness?', 'Explain time complexity with an example',
      'How should I introduce myself in an HR interview?', 'What is the STAR method?',
    ])
    expect(HERO_QUESTIONS).toHaveLength(3)
  })
})

describe('input rules', () => {
  it('cleans line endings and control characters', () => {
    expect(cleanText('  a\r\nb\u0000\u0007c\td  ')).toBe('a\nbc\td')
  })
  it('validates empty, ok and too long', () => {
    expect(validateInput('  ').ok).toBe(false)
    expect(validateInput('hi')).toEqual({ ok: true, text: 'hi', error: null })
    expect(validateInput('x'.repeat(MAX_CHARS)).ok).toBe(true)
    expect(validateInput('x'.repeat(MAX_CHARS + 1)).ok).toBe(false)
  })
})

describe('buildPayloadMessages', () => {
  it('keeps a normal conversation as it is', () => {
    expect(buildPayloadMessages([turn('user', 'a'), turn('assistant', 'b'), turn('user', 'c')])).toEqual([
      { role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }, { role: 'user', content: 'c' },
    ])
  })
  it('skips failed, streaming and empty turns', () => {
    const out = buildPayloadMessages([turn('user', 'a'), turn('assistant', 'oops', { error: 'x' }), turn('assistant', '', { streaming: true }), turn('user', '   '), turn('user', 'b')])
    expect(out).toEqual([{ role: 'user', content: 'b' }])
  })
  it('makes consecutive messages of one role collapse to the later one', () => {
    expect(buildPayloadMessages([turn('user', 'a'), turn('user', 'b'), turn('assistant', 'c'), turn('assistant', 'd'), turn('user', 'e')]).map((m) => m.content)).toEqual(['b', 'd', 'e'])
  })
  it('starts with the student and ends with the student', () => {
    expect(buildPayloadMessages([turn('assistant', 'hello'), turn('user', 'q'), turn('assistant', 'a')])).toEqual([{ role: 'user', content: 'q' }])
    expect(buildPayloadMessages([turn('assistant', 'only')])).toEqual([])
    expect(buildPayloadMessages(null)).toEqual([])
  })
  it('sends at most 20 messages and never starts with an answer', () => {
    const many = Array.from({ length: 41 }, (_, i) => turn(i % 2 ? 'assistant' : 'user', `m${i}`)) // ends with user
    const out = buildPayloadMessages(many)
    expect(out.length).toBeLessThanOrEqual(MAX_SENT)
    expect(out[0].role).toBe('user')
    expect(out[out.length - 1].content).toBe('m40')
    out.forEach((m, i) => { if (i) expect(m.role).not.toBe(out[i - 1].role) })
  })
  it('clips over-long answers to the contract limit', () => {
    const [u, a, q] = buildPayloadMessages([turn('user', 'a'), turn('assistant', 'x'.repeat(9000)), turn('user', 'b')])
    expect(u.content).toBe('a')
    expect(a.content).toHaveLength(MAX_CHARS)
    expect(q.content).toBe('b')
  })
})

describe('browser history', () => {
  it('keeps only finished, successful turns, newest 40, starting with the student', () => {
    const msgs = Array.from({ length: 50 }, (_, i) => turn(i % 2 ? 'assistant' : 'user', `m${i}`))
    msgs.push(turn('assistant', 'bad', { error: 'x' }), turn('assistant', 'live', { streaming: true }))
    const kept = keepable(msgs)
    expect(kept.length).toBeLessThanOrEqual(MAX_KEPT)
    expect(kept[0].role).toBe('user')
    expect(kept.some((m) => m.content === 'bad' || m.content === 'live')).toBe(false)
    expect(Object.keys(kept[0]).sort()).toEqual(['content', 'id', 'role'])
  })
  it('saves and loads per user, and empties the key when nothing is left', () => {
    const s = memory()
    saveHistory(1, [turn('user', 'q'), turn('assistant', 'a')], s)
    expect(loadHistory(1, s).map((m) => m.content)).toEqual(['q', 'a'])
    expect(loadHistory(2, s)).toEqual([])
    saveHistory(1, [], s)
    expect(s.map.size).toBe(0)
  })
  it('treats corrupt, wrong-shaped or blocked storage as empty', () => {
    const s = memory()
    s.setItem('campushire.assistant.history.1', 'nope')
    expect(loadHistory(1, s)).toEqual([])
    s.setItem('campushire.assistant.history.1', JSON.stringify({ messages: [{ role: 'system', content: 'x' }, null, { role: 'user', content: 5 }] }))
    expect(loadHistory(1, s)).toEqual([])
    const blocked = { getItem() { throw new Error('denied') }, setItem() { throw new Error('denied') }, removeItem() { throw new Error('denied') } }
    expect(loadHistory(1, blocked)).toEqual([])
    expect(() => saveHistory(1, [turn('user', 'q')], blocked)).not.toThrow()
  })
})
