import { describe, expect, it } from 'vitest'
import {
  DEFAULT_WEIGHTS, bestValues, cleanSettings, cleanWeights, explainTopPick, importanceLabel, isOpenOffer, isUrgent, loadSettings,
  offerLabels, openOffers, saveSettings, scoreOffers, workMode,
} from './offerCompare'

const NOW = Date.parse('2026-11-08T10:00:00Z')
const iso = (days) => new Date(NOW + days * 86400000).toISOString()
const offer = (over = {}) => ({
  id: 1, companyName: 'Acme', designation: 'Engineer', jobTitle: 'Backend', packageLpa: 10, joiningDate: '2027-01-10', location: 'Pune',
  terms: null, status: 'PUBLISHED', validUntil: iso(5), allowedActions: ['ACCEPT', 'DECLINE'], ...over,
})
const settings = (over = {}) => ({ weights: { salary: 10, location: 0, brand: 0, joining: 0 }, city: '', ratings: {}, ...over })
const memory = (initial = {}) => {
  const data = { ...initial }
  return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v) }, data }
}

describe('isOpenOffer / openOffers', () => {
  it('counts only published offers whose deadline has not passed', () => {
    expect(isOpenOffer(offer(), NOW)).toBe(true)
    expect(isOpenOffer(offer({ validUntil: null }), NOW)).toBe(true)
    expect(isOpenOffer(offer({ validUntil: iso(-1) }), NOW)).toBe(false)
    for (const status of ['DRAFT', 'ACCEPTED', 'DECLINED', 'WITHDRAWN', 'EXPIRED']) expect(isOpenOffer(offer({ status }), NOW)).toBe(false)
    expect(isOpenOffer(null, NOW)).toBe(false)
    expect(isOpenOffer(offer({ validUntil: 'garbage' }), NOW)).toBe(true) // an unreadable deadline is treated as none
  })
  it('lists open offers soonest deadline first, no deadline last, ties by id', () => {
    const list = [offer({ id: 4, validUntil: null }), offer({ id: 3, validUntil: iso(9) }), offer({ id: 2, validUntil: iso(2) }), offer({ id: 1, validUntil: iso(2) }), offer({ id: 9, status: 'DECLINED' })]
    expect(openOffers(list, NOW).map((o) => o.id)).toEqual([1, 2, 3, 4])
  })
  it('survives a non-array', () => {
    expect(openOffers(undefined)).toEqual([])
    expect(openOffers(null)).toEqual([])
  })
})

describe('isUrgent', () => {
  it('is true inside 48 hours only', () => {
    expect(isUrgent(offer({ validUntil: iso(1) }), NOW)).toBe(true)
    expect(isUrgent(offer({ validUntil: iso(3) }), NOW)).toBe(false)
    expect(isUrgent(offer({ validUntil: iso(-1) }), NOW)).toBe(false)
    expect(isUrgent(offer({ validUntil: null }), NOW)).toBe(false)
  })
})

describe('offerLabels', () => {
  it('uses the company name, and adds the role when a company made two offers', () => {
    const labels = offerLabels([offer({ id: 1 }), offer({ id: 2, companyName: 'Beta' }), offer({ id: 3, companyName: 'Beta', designation: 'Analyst' }), offer({ id: 4, companyName: 'Beta', designation: 'Tester' })])
    expect(labels[1]).toBe('Acme')
    expect(labels[3]).toBe('Beta (Analyst)')
    expect(labels[4]).toBe('Beta (Tester)')
  })
})

describe('workMode', () => {
  it('reads remote, hybrid and on-site from the location, role or terms', () => {
    expect(workMode(offer({ location: 'Remote (India)' }))).toBe('Remote')
    expect(workMode(offer({ location: 'Pune', terms: 'Hybrid, three days in office' }))).toBe('Hybrid')
    expect(workMode(offer({ terms: 'This is an on-site role.' }))).toBe('On-site')
    expect(workMode(offer({ terms: 'Work from home allowed' }))).toBe('Remote')
    expect(workMode(offer())).toBeNull()
    expect(workMode(null)).toBeNull()
  })
})

describe('importanceLabel', () => {
  it('names each band and clamps', () => {
    expect([0, 2, 5, 8, 10].map(importanceLabel)).toEqual(['Does not matter', 'Low importance', 'Medium importance', 'High importance', 'Most important'])
    expect(importanceLabel(-4)).toBe('Does not matter')
    expect(importanceLabel(99)).toBe('Most important')
    expect(importanceLabel('x')).toBe('Does not matter')
  })
})

