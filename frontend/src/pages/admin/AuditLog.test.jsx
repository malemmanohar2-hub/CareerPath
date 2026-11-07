import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AuditLog, { ENTITY_TYPES, humanizeAction } from './AuditLog'

const h = vi.hoisted(() => ({ rows: [], totalPages: 1, calls: [], actions: [], actionsFail: null, listFail: null, hang: false }))

vi.mock('../../services/phase9Service', () => ({
  auditService: {
    list: async (p) => {
      h.calls.push(p)
      if (h.hang) return new Promise(() => {})
      if (h.listFail) { const f = h.listFail; h.listFail = null; throw f }
      return { items: h.rows, page: p.page, size: 20, totalElements: h.rows.length, totalPages: h.totalPages }
    },
    actions: async () => { if (h.actionsFail) throw h.actionsFail; return h.actions },
  },
}))

const apiError = (status, message) => Object.assign(new Error('x'), { response: { status, data: { message, fieldErrors: [] } } })
const entry = (over = {}) => ({
  id: 1, actorName: 'Priya Sharma', actorEmail: 'priya@college.edu', actorRole: 'ADMIN', action: 'REPORT_EXPORTED', entityType: 'REPORT', entityId: 12,
  ipAddress: '203.0.113.7', createdAt: '2026-10-05T08:15:00Z', ...over,
})
const last = () => h.calls.at(-1)

describe('humanizeAction', () => {
  it('turns constants into readable sentences', () => {
    expect(humanizeAction('REPORT_EXPORTED')).toBe('Report exported')
    expect(humanizeAction('USER_LOGIN_FAILED')).toBe('User login failed')
    expect(humanizeAction('LOGIN')).toBe('Login')
  })
  it('copes with odd input', () => {
    expect(humanizeAction('already nice')).toBe('Already nice')
    expect(humanizeAction('  __SPACED__OUT_ ')).toBe('Spaced out')
    expect(humanizeAction('')).toBe('-')
    expect(humanizeAction(null)).toBe('-')
    expect(humanizeAction(undefined)).toBe('-')
  })
})

