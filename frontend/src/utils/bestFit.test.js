import { describe, expect, it } from 'vitest'
import {
  classifyInviteError, defaultInviteMessage, filterItems, isBulkInvitable, isInvitable, MAX_MESSAGE, pickTop, previewSkills, summarizeBulk, verdictMeta,
} from './bestFit'

const item = (over = {}) => ({ profileId: 1, name: 'A', score: 90, eligible: true, alreadyApplied: false, alreadyInvited: false, ...over })
const apiError = (status, message) => Object.assign(new Error(message), { response: { status, data: { message } } })

describe('verdictMeta', () => {
  it('names each verdict and falls back to low', () => {
    expect(verdictMeta('STRONG')).toEqual({ label: 'Strong fit', tone: 'success' })
    expect(verdictMeta('GOOD').label).toBe('Good fit')
    expect(verdictMeta('PARTIAL').tone).toBe('warning')
    expect(verdictMeta('LOW').label).toBe('Low fit')
    expect(verdictMeta('???').label).toBe('Low fit')
    expect(verdictMeta(undefined).label).toBe('Low fit')
  })
})

describe('defaultInviteMessage', () => {
  it('greets by first name and names the job', () => {
    const m = defaultInviteMessage('Ananya Iyer', 'Backend Engineer')
    expect(m).toContain('Hi Ananya,')
    expect(m).toContain('Backend Engineer')
  })
  it('never exceeds the server limit or contains angle brackets', () => {
    const m = defaultInviteMessage('<b>Bob</b> Roy', `${'x'.repeat(600)}<script>`)
    expect(m.length).toBeLessThanOrEqual(MAX_MESSAGE)
    expect(m).not.toMatch(/[<>]/)
  })
  it('copes with missing values', () => {
    expect(defaultInviteMessage('', '')).toContain('Hi there,')
    expect(defaultInviteMessage(null, null)).toContain('this role')
  })
})

describe('filterItems', () => {
  const list = [item({ profileId: 1, score: 95 }), item({ profileId: 2, score: 72, eligible: false }), item({ profileId: 3, score: 40 })]
  it('keeps everything by default', () => expect(filterItems(list).map((i) => i.profileId)).toEqual([1, 2, 3]))
  it('applies the minimum score (inclusive)', () => {
    expect(filterItems(list, { minScore: 72 }).map((i) => i.profileId)).toEqual([1, 2])
    expect(filterItems(list, { minScore: 80 }).map((i) => i.profileId)).toEqual([1])
  })
  it('can hide students who are not eligible', () => expect(filterItems(list, { hideIneligible: true }).map((i) => i.profileId)).toEqual([1, 3]))
  it('handles a missing list', () => expect(filterItems(undefined)).toEqual([]))
})

describe('who can be invited', () => {
  it('a single invitation skips only invited and applied students', () => {
    expect(isInvitable(item())).toBe(true)
    expect(isInvitable(item({ eligible: false }))).toBe(true)
    expect(isInvitable(item({ alreadyInvited: true }))).toBe(false)
    expect(isInvitable(item({ alreadyApplied: true }))).toBe(false)
  })
  it('"Invite top N" also skips students who are not eligible', () => {
    expect(isBulkInvitable(item())).toBe(true)
    expect(isBulkInvitable(item({ eligible: false }))).toBe(false)
    expect(isBulkInvitable(item({ alreadyInvited: true }))).toBe(false)
  })
  it('pickTop takes the first N invitable students in rank order', () => {
    const list = [item({ profileId: 1 }), item({ profileId: 2, alreadyInvited: true }), item({ profileId: 3, eligible: false }),
      item({ profileId: 4 }), item({ profileId: 5, alreadyApplied: true }), item({ profileId: 6 }), item({ profileId: 7 })]
    expect(pickTop(list, 3).map((i) => i.profileId)).toEqual([1, 4, 6])
    expect(pickTop(list, 10).map((i) => i.profileId)).toEqual([1, 4, 6, 7])
  })
  it('never picks more than 10, nor a negative count', () => {
    const list = Array.from({ length: 30 }, (_, i) => item({ profileId: i + 1 }))
    expect(pickTop(list, 50)).toHaveLength(10)
    expect(pickTop(list, -2)).toEqual([])
    expect(pickTop(list, 'x')).toEqual([])
    expect(pickTop(undefined, 3)).toEqual([])
  })
})

describe('previewSkills', () => {
  it('shows the first few and counts the rest', () => {
    expect(previewSkills(['a', 'b', 'c', 'd', 'e', 'f'], 4)).toEqual({ shown: ['a', 'b', 'c', 'd'], more: 2 })
    expect(previewSkills(['a'], 4)).toEqual({ shown: ['a'], more: 0 })
    expect(previewSkills(null)).toEqual({ shown: [], more: 0 })
  })
})

describe('classifyInviteError', () => {
  it('treats "already invited" and "already applied" conflicts as states, not failures', () => {
    expect(classifyInviteError(apiError(409, 'You have already invited this student to that job.')).kind).toBe('invited')
    expect(classifyInviteError(apiError(409, 'This student has already applied for that job.')).kind).toBe('applied')
  })
  it('keeps the server message for anything else', () => {
    expect(classifyInviteError(apiError(409, 'You can only invite students to a job that is open for applications.')))
      .toEqual({ kind: 'error', message: 'You can only invite students to a job that is open for applications.' })
    expect(classifyInviteError(apiError(404, 'Candidate not found.')).kind).toBe('error')
    expect(classifyInviteError(apiError(400, 'bad')).message).toBe('bad')
  })
  it('explains a network failure', () => {
    const r = classifyInviteError(new Error('Network Error'))
    expect(r.kind).toBe('error')
    expect(r.message).toMatch(/cannot reach the server/i)
  })
})

describe('summarizeBulk', () => {
  it('counts each outcome', () => {
    expect(summarizeBulk([{ outcome: 'sent' }, { outcome: 'sent' }, { outcome: 'already' }, { outcome: 'failed' }])).toEqual({ sent: 2, already: 1, failed: 1, total: 4 })
    expect(summarizeBulk([])).toEqual({ sent: 0, already: 0, failed: 0, total: 0 })
  })
})
