import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BADGES, LOG_KEY, LOG_LIMIT, SHOWN_KEY, achievementSummary, claimNewBadges, cleanSessions, computeBadges, computeStreaks, dayKey, dayNumber,
  loadSessions, loadShown, mergeSessions, readLog, recordSession, resetShownMemory, saveShown, seedShown, topicsTried, unseenBadges,
} from './achievements'
import { HISTORY_KEY } from './practice'

const memory = (initial = {}) => {
  const data = { ...initial }
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v) }, removeItem: (k) => { delete data[k] } }
}
// local-time constructors, so these tests mean the same thing in every timezone
const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).toISOString()
const s = (y, m, d, percent = 50, topics = ['Quantitative Aptitude'], h = 12) => ({ at: at(y, m, d, h), percent, topics })
const NOW = new Date(2026, 10, 10, 15, 0) // 10 Nov 2026, 15:00 local

describe('dayKey / dayNumber', () => {
  it('uses the local calendar day', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59, 59))).toBe('2026-01-05')
    expect(dayKey(new Date(2026, 0, 6, 0, 0, 0))).toBe('2026-01-06')
  })
  it('numbers consecutive days consecutively, across month, year and leap-day boundaries', () => {
    expect(dayNumber('2026-11-01') - dayNumber('2026-10-31')).toBe(1)
    expect(dayNumber('2027-01-01') - dayNumber('2026-12-31')).toBe(1)
    expect(dayNumber('2028-03-01') - dayNumber('2028-02-28')).toBe(2)
  })
})

describe('computeStreaks', () => {
  it('is zero for no history, and for junk', () => {
    expect(computeStreaks([], NOW)).toEqual({ current: 0, best: 0, practicedToday: false, lastDay: null })
    expect(computeStreaks(null, NOW).current).toBe(0)
    expect(computeStreaks([{ at: 'nope', percent: 1 }, null, 5], NOW).best).toBe(0)
  })

  it('counts one session today as a streak of 1', () => {
    expect(computeStreaks([s(2026, 11, 10)], NOW)).toMatchObject({ current: 1, best: 1, practicedToday: true })
  })

  it('counts several sessions on the same day once', () => {
    const list = [s(2026, 11, 10, 50, ['A'], 8), s(2026, 11, 10, 60, ['A'], 13), s(2026, 11, 10, 70, ['A'], 21)]
    expect(computeStreaks(list, NOW)).toMatchObject({ current: 1, best: 1 })
  })

  it('keeps the streak alive when the last session was yesterday, but not "practised today"', () => {
    const list = [s(2026, 11, 8), s(2026, 11, 9)]
    expect(computeStreaks(list, NOW)).toMatchObject({ current: 2, best: 2, practicedToday: false })
  })

  it('ends the streak after a full missed day', () => {
    const list = [s(2026, 11, 6), s(2026, 11, 7), s(2026, 11, 8)] // nothing on the 9th or the 10th
    expect(computeStreaks(list, NOW)).toMatchObject({ current: 0, best: 3 })
  })

  it('counts consecutive days ending today', () => {
    const list = [s(2026, 11, 8), s(2026, 11, 9), s(2026, 11, 10)]
    expect(computeStreaks(list, NOW)).toMatchObject({ current: 3, best: 3, practicedToday: true })
  })

  it('a gap splits runs: current is the latest run, best the longest', () => {
    const list = [s(2026, 11, 1), s(2026, 11, 2), s(2026, 11, 3), s(2026, 11, 4), s(2026, 11, 9), s(2026, 11, 10)]
    expect(computeStreaks(list, NOW)).toMatchObject({ current: 2, best: 4 })
  })

  it('does not care about the order of the history', () => {
    const list = [s(2026, 11, 10), s(2026, 11, 8), s(2026, 11, 9)]
    expect(computeStreaks(list, NOW).current).toBe(3)
  })

  it('treats 23:59 and 00:01 on neighbouring days as two days, and 00:01 and 23:59 on one day as one', () => {
    const late = { at: new Date(2026, 10, 9, 23, 59).toISOString(), percent: 50, topics: [] }
    const early = { at: new Date(2026, 10, 10, 0, 1).toISOString(), percent: 50, topics: [] }
    expect(computeStreaks([late, early], new Date(2026, 10, 10, 9, 0)).current).toBe(2)
    const a = { at: new Date(2026, 10, 10, 0, 1).toISOString(), percent: 50, topics: [] }
    const b = { at: new Date(2026, 10, 10, 23, 59).toISOString(), percent: 50, topics: [] }
    expect(computeStreaks([a, b], new Date(2026, 10, 10, 23, 59, 59)).current).toBe(1)
  })

  it('keeps a streak alive at one minute past midnight when the last session was the evening before', () => {
    const list = [{ at: new Date(2026, 10, 9, 22, 0).toISOString(), percent: 50, topics: [] }]
    expect(computeStreaks(list, new Date(2026, 10, 10, 0, 1)).current).toBe(1)
    expect(computeStreaks(list, new Date(2026, 10, 11, 0, 1)).current).toBe(0) // a day later it is gone
  })

  it('works across month and year boundaries', () => {
    const list = [s(2026, 12, 30), s(2026, 12, 31), s(2027, 1, 1), s(2027, 1, 2)]
    expect(computeStreaks(list, new Date(2027, 0, 2, 9)).current).toBe(4)
  })

  it('is not thrown by a daylight-saving change', () => {
    // 2026-03-08 is the US spring-forward day and 2026-10-25 the EU fall-back day; local-day arithmetic must still give 1-day steps
    for (const [m, d] of [[3, 7], [10, 24]]) {
      const list = [s(2026, m, d), s(2026, m, d + 1), s(2026, m, d + 2)]
      expect(computeStreaks(list, new Date(2026, m - 1, d + 2, 10)).current).toBe(3)
    }
  })
})

