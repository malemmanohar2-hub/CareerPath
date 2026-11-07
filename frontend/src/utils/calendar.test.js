import { describe, expect, it } from 'vitest'
import { addMonths, dayKey, groupByDay, monthGrid } from './calendar'
import { timeAgo } from './dates'

describe('monthGrid', () => {
  it('always returns 6 weeks of 7 days', () => {
    expect(monthGrid(new Date(2026, 1, 1))).toHaveLength(42)
    expect(monthGrid(new Date(2026, 10, 15))).toHaveLength(42)
  })

  it('starts on a Monday and covers the whole month', () => {
    const cells = monthGrid(new Date(2026, 10, 1)) // November 2026 starts on a Sunday
    expect(cells[0].date.getDay()).toBe(1)
    const inMonth = cells.filter((c) => c.inMonth)
    expect(inMonth).toHaveLength(30)
    expect(inMonth[0].key).toBe('2026-11-01')
    expect(inMonth.at(-1).key).toBe('2026-11-30')
    expect(cells[6].key).toBe('2026-11-01') // the Sunday is the last cell of the first row
  })

  it('handles a month that starts on a Monday without padding before it', () => {
    const cells = monthGrid(new Date(2026, 5, 1)) // June 2026 starts on a Monday
    expect(cells[0].key).toBe('2026-06-01')
    expect(cells[0].inMonth).toBe(true)
  })

  it('flags days outside the month', () => {
    const cells = monthGrid(new Date(2026, 10, 1))
    expect(cells[0].inMonth).toBe(false)
    expect(cells.at(-1).inMonth).toBe(false)
  })
})

describe('groupByDay and dayKey', () => {
  it('groups by local day and sorts each day by time', () => {
    const items = [
      { id: 1, at: new Date(2026, 10, 3, 15, 0).toISOString() },
      { id: 2, at: new Date(2026, 10, 3, 9, 30).toISOString() },
      { id: 3, at: new Date(2026, 10, 4, 10, 0).toISOString() },
    ]
    const g = groupByDay(items, (i) => i.at)
    expect(Object.keys(g).sort()).toEqual(['2026-11-03', '2026-11-04'])
    expect(g['2026-11-03'].map((i) => i.id)).toEqual([2, 1])
  })

  it('formats keys with zero padding', () => {
    expect(dayKey(new Date(2026, 0, 5))).toBe('2026-01-05')
  })
})

describe('addMonths', () => {
  it('moves across year boundaries and lands on the 1st', () => {
    expect(dayKey(addMonths(new Date(2026, 11, 20), 1))).toBe('2027-01-01')
    expect(dayKey(addMonths(new Date(2026, 0, 31), -1))).toBe('2025-12-01')
  })
})

describe('timeAgo', () => {
  const now = new Date('2026-11-02T12:00:00Z').getTime()
  const ago = (ms) => new Date(now - ms).toISOString()
  it.each([
    [10 * 1000, 'just now'], [5 * 60 * 1000, '5 min ago'], [3 * 3600 * 1000, '3 h ago'],
    [86400 * 1000, '1 day ago'], [3 * 86400 * 1000, '3 days ago'],
  ])('formats %i ms as "%s"', (ms, text) => expect(timeAgo(ago(ms), now)).toBe(text))
  it('falls back to a date after a week and to empty for junk', () => {
    expect(timeAgo(ago(30 * 86400 * 1000), now)).toMatch(/\d{4}/)
    expect(timeAgo('nope', now)).toBe('')
  })
  it('never shows a negative time for a future timestamp', () => expect(timeAgo(new Date(now + 5000).toISOString(), now)).toBe('just now'))
})
