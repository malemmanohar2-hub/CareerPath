import { describe, expect, it } from 'vitest'
import { badgeInfo, breakdownRows, ordinal, periodLabel, pointsLabel, scopeLabel, splitTop, standing } from './leaderboard'

const row = (rank, name, points = 10) => ({ rank, displayName: name, department: 'IT', points, badges: [], isYou: false })

describe('splitTop', () => {
  it('puts the winner in the middle of the podium: silver, gold, bronze', () => {
    const { podium, rest } = splitTop([row(1, 'A'), row(2, 'B'), row(3, 'C'), row(4, 'D'), row(5, 'E')])
    expect(podium.map((m) => m.key)).toEqual(['silver', 'gold', 'bronze'])
    expect(podium.map((m) => m.place)).toEqual(['2nd', '1st', '3rd'])
    expect(podium.map((m) => m.rows[0].displayName)).toEqual(['B', 'A', 'C'])
    expect(rest.map((r) => r.displayName)).toEqual(['D', 'E'])
  })
  it('keeps both students of a tie on the same medal and skips the medal nobody won', () => {
    const { podium, rest } = splitTop([row(1, 'A'), row(1, 'B'), row(3, 'C'), row(4, 'D')])
    expect(podium.map((m) => m.key)).toEqual(['gold', 'bronze'])
    expect(podium[0].rows.map((r) => r.displayName)).toEqual(['A', 'B'])
    expect(rest.map((r) => r.displayName)).toEqual(['D'])
  })
  it('handles one student, a tie for third and no one', () => {
    expect(splitTop([row(1, 'A')]).podium.map((m) => m.key)).toEqual(['gold'])
    expect(splitTop([row(1, 'A'), row(2, 'B'), row(3, 'C'), row(3, 'D')]).podium[2].rows).toHaveLength(2)
    expect(splitTop([])).toEqual({ podium: [], rest: [] })
    expect(splitTop(undefined)).toEqual({ podium: [], rest: [] })
  })
})

describe('ordinal and labels', () => {
  it('writes ranks the way people say them', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st', '111th'])
    expect(ordinal('x')).toBe('')
  })
  it('pluralises points', () => {
    expect(pointsLabel(1)).toBe('1 point')
    expect(pointsLabel(0)).toBe('0 points')
    expect(pointsLabel(42)).toBe('42 points')
    expect(pointsLabel(undefined)).toBe('0 points')
  })
  it('names the scope and period', () => {
    expect(scopeLabel('department')).toBe('My department')
    expect(scopeLabel('?')).toBe('My college')
    expect(periodLabel('all')).toBe('All time')
    expect(periodLabel('?')).toBe('This week')
  })
})

describe('badgeInfo', () => {
  it('knows the server badges', () => {
    expect(badgeInfo('INTERVIEW_ACE').label).toBe('Interview ace')
    expect(badgeInfo('PROFILE_STAR').description).toMatch(/complete/i)
  })
  it('makes an unknown code readable', () => {
    expect(badgeInfo('NEW_THING')).toEqual({ label: 'New thing', description: '' })
    expect(badgeInfo(undefined).label).toBe('Badge')
  })
})

describe('breakdownRows', () => {
  it('leaves profile points out of the weekly board', () => {
    expect(breakdownRows({ interviews: 40, exams: 12, profile: 20 }, 'week').map((r) => r.key)).toEqual(['interviews', 'exams'])
    expect(breakdownRows({ interviews: 40, exams: 12, profile: 20 }, 'all').map((r) => [r.key, r.points])).toEqual([['interviews', 40], ['exams', 12], ['profile', 20]])
  })
  it('treats a missing breakdown as zeros', () => {
    expect(breakdownRows(null, 'all').every((r) => r.points === 0)).toBe(true)
  })
})

describe('standing', () => {
  it('says where you are', () => {
    expect(standing({ rank: 3, outOf: 24 })).toBe('You are 3rd of 24.')
    expect(standing({ rank: null, outOf: 24 })).toMatch(/no points/)
    expect(standing(null)).toBeNull()
  })
})