describe('topicsTried', () => {
  it('matches the four topics case-insensitively and ignores others', () => {
    const list = [s(2026, 11, 1, 50, ['quantitative aptitude', 'Something Else']), s(2026, 11, 2, 50, ['Verbal Ability '])]
    expect(topicsTried(list)).toEqual(['Quantitative Aptitude', 'Verbal Ability'])
  })
})

describe('badges', () => {
  const earned = (list) => computeBadges(list).filter((b) => b.earned).map((b) => b.id)

  it('earns nothing without sessions, and every badge has a how-to hint', () => {
    expect(earned([])).toEqual([])
    for (const b of computeBadges([])) { expect(b.hint.length).toBeGreaterThan(10); expect(b.earnedAt).toBeNull() }
    expect(BADGES.map((b) => b.id)).toEqual(['first', 'five', 'score80', 'perfect', 'alltopics', 'streak3', 'streak7'])
  })

  it('first practice: one session', () => {
    expect(earned([s(2026, 11, 1, 20)])).toEqual(['first'])
  })

  it('five sessions: not four, five (even on one day), earned at the fifth', () => {
    const four = [1, 2, 3, 4].map((d) => s(2026, 11, d * 2, 30))
    expect(earned(four)).toEqual(['first'])
    const five = [...four, s(2026, 11, 20, 30)]
    const badge = computeBadges(five).find((b) => b.id === 'five')
    expect(badge.earned).toBe(true)
    expect(badge.earnedAt).toBe(five[4].at)
    const sameDay = [8, 9, 10, 11, 12].map((h) => s(2026, 11, 3, 30, ['A'], h))
    expect(earned(sameDay)).toContain('five')
  })

  it('80%+: 79.9 no, 80 yes; perfect: 99 no, 100 yes', () => {
    expect(earned([s(2026, 11, 1, 79.9)])).not.toContain('score80')
    expect(earned([s(2026, 11, 1, 80)])).toContain('score80')
    expect(earned([s(2026, 11, 1, 99)])).not.toContain('perfect')
    expect(earned([s(2026, 11, 1, 100)])).toEqual(expect.arrayContaining(['score80', 'perfect']))
  })

  it('all four topics: across sessions, and only when all four are present', () => {
    const three = [s(2026, 11, 1, 50, ['Quantitative Aptitude', 'Logical Reasoning']), s(2026, 11, 2, 50, ['Verbal Ability'])]
    expect(earned(three)).not.toContain('alltopics')
    const four = [...three, s(2026, 11, 3, 50, ['Coding & Technical'])]
    const b = computeBadges(four).find((x) => x.id === 'alltopics')
    expect(b.earned).toBe(true)
    expect(b.earnedAt).toBe(four[2].at)
    expect(earned([s(2026, 11, 1, 50, ['Quantitative Aptitude', 'Logical Reasoning', 'Verbal Ability', 'Coding & Technical'])])).toContain('alltopics')
  })

  it('3-day and 7-day streak badges use the best run, so they stay earned after the streak ends', () => {
    const three = [s(2026, 11, 1), s(2026, 11, 2), s(2026, 11, 3)]
    expect(earned(three)).toEqual(expect.arrayContaining(['streak3']))
    expect(earned(three)).not.toContain('streak7')
    const gap = [s(2026, 11, 1), s(2026, 11, 2), s(2026, 11, 4), s(2026, 11, 5)]
    expect(earned(gap)).not.toContain('streak3')
    const seven = [1, 2, 3, 4, 5, 6, 7].map((d) => s(2026, 11, d))
    expect(earned(seven)).toEqual(expect.arrayContaining(['streak3', 'streak7']))
    expect(computeBadges(seven).find((b) => b.id === 'streak3').earnedAt).toBe(seven[2].at)
    expect(computeBadges(seven).find((b) => b.id === 'streak7').earnedAt).toBe(seven[6].at)
  })

  it('summarises streak, badges and counts together', () => {
    const sum = achievementSummary([s(2026, 11, 9, 85), s(2026, 11, 10, 100)], NOW)
    expect(sum.streak.current).toBe(2)
    expect(sum.total).toBe(7)
    expect(sum.earnedCount).toBe(sum.badges.filter((b) => b.earned).length)
    expect(sum.earnedCount).toBe(3) // first, 80% and perfect; not five sessions, not all topics, not a 3-day streak
  })
})

