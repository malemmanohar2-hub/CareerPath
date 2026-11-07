import { describe, expect, it } from 'vitest'
import { blankForm, cloneQuestion, formFromExam, mapServerErrors, newOption, newQuestion, summarise, toPayload, validate } from './examBuilder'
import { csvCell, fmtDuration, fmtPercent, resultsCsv } from './recruiterExams'

const NOW = new Date('2026-11-06T10:00:00Z').getTime()

const goodQuestion = (over = {}) => newQuestion({
  prompt: 'What is 2 + 2?', topic: 'Aptitude', marks: 2,
  options: [newOption({ label: '3' }), newOption({ label: '4', correct: true }), newOption({ label: '5' })], ...over,
})
const goodForm = (over = {}) => ({ ...blankForm(7, 'Backend Engineer', NOW), title: 'Backend test', questions: [goodQuestion()], ...over })

describe('exam builder rules', () => {
  it('starts with a sensible blank form that is not yet valid', () => {
    const f = blankForm(7, 'Backend Engineer', NOW)
    expect(f).toMatchObject({ jobId: 7, title: 'Backend Engineer - online assessment', durationMinutes: 20, passPercent: 50, negativeMarking: '0', shuffle: true })
    expect(f.questions).toHaveLength(1)
    const { ok, errors } = validate(f, { now: NOW })
    expect(ok).toBe(false)
    expect(Object.keys(errors.questions)).toHaveLength(1)
  })

  it('accepts a complete exam', () => {
    expect(validate(goodForm(), { publish: true, now: NOW })).toEqual({ ok: true, errors: {} })
  })

  it('checks the title, duration, pass mark and negative marking', () => {
    const { errors } = validate(goodForm({ title: ' ', durationMinutes: '4', passPercent: '101', negativeMarking: '2' }), { now: NOW })
    expect(errors).toMatchObject({ title: expect.any(String), durationMinutes: expect.stringContaining('5 to 240'), passPercent: expect.stringContaining('1 to 100'), negativeMarking: expect.any(String) })
    expect(validate(goodForm({ durationMinutes: '240' }), { now: NOW }).ok).toBe(true)
    expect(validate(goodForm({ durationMinutes: '60.5' }), { now: NOW }).errors.durationMinutes).toBeTruthy()
  })

  it('refuses angle brackets in titles and instructions but allows them in code questions', () => {
    const f = goodForm({ title: 'a <b>', instructions: '<script>' })
    f.questions[0].prompt = 'if (a < b && c > d) { }'
    f.questions[0].options[0].label = 'a -> b'
    const { errors } = validate(f, { now: NOW })
    expect(errors.title).toMatch(/< or >/)
    expect(errors.instructions).toMatch(/< or >/)
    expect(errors.questions).toBeUndefined()
  })

  it('needs a closing time after the opening time, and in the future to publish', () => {
    const f = goodForm({ opensAt: '2026-12-02T10:00', closesAt: '2026-12-01T10:00' })
    expect(validate(f, { now: NOW }).errors.closesAt).toMatch(/after it opens/)
    const past = goodForm({ opensAt: '2026-01-01T10:00', closesAt: '2026-01-02T10:00' })
    expect(validate(past, { now: NOW }).ok).toBe(true) // a draft may sit in the past
    expect(validate(past, { publish: true, now: NOW }).errors.closesAt).toMatch(/future/)
    expect(validate(goodForm({ opensAt: '', closesAt: '' }), { now: NOW }).errors).toMatchObject({ opensAt: expect.any(String), closesAt: expect.any(String) })
  })

  it('needs at least one question to publish but not to save a draft', () => {
    const none = goodForm({ questions: [] })
    expect(validate(none, { now: NOW }).ok).toBe(true)
    expect(validate(none, { publish: true, now: NOW }).errors.general).toMatch(/at least one question/)
  })

  it('checks each question: text, marks, option count and the correct answers', () => {
    const q = goodQuestion()
    const check = (over) => validate(goodForm({ questions: [{ ...q, ...over }] }), { now: NOW }).errors.questions?.[q.key]
    expect(check({ prompt: '  ' }).prompt).toBeTruthy()
    expect(check({ marks: '0' }).marks).toBeTruthy()
    expect(check({ marks: '21' }).marks).toBeTruthy()
    expect(check({ options: q.options.slice(0, 1) }).options).toMatch(/2 to 6/)
    expect(check({ options: [...q.options, ...q.options, newOption({ label: 'x' })] }).options).toMatch(/2 to 6/)
    expect(check({ options: q.options.map((o) => ({ ...o, correct: false })) }).options).toMatch(/exactly one/)
    expect(check({ options: q.options.map((o) => ({ ...o, correct: true })) }).options).toMatch(/exactly one/)
    expect(check({ kind: 'MULTIPLE', options: q.options.map((o) => ({ ...o, correct: false })) }).options).toMatch(/at least one/)
    expect(check({ kind: 'MULTIPLE', options: q.options.map((o) => ({ ...o, correct: true })) })).toBeUndefined()
    const blankOption = [...q.options.slice(0, 2), newOption({ label: ' ' })]
    expect(Object.values(check({ options: blankOption }).labels)).toEqual(['This option is empty.'])
  })

  it('allows at most 100 questions', () => {
    const many = Array.from({ length: 101 }, () => goodQuestion())
    expect(validate(goodForm({ questions: many }), { now: NOW }).errors.general).toMatch(/100/)
  })

  it('builds the API body: trimmed text, numbers, ISO times, default topic', () => {
    const q = goodQuestion({ topic: '  ', prompt: ' What? ', marks: '3' })
    q.options[1].label = ' four '
    const body = toPayload(goodForm({ title: ' Test ', instructions: ' Read. ', durationMinutes: '45', passPercent: '60', negativeMarking: '0.25', opensAt: '2026-12-01T10:00', closesAt: '2026-12-02T10:00', questions: [q] }))
    expect(body).toMatchObject({ jobId: 7, title: 'Test', instructions: 'Read.', durationMinutes: 45, passPercent: 60, negativeMarking: 0.25, shuffle: true })
    expect(body.opensAt).toMatch(/^2026-12-01T\d\d:\d\d:00\.000Z$/)
    expect(body.questions).toEqual([{ topic: 'General', prompt: 'What?', kind: 'SINGLE', marks: 3, options: [{ label: '3', correct: false }, { label: 'four', correct: true }, { label: '5', correct: false }] }])
    expect(body.questions[0]).not.toHaveProperty('key')
  })

  it('round-trips an exam from the API into the form', () => {
    const form = formFromExam({
      jobId: 7, title: 'T', instructions: null, durationMinutes: 30, passPercent: 40, negativeMarking: 0.5, shuffle: false, opensAt: '2026-12-01T10:00:00Z', closesAt: '2026-12-02T10:00:00Z',
      questions: [{ id: 5, topic: 'Verbal', prompt: 'P', kind: 'MULTIPLE', marks: 2, options: [{ id: 9, label: 'A', correct: true }, { id: 10, label: 'B', correct: false }] }],
    })
    expect(form).toMatchObject({ jobId: 7, instructions: '', negativeMarking: '0.5', shuffle: false })
    expect(form.questions[0]).toMatchObject({ key: 'q5', topic: 'Verbal', kind: 'MULTIPLE', options: [{ key: 'o9', correct: true }, { key: 'o10', correct: false }] })
    expect(validate(form, { now: NOW }).errors.questions).toBeUndefined()
  })

  it('totals marks per topic', () => {
    const f = goodForm({ questions: [goodQuestion({ topic: 'Aptitude', marks: 2 }), goodQuestion({ topic: 'Aptitude', marks: '3' }), goodQuestion({ topic: ' ', marks: 1 })] })
    expect(summarise(f)).toEqual({ count: 3, marks: 6, topics: [{ topic: 'Aptitude', marks: 5 }, { topic: 'General', marks: 1 }] })
  })

  it('clones a question with fresh keys', () => {
    const q = goodQuestion()
    const c = cloneQuestion(q)
    expect(c.key).not.toBe(q.key)
    expect(c.options.map((o) => o.key)).not.toEqual(q.options.map((o) => o.key))
    expect(c.options.map((o) => o.label)).toEqual(q.options.map((o) => o.label))
  })

  it('maps server field errors onto the form', () => {
    const f = goodForm()
    const out = mapServerErrors(f, [
      { field: 'title', message: 'Title taken' },
      { field: 'questions[0].prompt', message: 'Too vague' },
      { field: 'jobId', message: 'Job already has an exam' },
    ])
    expect(out.errors.title).toBe('Title taken')
    expect(out.errors.questions[f.questions[0].key]).toEqual({ prompt: 'Too vague' })
    expect(out.rest).toEqual(['Job already has an exam'])
  })
})