describe('Audit log page', () => {
  beforeEach(() => {
    h.rows = [entry()]; h.totalPages = 1; h.calls.length = 0; h.actions = ['REPORT_EXPORTED', 'JOB_CLOSED']; h.actionsFail = null; h.listFail = null; h.hang = false
  })

  it('says the log is read-only and records who did what', async () => {
    render(<AuditLog />)
    expect(screen.getByText(/read-only record of who did what/i)).toBeInTheDocument()
    await screen.findByText('Priya Sharma')
  })

  it('shows time, person with role, readable action, entity and IP', async () => {
    h.rows = [
      entry(),
      entry({ id: 2, actorName: null, actorEmail: null, actorRole: null, action: 'EMAIL_RETRY_SCHEDULED', entityType: 'EMAIL', entityId: null, ipAddress: null }),
      entry({ id: 3, actorName: 'Ravi Kumar', actorEmail: 'ravi@acme.com', actorRole: 'RECRUITER', action: 'OFFER_PUBLISHED', entityType: 'OFFER', entityId: 40 }),
    ]
    render(<AuditLog />)
    const first = await screen.findByRole('row', { name: /Priya Sharma/ })
    expect(within(first).getByText('priya@college.edu')).toBeInTheDocument()
    expect(within(first).getByText('Admin')).toBeInTheDocument()
    expect(within(first).getByText('Report exported')).toBeInTheDocument()
    expect(within(first).getByText('Report #12')).toBeInTheDocument()
    expect(within(first).getByText('203.0.113.7')).toBeInTheDocument()
    expect(within(first).getAllByRole('cell')[0]).toHaveTextContent(/2026|Oct/)
    const system = screen.getByRole('row', { name: /Email retry scheduled/ })
    expect(within(system).getByText('System')).toBeInTheDocument()
    expect(within(system).getByText('Email')).toBeInTheDocument()
    const rec = screen.getByRole('row', { name: /Ravi Kumar/ })
    expect(within(rec).getByText('Recruiter')).toBeInTheDocument()
    expect(within(rec).getByText('Offer #40')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'When' })).toHaveAttribute('scope', 'col')
  })

  it('loads with no filters and the first page', async () => {
    render(<AuditLog />)
    await screen.findByText('Priya Sharma')
    expect(h.calls[0]).toEqual({ actor: '', action: '', entityType: '', from: '', to: '', page: 0, size: 20 })
  })

  it('fills the action filter from the server, plus All actions, with readable labels', async () => {
    render(<AuditLog />)
    const select = await screen.findByLabelText('Action')
    await within(select).findByRole('option', { name: 'Job closed' })
    expect(within(select).getByRole('option', { name: 'All actions' })).toBeInTheDocument()
    expect(within(select).getByRole('option', { name: 'Report exported' })).toHaveValue('REPORT_EXPORTED')
    expect(within(select).getAllByRole('option')).toHaveLength(3)
  })

  it('still works when the action list cannot be loaded', async () => {
    h.actionsFail = apiError(500, 'nope')
    render(<AuditLog />)
    expect(await screen.findByText('Priya Sharma')).toBeInTheDocument()
    expect(within(screen.getByLabelText('Action')).getAllByRole('option')).toHaveLength(1)
  })

  it('offers every common entity type', async () => {
    render(<AuditLog />)
    const select = await screen.findByLabelText('Entity type')
    expect(within(select).getAllByRole('option')).toHaveLength(ENTITY_TYPES.length + 1)
    expect(within(select).getByRole('option', { name: 'All types' })).toBeInTheDocument()
    expect(within(select).getByRole('option', { name: 'Announcement' })).toHaveValue('ANNOUNCEMENT')
  })

  it('sends the chosen action, entity type and dates, and goes back to page 1', async () => {
    h.totalPages = 4
    const user = userEvent.setup()
    render(<AuditLog />)
    await screen.findByText('Page 1 of 4')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(last().page).toBe(1))
    await within(screen.getByLabelText('Action')).findByRole('option', { name: 'Job closed' })
    await user.selectOptions(screen.getByLabelText('Action'), 'JOB_CLOSED')
    await waitFor(() => expect(last()).toMatchObject({ action: 'JOB_CLOSED', page: 0 }))
    await user.selectOptions(screen.getByLabelText('Entity type'), 'JOB')
    await waitFor(() => expect(last()).toMatchObject({ entityType: 'JOB' }))
    await user.type(screen.getByLabelText('From'), '2026-10-01')
    await user.type(screen.getByLabelText('To'), '2026-10-31')
    await waitFor(() => expect(last()).toEqual({ actor: '', action: 'JOB_CLOSED', entityType: 'JOB', from: '2026-10-01', to: '2026-10-31', page: 0, size: 20 }))
  })

  it('debounces the person search: typing sends one request, not one per letter', async () => {
    const user = userEvent.setup()
    render(<AuditLog />)
    await screen.findByText('Priya Sharma')
    const before = h.calls.length
    await user.type(screen.getByLabelText('Person'), '  priya ')
    expect(h.calls.length).toBe(before) // nothing sent while still typing
    await waitFor(() => expect(last().actor).toBe('priya'))
    expect(h.calls.length).toBe(before + 1)
  })

  it('does not ask the server when From is after To, and says why', async () => {
    const user = userEvent.setup()
    render(<AuditLog />)
    await screen.findByText('Priya Sharma')
    const before = h.calls.length
    await user.type(screen.getByLabelText('To'), '2026-10-01')
    await waitFor(() => expect(last().to).toBe('2026-10-01'))
    await user.type(screen.getByLabelText('From'), '2026-11-01')
    expect(await screen.findByText('The From date must not be after the To date.')).toBeInTheDocument()
    await screen.findByText('No matching entries')
    expect(h.calls.every((c) => !(c.from && c.to && c.from > c.to))).toBe(true)
    expect(h.calls.length).toBeGreaterThan(before)
  })

  it('pages through the entries', async () => {
    h.totalPages = 3
    const user = userEvent.setup()
    render(<AuditLog />)
    await screen.findByText('Page 1 of 3')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await screen.findByText('Page 2 of 3')
    expect(last().page).toBe(1)
    await user.click(screen.getByRole('button', { name: 'Previous' }))
    await screen.findByText('Page 1 of 3')
    expect(last().page).toBe(0)
  })

  it('shows a plain empty state when nothing was ever recorded', async () => {
    h.rows = []
    render(<AuditLog />)
    expect(await screen.findByText('Nothing recorded yet')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
  })

  it('shows a different empty state when filters match nothing, and Clear filters resets them', async () => {
    h.rows = []
    const user = userEvent.setup()
    render(<AuditLog />)
    await screen.findByText('Nothing recorded yet')
    await user.selectOptions(screen.getByLabelText('Entity type'), 'USER')
    expect(await screen.findByText('No matching entries')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(await screen.findByText('Nothing recorded yet')).toBeInTheDocument()
    expect(screen.getByLabelText('Entity type')).toHaveValue('')
    expect(last()).toEqual({ actor: '', action: '', entityType: '', from: '', to: '', page: 0, size: 20 })
  })

  it('shows a loading state', async () => {
    h.hang = true
    render(<AuditLog />)
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
    await within(screen.getByLabelText('Action')).findByRole('option', { name: 'Job closed' })
  })

  it('shows the error and retries', async () => {
    h.listFail = apiError(500, 'The audit log is unavailable.')
    const user = userEvent.setup()
    render(<AuditLog />)
    expect(await screen.findByText('The audit log is unavailable.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Priya Sharma')).toBeInTheDocument()
  })
})