describe('cleanSessions', () => {
  it('drops malformed rows, clamps percent, sorts oldest first', () => {
    const list = cleanSessions([s(2026, 11, 3, 150), { at: 'x', percent: 1 }, s(2026, 11, 1, -5), { at: at(2026, 11, 2), percent: 'abc' }, 'str', null])
    expect(list.map((x) => x.percent)).toEqual([0, 100])
    expect(cleanSessions('nope')).toEqual([])
  })
})

describe('storage', () => {
  beforeEach(() => resetShownMemory())

  it('records sessions to a longer log, ignoring a repeat of the same time, and caps it', () => {
    const store = memory()
    recordSession(s(2026, 11, 1), store)
    recordSession(s(2026, 11, 1), store)
    expect(readLog(store)).toHaveLength(1)
    for (let i = 0; i < LOG_LIMIT + 20; i++) recordSession({ at: new Date(2020, 0, 1, 0, i).toISOString(), percent: 50, topics: [] }, store)
    expect(readLog(store)).toHaveLength(LOG_LIMIT)
    expect(JSON.parse(store.data[LOG_KEY])).toHaveLength(LOG_LIMIT)
  })

  it('survives blocked or corrupt storage', () => {
    expect(readLog(memory({ [LOG_KEY]: '{bad' }))).toEqual([])
    expect(readLog({ getItem: () => { throw new Error('blocked') } })).toEqual([])
    const broken = { getItem: () => null, setItem: () => { throw new Error('quota') } }
    expect(recordSession(s(2026, 11, 1), broken)).toHaveLength(1)
    expect(readLog(null)).toEqual([])
  })

  it('merges the 10-session practice history with the log, counting each session once', () => {
    const a = s(2026, 11, 1), b = s(2026, 11, 2)
    const store = memory({ [HISTORY_KEY]: JSON.stringify([a, b]), [LOG_KEY]: JSON.stringify([b, s(2026, 10, 30)]) })
    expect(loadSessions(store).map((x) => x.at)).toEqual([s(2026, 10, 30).at, a.at, b.at])
    expect(mergeSessions([a], [a, b]).length).toBe(2)
  })

  it('remembers which badges were celebrated, and falls back to memory when storage is blocked', () => {
    const store = memory()
    expect(loadShown(store)).toBeNull()
    saveShown(['first', 'first', 'five'], store)
    expect(loadShown(store)).toEqual(['first', 'five'])
    expect(JSON.parse(store.data[SHOWN_KEY])).toEqual(['first', 'five'])
    const blocked = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
    resetShownMemory()
    expect(loadShown(blocked)).toBeNull()
    saveShown(['first'], blocked)
    expect(loadShown(blocked)).toEqual(['first'])
  })

  it('treats a corrupt shown list as never saved', () => {
    expect(loadShown(memory({ [SHOWN_KEY]: '{oops' }))).toBeNull()
    expect(loadShown(memory({ [SHOWN_KEY]: '{"a":1}' }))).toBeNull()
  })

  it('seeds old progress as already seen, once, so only new badges are celebrated', () => {
    const store = memory()
    const old = [s(2026, 11, 1, 90), s(2026, 11, 2, 50)]
    seedShown(old, store)
    expect(loadShown(store)).toEqual(expect.arrayContaining(['first', 'score80']))
    expect(claimNewBadges(old, store)).toEqual([])
    seedShown([], store) // already seeded: untouched
    expect(loadShown(store).length).toBeGreaterThan(0)
    const more = [...old, s(2026, 11, 3, 100)]
    expect(claimNewBadges(more, store).map((b) => b.id)).toEqual(['perfect', 'streak3'])
    expect(claimNewBadges(more, store)).toEqual([]) // celebrated once only
  })

  it('celebrates a brand-new student\'s first practice', () => {
    const store = memory()
    seedShown([], store)
    expect(loadShown(store)).toEqual([])
    expect(claimNewBadges([s(2026, 11, 1, 40)], store).map((b) => b.id)).toEqual(['first'])
  })

  it('unseenBadges ignores locked badges and the ones already shown', () => {
    const badges = computeBadges([s(2026, 11, 1, 90)])
    expect(unseenBadges(badges, ['first']).map((b) => b.id)).toEqual(['score80'])
    expect(unseenBadges(badges, null).map((b) => b.id)).toEqual(['first', 'score80'])
  })
})

afterEach(() => vi.useRealTimers())
