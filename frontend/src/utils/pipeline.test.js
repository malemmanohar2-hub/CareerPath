import { describe, expect, it } from 'vitest'
import { CORE_COLUMNS, PIPELINE_COLUMNS, VIEW_KEY, applyOverrides, canMove, groupByStatus, readView, saveView, visibleColumns } from './pipeline'

const row = (id, status, allowedActions = []) => ({ applicationId: id, status, allowedActions })
const store = (initial) => { const d = initial ? { [VIEW_KEY]: initial } : {}; return { d, getItem: (k) => d[k] ?? null, setItem: (k, v) => { d[k] = v } } }

describe('canMove', () => {
  it('only allows what the server listed, and never the same column', () => {
    const r = row(1, 'APPLIED', ['SHORTLISTED', 'REJECTED'])
    expect(canMove(r, 'SHORTLISTED')).toBe(true)
    expect(canMove(r, 'HR_INTERVIEW')).toBe(false)
    expect(canMove(r, 'APPLIED')).toBe(false)
    expect(canMove(row(2, 'REJECTED', []), 'APPLIED')).toBe(false)
    expect(canMove(null, 'APPLIED')).toBe(false)
    expect(canMove({ status: 'APPLIED' }, 'SHORTLISTED')).toBe(false)
  })
})

describe('columns and grouping', () => {
  it('always draws the eight core columns in flow order', () => {
    expect(visibleColumns([])).toEqual(CORE_COLUMNS)
    expect(CORE_COLUMNS[0]).toBe('APPLIED')
    expect(CORE_COLUMNS.at(-1)).toBe('REJECTED')
  })

  it('adds outcome columns only when someone is in them, after the core ones', () => {
    expect(visibleColumns([row(1, 'OFFER_ACCEPTED')])).toEqual([...CORE_COLUMNS, 'OFFER_ACCEPTED'])
    expect(visibleColumns([row(1, 'WITHDRAWN'), row(2, 'OFFER_DECLINED')])).toEqual([...CORE_COLUMNS, 'OFFER_DECLINED', 'WITHDRAWN'])
  })

  it('keeps an unknown status visible instead of dropping the card', () => {
    expect(visibleColumns([row(1, 'ON_HOLD')]).at(-1)).toBe('ON_HOLD')
    expect(groupByStatus([row(1, 'ON_HOLD')]).ON_HOLD).toHaveLength(1)
  })

  it('groups rows by status and keeps order within a column', () => {
    const g = groupByStatus([row(1, 'APPLIED'), row(2, 'SHORTLISTED'), row(3, 'APPLIED')])
    expect(g.APPLIED.map((r) => r.applicationId)).toEqual([1, 3])
    expect(g.SHORTLISTED).toHaveLength(1)
    expect(g.REJECTED).toEqual([])
  })

  it('knows every status of the application flow', () => {
    expect(PIPELINE_COLUMNS).toHaveLength(11)
  })
})

describe('applyOverrides', () => {
  it('moves the card, locks it, and leaves others alone', () => {
    const rows = [row(1, 'APPLIED', ['SHORTLISTED']), row(2, 'APPLIED', ['SHORTLISTED'])]
    const out = applyOverrides(rows, { 1: 'SHORTLISTED' })
    expect(out[0]).toMatchObject({ status: 'SHORTLISTED', allowedActions: [], pending: true })
    expect(out[1]).toBe(rows[1])
    expect(rows[0].status).toBe('APPLIED') // original untouched
  })
})

describe('view preference', () => {
  it('defaults to list, remembers board, and survives blocked storage', () => {
    expect(readView(store())).toBe('list')
    expect(readView(store('board'))).toBe('board')
    expect(readView(store('junk'))).toBe('list')
    expect(readView({ getItem: () => { throw new Error('blocked') } })).toBe('list')
    expect(readView(null)).toBe('list')
    const s = store()
    saveView('board', s)
    expect(s.d[VIEW_KEY]).toBe('board')
    saveView('whatever', s)
    expect(s.d[VIEW_KEY]).toBe('list')
    expect(() => saveView('board', { setItem: () => { throw new Error('quota') } })).not.toThrow()
  })
})
