import { beforeEach, describe, expect, it } from 'vitest'
import { loadRecent, MAX_RECENT, pushRecent, saveRecent, titleToLabel } from './recentItems'

beforeEach(() => localStorage.clear())

describe('pushRecent', () => {
  it('puts the newest first and removes an older entry for the same path', () => {
    let list = []
    list = pushRecent(list, { to: '/a', label: 'A' })
    list = pushRecent(list, { to: '/b', label: 'B' })
    list = pushRecent(list, { to: '/a', label: 'A again' })
    expect(list).toEqual([{ to: '/a', label: 'A again' }, { to: '/b', label: 'B' }])
  })

  it('keeps at most five entries', () => {
    let list = []
    for (let i = 0; i < 8; i += 1) list = pushRecent(list, { to: `/p${i}`, label: `P${i}` })
    expect(list).toHaveLength(MAX_RECENT)
    expect(list[0].to).toBe('/p7')
  })

  it('ignores entries that are not app paths or have no label', () => {
    const base = [{ to: '/ok', label: 'Ok' }]
    expect(pushRecent(base, { to: 'https://evil.example', label: 'x' })).toBe(base)
    expect(pushRecent(base, { to: '//evil.example', label: 'x' })).toBe(base)
    expect(pushRecent(base, { to: '/x', label: '  ' })).toBe(base)
  })
})

describe('loadRecent / saveRecent', () => {
  it('stores a separate list per user', () => {
    saveRecent(1, [{ to: '/one', label: 'One' }])
    saveRecent(2, [{ to: '/two', label: 'Two' }])
    expect(loadRecent(1)).toEqual([{ to: '/one', label: 'One' }])
    expect(loadRecent(2)).toEqual([{ to: '/two', label: 'Two' }])
    expect(loadRecent(3)).toEqual([])
  })

  it('drops tampered or corrupt data', () => {
    localStorage.setItem('ch_recent_1', JSON.stringify([{ to: 'javascript:alert(1)', label: 'x' }, { to: '/fine', label: 'Fine' }, 5]))
    expect(loadRecent(1)).toEqual([{ to: '/fine', label: 'Fine' }])
    localStorage.setItem('ch_recent_1', '{not json')
    expect(loadRecent(1)).toEqual([])
  })

  it('survives storage that throws', () => {
    const broken = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
    expect(loadRecent(1, broken)).toEqual([])
    expect(() => saveRecent(1, [{ to: '/a', label: 'A' }], broken)).not.toThrow()
  })
})

describe('titleToLabel', () => {
  it('strips the site suffix and the unread counter', () => {
    expect(titleToLabel('Backend Engineer | CampusHire')).toBe('Backend Engineer')
    expect(titleToLabel('(3) Browse jobs | CampusHire')).toBe('Browse jobs')
    expect(titleToLabel('CampusHire')).toBe('')
    expect(titleToLabel('')).toBe('')
  })
})
