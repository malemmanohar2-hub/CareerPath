import { describe, expect, it } from 'vitest'
import {
  answersByIndex, countWords, failureMessage, firstUnanswered, formatElapsed, gradeForScore, gradeInfo, lengthHint, openSessionCount,
  scoreTone, scoredSessions, sparklinePoints, trendDescription, trendOf,
} from './mockInterview'

const session = (id, over = {}) => ({ id, kind: 'HR', jobTitle: null, overallScore: 60, status: 'COMPLETED', answered: 5, total: 5, createdAt: `2026-11-0${id}T10:00:00Z`, ...over })

describe('countWords and lengthHint', () => {
  it('counts words across spaces, tabs and new lines', () => {
    expect(countWords('')).toBe(0)
    expect(countWords('   \n ')).toBe(0)
    expect(countWords(null)).toBe(0)
    expect(countWords('one')).toBe(1)
    expect(countWords('  one   two\nthree\tfour ')).toBe(4)
  })

  it('nudges gently: empty, short, good, long', () => {
    expect(lengthHint(0)).toMatchObject({ level: 'empty' })
    expect(lengthHint(10)).toMatchObject({ level: 'short' })
    expect(lengthHint(10).text).toContain('30 to go')
    expect(lengthHint(39).level).toBe('short')
    expect(lengthHint(40).level).toBe('good')
    expect(lengthHint(180).level).toBe('good')
    expect(lengthHint(181).level).toBe('long')
  })
})

describe('formatElapsed', () => {
  it('formats minutes and seconds', () => {
    expect(formatElapsed(0)).toBe('0:00')
    expect(formatElapsed(75)).toBe('1:15')
    expect(formatElapsed(3725)).toBe('62:05')
    expect(formatElapsed(-4)).toBe('0:00')
    expect(formatElapsed('x')).toBe('0:00')
  })
})

describe('resuming', () => {
  const questions = [{ index: 0 }, { index: 1 }, { index: 2 }]

  it('maps answers by question index', () => {
    expect(answersByIndex([{ index: 2, score: 5 }, { index: 0, score: 7 }])).toEqual({ 0: { index: 0, score: 7 }, 2: { index: 2, score: 5 } })
    expect(answersByIndex(null)).toEqual({})
  })

  it('continues at the first unanswered question, even when the answers are out of order', () => {
    expect(firstUnanswered(questions, {})).toBe(0)
    expect(firstUnanswered(questions, answersByIndex([{ index: 0 }, { index: 2 }]))).toBe(1)
    expect(firstUnanswered(questions, answersByIndex([{ index: 0 }, { index: 1 }]))).toBe(2)
  })

  it('says -1 when every question has an answer', () => {
    expect(firstUnanswered(questions, answersByIndex([{ index: 0 }, { index: 1 }, { index: 2 }]))).toBe(-1)
    expect(firstUnanswered([], {})).toBe(-1)
  })
})

describe('grades and tones', () => {
  it('uses the same grade bands as the server', () => {
    expect(gradeForScore(80)).toBe('EXCELLENT')
    expect(gradeForScore(79)).toBe('GOOD')
    expect(gradeForScore(55)).toBe('GOOD')
    expect(gradeForScore(54)).toBe('NEEDS_WORK')
    expect(gradeInfo('GOOD')).toEqual({ label: 'Good', tone: 'info' })
    expect(gradeInfo('???').label).toBe('Done')
  })

  it('colours scores like the score ring', () => {
    expect(scoreTone(95)).toBe('success')
    expect(scoreTone(80)).toBe('success')
    expect(scoreTone(50)).toBe('info')
    expect(scoreTone(49)).toBe('warning')
  })
})