describe('settings', () => {
  it('cleans weights, falling back to the defaults for junk and clamping to 0-10', () => {
    expect(cleanWeights(null)).toEqual(DEFAULT_WEIGHTS)
    expect(cleanWeights({ salary: 99, location: -3, brand: 'abc', joining: 4.6 })).toEqual({ salary: 10, location: 0, brand: DEFAULT_WEIGHTS.brand, joining: 5 })
  })
  it('cleans ratings and the city', () => {
    const s = cleanSettings({ weights: {}, city: 'x'.repeat(200), ratings: { 1: 7, 2: 'bad', 3: 40, 4: null } })
    expect(s.city).toHaveLength(60)
    expect(s.ratings).toEqual({ 1: 7, 3: 10 })
    expect(cleanSettings({ city: 5, ratings: 'x' })).toEqual({ weights: DEFAULT_WEIGHTS, city: '', ratings: {} })
  })
  it('saves and loads per user', () => {
    const st = memory()
    expect(saveSettings(7, { weights: { salary: 2, location: 3, brand: 4, joining: 5 }, city: 'Pune', ratings: { 9: 8 } }, st)).toBe(true)
    expect(loadSettings(7, st)).toEqual({ weights: { salary: 2, location: 3, brand: 4, joining: 5 }, city: 'Pune', ratings: { 9: 8 } })
    expect(loadSettings(8, st)).toEqual(cleanSettings(null)) // another user sees the defaults
  })
  it('returns the defaults for corrupt JSON, and never throws when storage is missing or blocked', () => {
    expect(loadSettings(1, memory({ 'campushire.offers.compare.1': '{not json' }))).toEqual(cleanSettings(null))
    expect(loadSettings(1, null)).toEqual(cleanSettings(null))
    const blocked = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('full') } }
    expect(loadSettings(1, blocked)).toEqual(cleanSettings(null))
    expect(saveSettings(1, cleanSettings(null), blocked)).toBe(false)
    expect(saveSettings(1, cleanSettings(null), null)).toBe(true) // nothing to save into is not an error
  })
})