describe('exam display helpers', () => {
  it('formats percentages and durations', () => {
    expect(fmtPercent(62.54)).toBe('62.5%')
    expect(fmtPercent(70)).toBe('70%')
    expect(fmtPercent(null)).toBe('-')
    expect(fmtDuration(750)).toBe('12 min 30 s')
    expect(fmtDuration(120)).toBe('2 min')
    expect(fmtDuration(45)).toBe('45 s')
    expect(fmtDuration(null)).toBe('-')
  })

  it('stops a spreadsheet treating a cell as a formula', () => {
    expect(csvCell('=SUM(A1)')).toBe(`"'=SUM(A1)"`)
    expect(csvCell('@home')).toBe(`"'@home"`)
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    expect(csvCell(null)).toBe('""')
    expect(csvCell(12.5)).toBe('"12.5"')
  })

  it('exports results without any answer key', () => {
    const csv = resultsCsv([{ studentName: 'Ana', studentEmail: 'a@x.co', department: 'CSE', cgpa: 8.1, status: 'SUBMITTED', score: 12, maxScore: 20, percent: 60, passed: true,
      timeTakenSeconds: 600, tabSwitches: 1, applicationStatus: 'ASSESSMENT', topics: [{ topic: 'Aptitude', earned: 4, max: 6 }], correctOptionIds: [1] }])
    const [header, row] = csv.split('\r\n')
    expect(header).toContain('"Name","Email"')
    expect(row).toContain('"Ana","a@x.co","CSE","8.1","Submitted","12","20","60","Passed","600","1","ASSESSMENT","Aptitude: 4/6"')
    expect(csv).not.toContain('correct')
  })
})
