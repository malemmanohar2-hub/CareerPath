import { describe, expect, it } from 'vitest'
import {
  HISTORY_KEY, HISTORY_LIMIT, bestScore, buildAnswers, cleanHistory, filterReview, formatElapsed, historyEntry, loadHistory,
  nextSelection, optionState, paletteStatus, reviewCounts, saveSession, topicsLabel, unansweredCount, weakTopics,
} from './practice'

const memory = (initial = {}) => {
  const data = { ...initial }
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v) }, removeItem: (k) => { delete data[k] } }
}
const entry = (day, percent, topics = ['Quantitative Aptitude']) => ({ at: `2026-11-${String(day).padStart(2, '0')}T10:00:00Z`, percent, topics, total: 10, correct: Math.round(percent / 10) })

describe('history', () => {
  it('is empty when nothing is stored, the store is corrupt, or storage throws', () => {
    expect(loadHistory(memory())).toEqual([])
    expect(loadHistory(memory({ [HISTORY_KEY]: '{not json' }))).toEqual([])
    expect(loadHistory(memory({ [HISTORY_KEY]: '{"a":1}' }))).toEqual([])
    expect(loadHistory({ getItem: () => { throw new Error('blocked') } })).toEqual([])
    expect(loadHistory(null)).toEqual([])
  })

  it('drops malformed rows and sorts newest first', () => {
    const rows = [entry(1, 40), { nope: true }, entry(3, 90), { at: 'garbage', percent: 5 }, entry(2, 60), null]
    expect(cleanHistory(rows).map((r) => r.percent)).toEqual([90, 60, 40])
  })

  it('keeps the last 10 sessions only', () => {
    const store = memory()
    let list = []
    for (let d = 1; d <= 14; d++) list = saveSession(entry(d, d * 5), store)
    expect(list).toHaveLength(HISTORY_LIMIT)
    expect(list[0].percent).toBe(70)
    expect(list.at(-1).percent).toBe(25)
    expect(JSON.parse(store.data[HISTORY_KEY])).toHaveLength(HISTORY_LIMIT)
  })

  it('still returns the new list when saving fails', () => {
    const broken = { getItem: () => null, setItem: () => { throw new Error('quota') } }
    expect(saveSession(entry(1, 50), broken)).toHaveLength(1)
  })

  it('builds an entry from a check result', () => {
    const e = historyEntry({ percent: 69.6, total: 10, correctCount: 7 }, ['Logical Reasoning'], new Date('2026-11-06T08:00:00Z'))
    expect(e).toEqual({ at: '2026-11-06T08:00:00.000Z', topics: ['Logical Reasoning'], percent: 70, total: 10, correct: 7 })
  })

  it('finds the best score, or null for no history', () => {
    expect(bestScore([])).toBeNull()
    expect(bestScore([entry(1, 40), entry(2, 85), entry(3, 60)])).toBe(85)
  })
})

describe('weakTopics', () => {
  const by = [
    { topic: 'Quant', percent: 40, max: 8 },
    { topic: 'Verbal', percent: 90, max: 6 },
    { topic: 'Logic', percent: 40, max: 10 },
    { topic: 'Data', percent: 100, max: 4 },
    { topic: 'Coding', percent: 75, max: 6 },
  ]
  it('returns the lowest percentages first, never a perfect topic, at most three', () => {
    expect(weakTopics(by)).toEqual(['Logic', 'Quant', 'Coding'])
  })
  it('respects a limit', () => expect(weakTopics(by, 1)).toEqual(['Logic']))
  it('is empty when everything is perfect or there is nothing', () => {
    expect(weakTopics([{ topic: 'A', percent: 100, max: 2 }])).toEqual([])
    expect(weakTopics(undefined)).toEqual([])
  })
})

describe('answers and palette', () => {
  const qs = [{ id: 'A', kind: 'SINGLE' }, { id: 'B', kind: 'MULTIPLE' }, { id: 'C', kind: 'SINGLE' }]

  it('single choice replaces, multiple choice toggles', () => {
    expect(nextSelection('SINGLE', ['x'], 'y')).toEqual(['y'])
    expect(nextSelection('SINGLE', [], 'y')).toEqual(['y'])
    expect(nextSelection('MULTIPLE', ['x'], 'y')).toEqual(['x', 'y'])
    expect(nextSelection('MULTIPLE', ['x', 'y'], 'x')).toEqual(['y'])
  })

  it('marks current, answered and unanswered questions', () => {
    expect(paletteStatus(qs, { A: ['1'] }, 1)).toEqual(['answered', 'current', 'unanswered'])
    expect(paletteStatus(qs, { A: [], B: ['z'] }, 0)).toEqual(['current', 'answered', 'unanswered'])
  })

  it('counts unanswered questions', () => {
    expect(unansweredCount(qs, {})).toBe(3)
    expect(unansweredCount(qs, { A: ['a'], C: ['c'] })).toBe(1)
  })

  it('builds the check body with empty selections for skipped questions', () => {
    expect(buildAnswers(qs, { A: ['a'] })).toEqual([
      { questionId: 'A', selected: ['a'] }, { questionId: 'B', selected: [] }, { questionId: 'C', selected: [] },
    ])
  })
})

describe('review helpers', () => {
  const items = [
    { questionId: 1, correct: true, skipped: false },
    { questionId: 2, correct: false, skipped: false },
    { questionId: 3, correct: false, skipped: true },
  ]
  it('filters all, wrong (answered but not right) and skipped', () => {
    expect(filterReview(items, 'all')).toHaveLength(3)
    expect(filterReview(items, 'wrong').map((i) => i.questionId)).toEqual([2])
    expect(filterReview(items, 'skipped').map((i) => i.questionId)).toEqual([3])
    expect(reviewCounts(items)).toEqual({ all: 3, wrong: 1, skipped: 1 })
  })
  it('names each option state', () => {
    expect(optionState({ correct: true, selected: true })).toBe('correct-picked')
    expect(optionState({ correct: true, selected: false })).toBe('correct-missed')
    expect(optionState({ correct: false, selected: true })).toBe('wrong-picked')
    expect(optionState({ correct: false, selected: false })).toBe('plain')
  })
})

describe('formatting', () => {
  it('formats elapsed time', () => {
    expect(formatElapsed(0)).toBe('00:00')
    expect(formatElapsed(65000)).toBe('01:05')
    expect(formatElapsed(3725000)).toBe('1:02:05')
    expect(formatElapsed(-5)).toBe('00:00')
  })
  it('summarises topics', () => {
    expect(topicsLabel([])).toBe('All topics')
    expect(topicsLabel(['A', 'B'])).toBe('A, B')
    expect(topicsLabel(['A', 'B', 'C', 'D'])).toBe('A, B +2')
  })
})
