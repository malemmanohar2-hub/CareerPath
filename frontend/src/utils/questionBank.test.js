import { beforeEach, describe, expect, it, vi } from 'vitest'
import { bankQuestion, makeBank, seeded } from '../test/examBankFixture'
import {
  bankToQuestion, describeTopics, filterBank, getCachedBank, loadBank, nearestNegativeMarking, normalisePrompt, questionKey, resetBankCache,
  sampleQuestions, shuffled, subtopicsOf, templateSize, topicCounts,
} from './questionBank'

const h = vi.hoisted(() => ({ calls: 0, fail: null, data: null }))
vi.mock('../services/examService', () => ({
  recruiterExamService: { questionBank: async () => { h.calls++; if (h.fail) throw h.fail; return JSON.parse(JSON.stringify(h.data)) } },
}))

/** n questions of one topic: `hard` HARD ones and the rest MEDIUM. */
const pool = (topic, prefix, hard, medium) => [
  ...Array.from({ length: hard }, (_, i) => bankQuestion(`${prefix}-H${i}`, topic, 'HARD')),
  ...Array.from({ length: medium }, (_, i) => bankQuestion(`${prefix}-M${i}`, topic, 'MEDIUM')),
]
const hardCount = (qs) => qs.filter((q) => q.difficulty === 'HARD').length

describe('sampleQuestions', () => {
  it('draws the requested number per topic, topic by topic, in composition order', () => {
    const { questions, shortfalls } = sampleQuestions(makeBank().questions, [
      { topic: 'Logical Reasoning', count: 3 }, { topic: 'Quantitative Aptitude', count: 4 }, { topic: 'Coding & Technical', count: 2 },
    ], seeded(7))
    expect(shortfalls).toEqual([])
    expect(questions).toHaveLength(9)
    expect(questions.map((q) => q.topic)).toEqual([
      ...Array(3).fill('Logical Reasoning'), ...Array(4).fill('Quantitative Aptitude'), ...Array(2).fill('Coding & Technical'),
    ])
  })

  it('never picks a question twice, even when a topic appears in two slots', () => {
    const bank = makeBank().questions
    const { questions } = sampleQuestions(bank, [{ topic: 'Verbal Ability', count: 3 }, { topic: 'Verbal Ability', count: 3 }], seeded(3))
    expect(questions).toHaveLength(6)
    expect(new Set(questions.map((q) => q.id)).size).toBe(6)
    const all = sampleQuestions(bank, [{ topic: 'Quantitative Aptitude', count: 12 }, { topic: 'Logical Reasoning', count: 8 }], seeded(9)).questions
    expect(new Set(all.map((q) => q.id)).size).toBe(20)
  })

  it('aims for about 70% hard and 30% medium', () => {
    const bank = pool('Quantitative Aptitude', 'QA', 30, 30)
    for (const [count, hard] of [[10, 7], [20, 14], [5, 4], [4, 3], [1, 1]]) {
      const { questions } = sampleQuestions(bank, [{ topic: 'Quantitative Aptitude', count }], seeded(count))
      expect(questions).toHaveLength(count)
      expect(hardCount(questions)).toBe(hard)
    }
  })

  it('falls back to what is left when one difficulty runs short', () => {
    const topic = 'Quantitative Aptitude'
    const fewHard = sampleQuestions(pool(topic, 'A', 2, 20), [{ topic, count: 10 }], seeded(1)).questions
    expect(fewHard).toHaveLength(10)
    expect(hardCount(fewHard)).toBe(2) // all the hard there are, then medium
    const fewMedium = sampleQuestions(pool(topic, 'B', 20, 1), [{ topic, count: 10 }], seeded(1)).questions
    expect(fewMedium).toHaveLength(10)
    expect(hardCount(fewMedium)).toBe(9) // 7 hard, the one medium, then more hard
  })

  it('returns what exists, and says which slot fell short, when the pool is smaller than the request', () => {
    const bank = [...pool('Verbal Ability', 'VA', 2, 1), ...pool('Logical Reasoning', 'LR', 5, 5)]
    const { questions, shortfalls } = sampleQuestions(bank, [{ topic: 'Verbal Ability', count: 8 }, { topic: 'Logical Reasoning', count: 4 }, { topic: 'Coding & Technical', count: 3 }], seeded(2))
    expect(questions.filter((q) => q.topic === 'Verbal Ability')).toHaveLength(3)
    expect(questions.filter((q) => q.topic === 'Logical Reasoning')).toHaveLength(4)
    expect(shortfalls).toEqual([{ topic: 'Verbal Ability', wanted: 8, got: 3 }, { topic: 'Coding & Technical', wanted: 3, got: 0 }])
  })

  it('ignores a zero, missing or invalid count and an empty composition', () => {
    const bank = makeBank().questions
    expect(sampleQuestions(bank, [{ topic: 'Verbal Ability', count: 0 }, { topic: 'Verbal Ability' }, { topic: 'Verbal Ability', count: 'x' }]).questions).toEqual([])
    expect(sampleQuestions(bank, []).questions).toEqual([])
    expect(sampleQuestions(bank, undefined).questions).toEqual([])
  })

  it('uses the random function it is given: repeatable, and different for a different source', () => {
    const bank = makeBank().questions
    const slot = [{ topic: 'Quantitative Aptitude', count: 6 }]
    const ids = (seed) => sampleQuestions(bank, slot, seeded(seed)).questions.map((q) => q.id)
    expect(ids(5)).toEqual(ids(5))
    expect([11, 12, 13, 14].map(ids).some((x) => x.join() !== ids(5).join())).toBe(true)
  })

  it('does not change the bank it samples from', () => {
    const bank = makeBank().questions
    const before = JSON.stringify(bank)
    sampleQuestions(bank, [{ topic: 'Verbal Ability', count: 4 }], seeded(1))
    expect(JSON.stringify(bank)).toBe(before)
  })
})

