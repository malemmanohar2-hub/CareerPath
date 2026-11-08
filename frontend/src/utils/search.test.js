import { describe, expect, it } from 'vitest'
import { highlightParts, matchToken, normalize, rankItems, scoreFields, tokenize } from './search'

describe('normalize / tokenize', () => {
  it('lower-cases, strips accents and keeps the length', () => {
    expect(normalize('Café ÉCOLE')).toBe('cafe ecole')
    expect(normalize('Café')).toHaveLength(4)
    expect(normalize(null)).toBe('')
  })

  it('splits on spaces and punctuation and drops duplicates', () => {
    expect(tokenize('  Back-end  engineer, engineer ')).toEqual(['back', 'end', 'engineer'])
    expect(tokenize('   ')).toEqual([])
  })
})

describe('matchToken', () => {
  it('ranks starts-with > word start > inside > in-order letters > none', () => {
    const start = matchToken('back', 'Backend Engineer').score
    const word = matchToken('eng', 'Backend Engineer').score
    const inside = matchToken('end', 'Backend Engineer').score
    const fuzzy = matchToken('bkend', 'Backend Engineer').score
    expect(start).toBeGreaterThan(word)
    expect(word).toBeGreaterThan(inside)
    expect(inside).toBeGreaterThan(fuzzy)
    expect(fuzzy).toBeGreaterThan(0)
    expect(matchToken('xyz', 'Backend Engineer').score).toBe(0)
  })

  it('prefers a later word start over an earlier match in the middle of a word', () => {
    expect(matchToken('end', 'Backend Endpoint').score).toBe(80)
  })

  it('does not fuzzy-match very short tokens', () => {
    expect(matchToken('bk', 'Backend').score).toBe(0)
  })
})

describe('scoreFields', () => {
  it('needs every word to match somewhere', () => {
    expect(scoreFields('backend nimbus', ['Backend Engineer', 'Nimbus Labs'])).toBeGreaterThan(0)
    expect(scoreFields('backend zebra', ['Backend Engineer', 'Nimbus Labs'])).toBe(0)
  })

  it('is order independent and gives every item a score for an empty query', () => {
    expect(scoreFields('engineer back', ['Backend Engineer'])).toBeGreaterThan(0)
    expect(scoreFields('', ['anything'])).toBe(1)
  })

  it('weights the main label above secondary fields', () => {
    const inLabel = scoreFields('java', ['Java Developer', 'Acme'])
    const inSecondary = scoreFields('java', ['Acme', 'Java Developer'])
    expect(inLabel).toBeGreaterThan(inSecondary)
  })

  it('rewards a whole-query prefix of the label', () => {
    expect(scoreFields('post a', ['Post a job'])).toBeGreaterThan(scoreFields('post a', ['Please post a note']))
  })

  it('accepts weighted fields', () => {
    expect(scoreFields('dark', ['Toggle theme', { text: 'dark mode', weight: 0.7 }])).toBeGreaterThan(0)
  })
})

describe('rankItems', () => {
  const items = [
    { name: 'Saved Jobs' },
    { name: 'Browse Jobs' },
    { name: 'Jobs board' },
    { name: 'Profile' },
  ]
  const fields = (i) => [i.name]

  it('keeps only matches, starts-with first, and is stable for ties', () => {
    expect(rankItems('jobs', items, fields).map((i) => i.name)).toEqual(['Jobs board', 'Saved Jobs', 'Browse Jobs'])
  })

  it('returns everything, unchanged, for an empty query', () => {
    expect(rankItems('  ', items, fields)).toEqual(items)
  })

  it('returns nothing when nothing matches', () => {
    expect(rankItems('zzzz', items, fields)).toEqual([])
  })
})

describe('highlightParts', () => {
  it('marks the matched text and keeps the rest', () => {
    expect(highlightParts('Backend Engineer', 'eng')).toEqual([
      { text: 'Backend ', match: false }, { text: 'Eng', match: true }, { text: 'ineer', match: false },
    ])
  })

  it('marks every query word, merging touching ranges', () => {
    const parts = highlightParts('Software Engineer', 'soft eng')
    expect(parts.filter((p) => p.match).map((p) => p.text)).toEqual(['Soft', 'Eng'])
    expect(parts.map((p) => p.text).join('')).toBe('Software Engineer')
  })

  it('returns the text untouched without a query or a match', () => {
    expect(highlightParts('Hello', '')).toEqual([{ text: 'Hello', match: false }])
    expect(highlightParts('Hello', 'zzz')).toEqual([{ text: 'Hello', match: false }])
    expect(highlightParts(undefined, 'a')).toEqual([{ text: '', match: false }])
  })

  it('highlights single letters for an in-order fuzzy match', () => {
    const parts = highlightParts('Backend', 'bkend')
    expect(parts.filter((p) => p.match).map((p) => p.text).join('')).toBe('Bkend')
  })
})
