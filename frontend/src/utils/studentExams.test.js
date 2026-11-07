import { describe, expect, it } from 'vitest'
import { formatClock, formatDuration, formatMarks, formatSpan, isWaiting, liveState, negativeMarkingText, paceText, penaltyHint, timeTaken } from './studentExams'

const NOW = Date.parse('2026-11-10T10:00:00Z')
const at = (ms) => new Date(NOW + ms).toISOString()

describe('liveState', () => {
  it('moves an upcoming exam to open once its window starts', () => {
    const exam = { state: 'UPCOMING', opensAt: at(60000), closesAt: at(3600000) }
    expect(liveState(exam, NOW)).toBe('UPCOMING')
    expect(liveState(exam, NOW + 60000)).toBe('OPEN')
  })

  it('moves an exam that was never started to missed once the window closes', () => {
    expect(liveState({ state: 'OPEN', opensAt: at(-1000), closesAt: at(1000) }, NOW + 1000)).toBe('MISSED')
    expect(liveState({ state: 'UPCOMING', opensAt: at(1000), closesAt: at(2000) }, NOW + 5000)).toBe('MISSED')
  })

  it('leaves states the server decides alone', () => {
    const base = { opensAt: at(-9000), closesAt: at(-1000) }
    expect(liveState({ ...base, state: 'IN_PROGRESS' }, NOW)).toBe('IN_PROGRESS')
    expect(liveState({ ...base, state: 'SUBMITTED' }, NOW)).toBe('SUBMITTED')
    expect(liveState({ ...base, state: 'MISSED' }, NOW)).toBe('MISSED')
  })

  it('knows which states are waiting for the student', () => {
    expect(['OPEN', 'IN_PROGRESS'].every(isWaiting)).toBe(true)
    expect(['UPCOMING', 'SUBMITTED', 'MISSED'].some(isWaiting)).toBe(false)
  })
})

describe('time formatting', () => {
  it('formats a countdown', () => {
    expect(formatClock(65000)).toBe('01:05')
    expect(formatClock(3725000)).toBe('1:02:05')
    expect(formatClock(0)).toBe('00:00')
    expect(formatClock(-5000)).toBe('00:00')
    expect(formatClock(1)).toBe('00:01') // a started second still counts
  })

  it('describes spans in words', () => {
    expect(formatSpan(30000)).toBe('under a minute')
    expect(formatSpan(12 * 60000)).toBe('12 min')
    expect(formatSpan(5 * 3600000 + 10 * 60000)).toBe('5 h 10 min')
    expect(formatSpan(3 * 3600000)).toBe('3 h')
    expect(formatSpan(2 * 86400000 + 3 * 3600000)).toBe('2 days 3 h')
    expect(formatSpan(86400000)).toBe('1 day')
  })

  it('formats durations and time taken', () => {
    expect(formatDuration(45)).toBe('45 min')
    expect(formatDuration(90)).toBe('1 h 30 min')
    expect(formatDuration(120)).toBe('2 h')
    expect(timeTaken(at(0), at(125000))).toBe('2 min 5 s')
    expect(timeTaken(at(0), at(9000))).toBe('9 s')
    expect(timeTaken(null, at(0))).toBe('')
  })
})

describe('marks wording', () => {
  it('explains negative marking in plain words', () => {
    expect(negativeMarkingText(0)).toMatch(/no negative marking/)
    expect(negativeMarkingText(0.25)).toMatch(/25%/)
    expect(negativeMarkingText(0.33)).toMatch(/33%/)
    expect(negativeMarkingText(1)).toMatch(/full marks/)
  })

  it('gives a short penalty hint only when there is one', () => {
    expect(penaltyHint(0)).toBe('')
    expect(penaltyHint(0.5)).toBe('Wrong answer: -50% of marks')
    expect(penaltyHint(1)).toBe('Wrong answer: lose all marks')
  })

  it('trims marks to two decimals', () => {
    expect(formatMarks(12)).toBe('12')
    expect(formatMarks(12.5)).toBe('12.5')
    expect(formatMarks(7.333333)).toBe('7.33')
    expect(formatMarks(null)).toBe('-')
  })
})

describe('paceText', () => {
  it('tells a student how long a short exam gives per question', () => {
    expect(paceText(10, 20)).toBe('This is a short skill check: about 2 minutes per question, so do not spend too long on one.')
    expect(paceText(10, 12)).toBe('This is a short skill check: about 72 seconds per question, so do not spend too long on one.')
    expect(paceText(20, 35)).toMatch(/about 105 seconds|about 1.8 minutes|about 105/)
  })
  it('says nothing for a long exam or missing numbers', () => {
    expect(paceText(40, 60)).toBe('')
    expect(paceText(0, 60)).toBe('')
    expect(paceText(null, null)).toBe('')
  })
})