describe('scoreOffers', () => {
  const trio = [offer({ id: 1, companyName: 'A', packageLpa: 12 }), offer({ id: 2, companyName: 'B', packageLpa: 9 }), offer({ id: 3, companyName: 'C', packageLpa: 6 })]

  it('is deterministic: the same input gives the same output, and input order does not matter', () => {
    const a = scoreOffers(trio, settings())
    const b = scoreOffers([...trio].reverse(), settings())
    expect(a.ranked.map((r) => [r.offer.id, r.score, r.rank])).toEqual(b.ranked.map((r) => [r.offer.id, r.score, r.rank]))
    expect(scoreOffers(trio, settings())).toEqual(a)
  })

  it('scores pay relative to the best package: best 100, 25% below 50, half or less 0', () => {
    const r = scoreOffers(trio, settings())
    expect(r.ranked.map((x) => x.score)).toEqual([100, 50, 0])
    expect(r.ranked.map((x) => x.rank)).toEqual([1, 2, 3])
    expect(r.ranked.every((x) => !x.tied)).toBe(true)
  })

  it('weighs factors by their sliders', () => {
    const offers = [offer({ id: 1, companyName: 'Rich', packageLpa: 20 }), offer({ id: 2, companyName: 'Loved', packageLpa: 16 })]
    const ratings = { 1: 0, 2: 10 }
    expect(scoreOffers(offers, settings({ weights: { salary: 10, location: 0, brand: 0, joining: 0 }, ratings })).ranked[0].offer.companyName).toBe('Rich')
    expect(scoreOffers(offers, settings({ weights: { salary: 1, location: 0, brand: 10, joining: 0 }, ratings })).ranked[0].offer.companyName).toBe('Loved')
  })

  it('computes the weighted average to one decimal', () => {
    const offers = [offer({ id: 1, packageLpa: 10 }), offer({ id: 2, packageLpa: 8 })]
    // offer 2: salary 0.6 (weight 3), brand 0.5 default missing (weight 1): (1.8 + 0.5) / 4 = 57.5
    const r = scoreOffers(offers, settings({ weights: { salary: 3, location: 0, brand: 1, joining: 0 } }))
    expect(r.ranked.find((x) => x.offer.id === 2).score).toBe(57.5)
  })

  it('shares a rank on equal scores and breaks the listing order by package, deadline, then id', () => {
    const offers = [offer({ id: 5, packageLpa: 10, validUntil: iso(9) }), offer({ id: 3, packageLpa: 10, validUntil: iso(2) }), offer({ id: 4, packageLpa: 10, validUntil: iso(2) })]
    const r = scoreOffers(offers, settings())
    expect(r.ranked.map((x) => x.offer.id)).toEqual([3, 4, 5])
    expect(r.ranked.every((x) => x.rank === 1 && x.tied)).toBe(true)
  })

  it('a tie on score is listed with the higher package first even when the score ignores pay', () => {
    const offers = [offer({ id: 1, packageLpa: 8 }), offer({ id: 2, packageLpa: 14 })]
    const r = scoreOffers(offers, settings({ weights: { salary: 0, location: 0, brand: 10, joining: 0 }, ratings: { 1: 6, 2: 6 } }))
    expect(r.ranked.map((x) => x.offer.id)).toEqual([2, 1])
    expect(r.ranked.map((x) => x.rank)).toEqual([1, 1])
  })

  it('reports allZero and scores 0 when no slider is above 0', () => {
    const r = scoreOffers(trio, settings({ weights: { salary: 0, location: 0, brand: 0, joining: 0 } }))
    expect(r.allZero).toBe(true)
    expect(r.ranked.every((x) => x.score === 0 && x.rank === 1)).toBe(true)
    expect(explainTopPick(r, settings())).toBeNull()
  })

  it('treats missing facts as neutral, flags them, and never produces NaN', () => {
    const offers = [offer({ id: 1, packageLpa: null, joiningDate: null, location: null }), offer({ id: 2, packageLpa: 10 })]
    const r = scoreOffers(offers, { weights: { salary: 5, location: 5, brand: 5, joining: 5 }, city: 'Pune', ratings: {} })
    const first = r.ranked.find((x) => x.offer.id === 1)
    expect(first.factors.salary.missing).toBe(true)
    expect(first.factors.location.missing).toBe(true)
    expect(first.factors.joining.missing).toBe(true)
    expect(first.factors.brand.missing).toBe(true)
    expect(r.ranked.every((x) => Number.isFinite(x.score))).toBe(true)
    expect(first.score).toBe(50)
  })

  it('handles zero, negative and non-numeric packages without dividing by zero', () => {
    const r = scoreOffers([offer({ id: 1, packageLpa: 0 }), offer({ id: 2, packageLpa: -3 }), offer({ id: 3, packageLpa: 'abc' })], settings())
    expect(r.ranked.every((x) => x.score === 50 && x.factors.salary.missing)).toBe(true)
  })

  it('scores location against a preferred city, and counts remote as nearly as good', () => {
    const offers = [offer({ id: 1, location: 'Pune, Maharashtra' }), offer({ id: 2, location: 'Remote' }), offer({ id: 3, location: 'Delhi' }), offer({ id: 4, location: null })]
    const r = scoreOffers(offers, settings({ weights: { salary: 0, location: 10, brand: 0, joining: 0 }, city: '  pune ' }))
    const byId = Object.fromEntries(r.ranked.map((x) => [x.offer.id, x.score]))
    expect(byId).toEqual({ 1: 100, 2: 80, 3: 25, 4: 50 })
  })

  it('treats location as neutral for everyone when no city is given', () => {
    const r = scoreOffers([offer({ id: 1, location: 'Pune' }), offer({ id: 2, location: 'Delhi' })], settings({ weights: { salary: 0, location: 10, brand: 0, joining: 0 } }))
    expect(r.ranked.map((x) => x.score)).toEqual([50, 50])
    expect(r.ranked.every((x) => x.factors.location.neutral)).toBe(true)
  })

  it('prefers a later joining date for the flexibility factor, and is neutral when dates are equal or unknown', () => {
    const later = scoreOffers([offer({ id: 1, joiningDate: '2027-01-01' }), offer({ id: 2, joiningDate: '2027-03-01' })], settings({ weights: { salary: 0, location: 0, brand: 0, joining: 10 } }))
    expect(later.ranked.map((x) => [x.offer.id, x.score])).toEqual([[2, 100], [1, 0]])
    const same = scoreOffers([offer({ id: 1 }), offer({ id: 2 })], settings({ weights: { salary: 0, location: 0, brand: 0, joining: 10 } }))
    expect(same.ranked.map((x) => x.score)).toEqual([50, 50])
    const one = scoreOffers([offer({ id: 1, joiningDate: null }), offer({ id: 2, joiningDate: '2027-03-01' })], settings({ weights: { salary: 0, location: 0, brand: 0, joining: 10 } }))
    expect(one.ranked.map((x) => x.score)).toEqual([50, 50])
  })

  it('uses the student\'s own rating for brand and growth', () => {
    const r = scoreOffers([offer({ id: 1 }), offer({ id: 2 })], settings({ weights: { salary: 0, location: 0, brand: 10, joining: 0 }, ratings: { 1: 9, 2: 3 } }))
    expect(r.ranked.map((x) => [x.offer.id, x.score])).toEqual([[1, 90], [2, 30]])
  })

  it('copes with no offers and bad input', () => {
    expect(scoreOffers([], settings()).ranked).toEqual([])
    expect(scoreOffers(undefined, undefined).ranked).toEqual([])
    expect(scoreOffers([offer()], undefined).ranked).toHaveLength(1)
  })
})

