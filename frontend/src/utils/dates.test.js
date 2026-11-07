import { describe, expect, it } from 'vitest'
import { formatPackage, formatSalary, fromDatetimeLocal, offerTimeLeft, timeLeft, toDatetimeLocal } from './dates'

describe('datetime-local conversion', () => {
  it('round-trips a local time through ISO', () => {
    const iso = fromDatetimeLocal('2026-12-01T09:30')
    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
    expect(toDatetimeLocal(iso)).toBe('2026-12-01T09:30')
  })
  it('returns null / empty for blank or invalid input', () => {
    expect(fromDatetimeLocal('')).toBeNull()
    expect(fromDatetimeLocal('not a date')).toBeNull()
    expect(toDatetimeLocal(null)).toBe('')
    expect(toDatetimeLocal('garbage')).toBe('')
  })
})

describe('timeLeft', () => {
  const now = new Date('2026-11-01T00:00:00Z').getTime()
  const at = (ms) => new Date(now + ms).toISOString()
  it('reports closed deadlines', () => expect(timeLeft(at(-1000), now)).toBe('Closed'))
  it('reports minutes as within the hour', () => expect(timeLeft(at(20 * 60000), now)).toBe('Closes within the hour'))
  it('reports hours under two days', () => {
    expect(timeLeft(at(5 * 3600000), now)).toBe('5 hours left')
    expect(timeLeft(at(1 * 3600000), now)).toBe('1 hour left')
  })
  it('reports days beyond two days', () => expect(timeLeft(at(10 * 24 * 3600000), now)).toBe('10 days left'))
})

describe('formatSalary', () => {
  it('formats ranges, single values and missing values', () => {
    expect(formatSalary(6, 12)).toBe('6 - 12 LPA')
    expect(formatSalary(6, null)).toBe('6 LPA')
    expect(formatSalary(null, 12)).toBe('12 LPA')
    expect(formatSalary(null, null)).toBe('Not disclosed')
  })
})

describe('offerTimeLeft', () => {
  const now = new Date('2026-11-02T12:00:00Z').getTime()
  const at = (ms) => new Date(now + ms).toISOString()
  it('says "Expired" (not "Closed") once the time has passed', () => expect(offerTimeLeft(at(-1000), now)).toBe('Expired'))
  it('keeps the usual wording while there is time', () => {
    expect(offerTimeLeft(at(5 * 3600000), now)).toBe('5 hours left')
    expect(offerTimeLeft(at(7 * 24 * 3600000), now)).toBe('7 days left')
  })
  it('is empty for junk', () => expect(offerTimeLeft('nope', now)).toBe(''))
})

describe('formatPackage', () => {
  it('drops trailing zeros', () => { expect(formatPackage('8.50')).toBe('8.5 LPA'); expect(formatPackage(10)).toBe('10 LPA'); expect(formatPackage(4.25)).toBe('4.25 LPA') })
  it('shows a dash when there is no package', () => { expect(formatPackage(null)).toBe('-'); expect(formatPackage('')).toBe('-') })
})