describe('bank helpers', () => {
  it('shuffles a copy without losing anything', () => {
    const list = [1, 2, 3, 4, 5, 6]
    const out = shuffled(list, seeded(4))
    expect(out).not.toBe(list)
    expect([...out].sort()).toEqual(list)
    expect(list).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('describes the topics of a set of questions', () => {
    const qs = [bankQuestion('1', 'Verbal Ability', 'HARD'), bankQuestion('2', 'Coding & Technical', 'HARD'), bankQuestion('3', 'Verbal Ability', 'MEDIUM')]
    expect(describeTopics(qs)).toBe('Verbal Ability 2, Coding & Technical 1')
    expect(describeTopics([])).toBe('')
  })

  it('counts a template\'s questions', () => {
    expect(templateSize({ composition: [{ topic: 'a', count: 4 }, { topic: 'b', count: '6' }] })).toBe(10)
    expect(templateSize({})).toBe(0)
  })

  it('counts questions per topic in the usual order and lists subtopics', () => {
    const { questions } = makeBank()
    expect(topicCounts(questions)).toEqual([
      { topic: 'Quantitative Aptitude', count: 12 }, { topic: 'Logical Reasoning', count: 8 }, { topic: 'Verbal Ability', count: 6 }, { topic: 'Coding & Technical', count: 10 },
    ])
    expect(topicCounts([...questions, bankQuestion('X', 'Brand new topic', 'HARD')]).at(-1)).toEqual({ topic: 'Brand new topic', count: 1 })
    expect(subtopicsOf(questions, 'Verbal Ability')).toEqual(['Grammar'])
    expect(subtopicsOf(questions, 'Coding & Technical')).toEqual(['Complexity', 'Output prediction'])
    expect(subtopicsOf(questions, '')).toContain('Seating')
  })

  it('filters by topic, subtopic, difficulty and text', () => {
    const { questions } = makeBank()
    expect(filterBank(questions, {})).toHaveLength(36)
    expect(filterBank(questions, { topic: 'Verbal Ability' })).toHaveLength(6)
    expect(filterBank(questions, { topic: 'Verbal Ability', difficulty: 'HARD' })).toHaveLength(4)
    expect(filterBank(questions, { topic: 'Coding & Technical', subtopic: 'Complexity' }).every((q) => q.subtopic === 'Complexity')).toBe(true)
    expect(filterBank(questions, { q: '  QUESTION 7 ' }).map((q) => q.id)).toEqual(['QA-007', 'LR-007', 'CT-007']) // case and edge spaces ignored
    expect(filterBank(questions, { q: 'print(len' }).map((q) => q.id)).toEqual(['CT-001'])
    expect(filterBank(questions, { q: 'no such text' })).toEqual([])
  })

  it('treats prompts that differ only in spacing or case as the same question', () => {
    expect(normalisePrompt('  What is   2+2?\n')).toBe(normalisePrompt('what is 2+2?'))
    expect(normalisePrompt(null)).toBe('')
  })

  it('tells questions apart by text and options, because several share a stem', () => {
    const stem = 'Choose the grammatically correct sentence.'
    const a = [{ label: 'He go home.' }, { label: 'He goes home.' }]
    const b = [{ label: 'She do it.' }, { label: 'She does it.' }]
    expect(questionKey(stem, a)).not.toBe(questionKey(stem, b))
    expect(questionKey(stem, a)).toBe(questionKey('  Choose the   grammatically CORRECT sentence. ', [...a].reverse()))
    expect(questionKey('x', undefined)).toBe(questionKey('x', []))
  })

  it('turns a bank question into a builder question with fresh keys', () => {
    const bq = bankQuestion('QA-001', 'Quantitative Aptitude', 'HARD', { marks: 3, kind: 'MULTIPLE' })
    const a = bankToQuestion(bq)
    const b = bankToQuestion(bq)
    expect(a).toMatchObject({ topic: 'Quantitative Aptitude', prompt: bq.prompt, kind: 'MULTIPLE', marks: 3 })
    expect(a.options.map(({ label, correct }) => ({ label, correct }))).toEqual(bq.options)
    expect(a).not.toHaveProperty('id')
    expect(a).not.toHaveProperty('explanation')
    expect(a.key).not.toBe(b.key)
    expect(a.options[0].key).not.toBe(b.options[0].key)
  })

  it('maps a template\'s wrong-answer penalty onto the nearest choice in the form', () => {
    expect(nearestNegativeMarking(0)).toBe('0')
    expect(nearestNegativeMarking(0.25)).toBe('0.25')
    expect(nearestNegativeMarking(0.3333333)).toBe('0.33')
    expect(nearestNegativeMarking(0.45)).toBe('0.5')
    expect(nearestNegativeMarking(1)).toBe('1')
    expect(nearestNegativeMarking('nonsense')).toBe('0')
  })
})

describe('loading the bank', () => {
  beforeEach(() => { resetBankCache(); h.calls = 0; h.fail = null; h.data = makeBank() })

  it('asks the server once, however many callers and however often', async () => {
    expect(getCachedBank()).toBeNull()
    const [a, b] = await Promise.all([loadBank(), loadBank()])
    expect(a).toBe(b)
    expect(await loadBank()).toBe(a)
    expect(h.calls).toBe(1)
    expect(getCachedBank()).toBe(a)
    expect(a.questions).toHaveLength(36)
    expect(a.templates).toHaveLength(4)
  })

  it('does not remember a failure, so a retry asks again', async () => {
    h.fail = new Error('down')
    await expect(loadBank()).rejects.toThrow('down')
    expect(getCachedBank()).toBeNull()
    h.fail = null
    expect((await loadBank()).questions).toHaveLength(36)
    expect(h.calls).toBe(2)
  })

  it('copes with a response that has no lists', async () => {
    h.data = {}
    expect(await loadBank()).toEqual({ questions: [], templates: [] })
  })
})