describe('bestValues', () => {
  it('picks the highest package, earliest deadline, earliest joining date and best rating', () => {
    const offers = [offer({ id: 1, packageLpa: 8, validUntil: iso(2), joiningDate: '2027-02-01' }), offer({ id: 2, packageLpa: 12, validUntil: iso(6), joiningDate: '2027-01-05' })]
    expect(bestValues(offers, { 1: 4, 2: 9 })).toEqual({ package: [2], deadline: [1], joining: [2], brand: [2] })
  })
  it('lists every offer on a tie at the top', () => {
    const offers = [offer({ id: 1, packageLpa: 12 }), offer({ id: 2, packageLpa: 12 }), offer({ id: 3, packageLpa: 5 })]
    expect(bestValues(offers).package).toEqual([1, 2])
  })
  it('gives no badge when everything is equal or only one offer has the fact', () => {
    const equal = [offer({ id: 1, validUntil: null, joiningDate: null }), offer({ id: 2, validUntil: null, joiningDate: null })]
    expect(bestValues(equal)).toEqual({ package: [], deadline: [], joining: [], brand: [] })
    const partial = [offer({ id: 1, joiningDate: '2027-01-01' }), offer({ id: 2, joiningDate: null })]
    expect(bestValues(partial, { 1: 5 }).joining).toEqual([])
    expect(bestValues(partial, { 1: 5 }).brand).toEqual([])
  })
})

describe('explainTopPick', () => {
  it('names the strongest factors behind the top pick', () => {
    const offers = [offer({ id: 1, companyName: 'Acme', packageLpa: 14, location: 'Delhi' }), offer({ id: 2, companyName: 'Beta', packageLpa: 11, location: 'Pune' })]
    const s = { weights: { salary: 8, location: 3, brand: 0, joining: 0 }, city: 'Pune', ratings: {} }
    const why = explainTopPick(scoreOffers(offers, s), s)
    expect(why).toMatch(/^Acme leads on your priorities, mostly because of the highest package \(14 LPA\)\./)
  })
  it('mentions location and ratings when they decide it', () => {
    const offers = [offer({ id: 1, companyName: 'Acme', packageLpa: 10, location: 'Pune' }), offer({ id: 2, companyName: 'Beta', packageLpa: 10, location: 'Delhi' })]
    const s = { weights: { salary: 5, location: 6, brand: 5, joining: 0 }, city: 'Pune', ratings: { 1: 8, 2: 2 } }
    const why = explainTopPick(scoreOffers(offers, s), s)
    expect(why).toContain('a location (Pune) that matches Pune')
    expect(why).toContain('your 8/10 rating')
  })
  it('says so when the top offers are tied', () => {
    const offers = [offer({ id: 1, companyName: 'Acme' }), offer({ id: 2, companyName: 'Beta' })]
    expect(explainTopPick(scoreOffers(offers, settings()), settings())).toBe('Acme and Beta are tied on your priorities, so the numbers alone cannot separate them.')
  })
  it('warns when the margin is small', () => {
    const offers = [offer({ id: 1, companyName: 'Acme', packageLpa: 10 }), offer({ id: 2, companyName: 'Beta', packageLpa: 9.9 })]
    expect(explainTopPick(scoreOffers(offers, settings()), settings())).toContain('The gap is small')
  })
  it('does not claim a reason it cannot back up when the leader\'s edge is only in missing data', () => {
    const offers = [offer({ id: 1, companyName: 'Acme', packageLpa: 10 }), offer({ id: 2, companyName: 'Beta', packageLpa: 10 })]
    const s = { weights: { salary: 5, location: 0, brand: 5, joining: 0 }, city: '', ratings: { 1: 7 } }
    const result = scoreOffers(offers, s)
    expect(result.ranked[0].offer.id).toBe(1)
    expect(explainTopPick(result, s)).toContain('your 7/10 rating')
  })
  it('uses the role to tell two offers from one company apart', () => {
    const offers = [offer({ id: 1, companyName: 'Acme', designation: 'Dev', packageLpa: 14 }), offer({ id: 2, companyName: 'Acme', designation: 'QA', packageLpa: 9 })]
    expect(explainTopPick(scoreOffers(offers, settings()), settings())).toMatch(/^Acme \(Dev\) leads/)
  })
  it('returns null for fewer than two offers', () => {
    expect(explainTopPick(scoreOffers([offer()], settings()), settings())).toBeNull()
    expect(explainTopPick(scoreOffers([], settings()), settings())).toBeNull()
  })
})
