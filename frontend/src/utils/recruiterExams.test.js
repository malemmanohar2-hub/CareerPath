import { describe, expect, it } from 'vitest'
import { SKILL_FIT, resultsCsv, rowSkillFit, skillFit, topicBars } from './recruiterExams'

describe('skillFit', () => {
  it('is STRONG from 20 points above the pass mark, MEETS from the pass mark, BELOW under it', () => {
    expect(skillFit(70, 50)).toBe('STRONG')
    expect(skillFit(69.9, 50)).toBe('MEETS')
    expect(skillFit(50, 50)).toBe('MEETS')
    expect(skillFit(49.9, 50)).toBe('BELOW')
    expect(skillFit(0, 50)).toBe('BELOW')
    expect(skillFit(100, 90)).toBe('MEETS') // the rule is literal: pass% + 20 is out of reach when the pass mark is above 80
  })

  it('uses the exam\'s own pass mark', () => {
    expect(skillFit(75, 55)).toBe('STRONG')
    expect(skillFit(74, 55)).toBe('MEETS')
    expect(skillFit(60, 60)).toBe('MEETS')
    expect(skillFit(55, 60)).toBe('BELOW')
  })

  it('accepts numeric strings and says nothing when there is nothing to compare', () => {
    expect(skillFit('72.5', '50')).toBe('STRONG')
    expect(skillFit(null, 50)).toBeNull()
    expect(skillFit('', 50)).toBeNull()
    expect(skillFit(60, null)).toBeNull()
    expect(skillFit('abc', 50)).toBeNull()
  })

  it('has a label and a tone for each verdict', () => {
    expect(Object.keys(SKILL_FIT)).toEqual(['STRONG', 'MEETS', 'BELOW'])
    expect(SKILL_FIT.STRONG.tone).toBe('success')
    expect(SKILL_FIT.BELOW.tone).toBe('warning')
  })
})

describe('rowSkillFit', () => {
  it('is only given for submitted attempts', () => {
    expect(rowSkillFit({ status: 'SUBMITTED', percent: 80 }, 50)).toBe('STRONG')
    for (const status of ['IN_PROGRESS', 'ABSENT', 'NOT_STARTED']) expect(rowSkillFit({ status, percent: 80 }, 50)).toBeNull()
    expect(rowSkillFit({ status: 'SUBMITTED', percent: null }, 50)).toBeNull()
    expect(rowSkillFit(null, 50)).toBeNull()
  })
})

describe('topicBars', () => {
  it('reads topicScores', () => {
    expect(topicBars({ topicScores: [{ topic: 'Coding & Technical', score: 5.5, max: 8, percent: 68.75 }] })).toEqual([{ topic: 'Coding & Technical', score: 5.5, max: 8, percent: 68.75 }])
  })

  it('works out the percent when it is missing, and keeps it within 0-100', () => {
    expect(topicBars({ topicScores: [{ topic: 'A', score: 1, max: 4 }, { topic: 'B', score: 0, max: 0 }, { topic: 'C', score: 9, max: 4 }] }).map((t) => t.percent)).toEqual([25, 0, 100])
  })

  it('tolerates a missing or empty list, and falls back to the older topics field', () => {
    expect(topicBars({})).toEqual([])
    expect(topicBars({ topicScores: [] })).toEqual([])
    expect(topicBars(null)).toEqual([])
    expect(topicBars({ topics: [{ topic: 'Aptitude', earned: 4, max: 6 }] })).toEqual([{ topic: 'Aptitude', score: 4, max: 6, percent: (4 / 6) * 100 }])
  })
})

describe('resultsCsv skill fit', () => {
  it('adds the skill fit of submitted attempts', () => {
    const rows = [
      { studentName: 'Ana', status: 'SUBMITTED', percent: 80, topicScores: [{ topic: 'Coding & Technical', score: 5, max: 8 }] },
      { studentName: 'Ben', status: 'ABSENT' },
    ]
    const [header, ana, ben] = resultsCsv(rows, 50).split('\r\n')
    expect(header.endsWith('"Topic scores","Skill fit"')).toBe(true)
    expect(ana).toContain('"Coding & Technical: 5/8","Strong"')
    expect(ben.endsWith('"",""')).toBe(true)
  })
})