describe('trend', () => {
  it('uses completed, scored sessions oldest first', () => {
    const history = [session(3, { overallScore: 80 }), session(2, { overallScore: 70, status: 'IN_PROGRESS' }), session(1, { overallScore: 50 }), session(4, { overallScore: null })]
    expect(scoredSessions(history).map((s) => s.id)).toEqual([1, 3])
    expect(trendOf(history)).toEqual({ scores: [50, 80], latest: 80, best: 80, delta: 30 })
  })

  it('has no delta for a single session and nothing for none', () => {
    expect(trendOf([session(1, { overallScore: 64 })])).toEqual({ scores: [64], latest: 64, best: 64, delta: null })
    expect(trendOf([])).toEqual({ scores: [], latest: null, best: null, delta: null })
    expect(trendOf(null).latest).toBeNull()
  })

  it('keeps the last ten and finds the best among them', () => {
    const many = Array.from({ length: 12 }, (_, i) => session(i + 1, { overallScore: i === 0 ? 99 : 40 + i, createdAt: `2026-11-${String(i + 1).padStart(2, '0')}T10:00:00Z` }))
    const t = trendOf(many)
    expect(t.scores).toHaveLength(10)
    expect(t.best).toBe(51)
    expect(t.latest).toBe(51)
  })

  it('draws points inside the box, higher scores higher up', () => {
    const pts = sparklinePoints([0, 50, 100], 120, 36, 4)
    expect(pts).toHaveLength(3)
    expect(pts[0][0]).toBe(4)
    expect(pts[2][0]).toBe(116)
    expect(pts[0][1]).toBeGreaterThan(pts[1][1])
    expect(pts[1][1]).toBeGreaterThan(pts[2][1])
    expect(sparklinePoints([50], 120, 36)[0][0]).toBe(60)
    expect(sparklinePoints([])).toEqual([])
    expect(sparklinePoints([150, -20], 100, 40, 0).map((p) => p[1])).toEqual([0, 40]) // clamped to 0..100
  })

  it('describes the trend in words for screen readers', () => {
    expect(trendDescription([])).toBe('No completed interviews yet.')
    expect(trendDescription([64])).toBe('One completed interview, scoring 64 out of 100.')
    expect(trendDescription([50, 62, 71])).toBe('Your last 3 scores out of 100, oldest to newest: 50, 62, 71. The latest is up 9 points on the one before.')
    expect(trendDescription([80, 70])).toContain('down 10 points')
    expect(trendDescription([70, 70])).toContain('unchanged')
  })
})

describe('failureMessage', () => {
  it('keeps the server message and says whether trying again makes sense', () => {
    expect(failureMessage({ status: 429, message: 'Wait 20 seconds.' })).toEqual({ message: 'Wait 20 seconds.', retry: true })
    expect(failureMessage({ status: 429 }).retry).toBe(true)
    expect(failureMessage({ status: 409, message: 'This interview is finished.' })).toEqual({ message: 'This interview is finished.', retry: false })
    expect(failureMessage({ status: 404, message: 'Interview not found.' })).toEqual({ message: 'This interview no longer exists.', retry: false })
    expect(failureMessage({ status: 0, message: 'Cannot reach the server.' })).toEqual({ message: 'Cannot reach the server.', retry: true })
    expect(failureMessage({ status: 500, message: 'Boom' }).retry).toBe(true)
    expect(failureMessage({ status: 403, message: 'No.' }).retry).toBe(false)
    expect(failureMessage(null).retry).toBe(true)
  })
})

describe('openSessionCount', () => {
  const now = new Date('2026-11-08T12:00:00Z').getTime()
  it('counts open sessions of the last 24 hours only', () => {
    const h = [
      session(1, { status: 'IN_PROGRESS', createdAt: '2026-11-08T10:00:00Z' }),
      session(2, { status: 'IN_PROGRESS', createdAt: '2026-11-07T11:00:00Z' }),
      session(3, { status: 'IN_PROGRESS', createdAt: '2026-11-07T13:00:00Z' }),
      session(4, { status: 'COMPLETED', createdAt: '2026-11-08T09:00:00Z' }),
    ]
    expect(openSessionCount(h, now)).toBe(2)
    expect(openSessionCount([], now)).toBe(0)
  })
})
