import { render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Students from './Students'

const h = vi.hoisted(() => ({ listCalls: [], enrol: [], account: [], rows: [], totals: null, totalsMode: 'ok' }))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: () => {}, info: () => {} }) }))
vi.mock('../../services/adminService', () => ({
  adminService: {
    dashboard: async () => {
      if (h.totalsMode === 'fail') throw new Error('dashboard unavailable')
      if (h.totalsMode === 'pending') return new Promise(() => {})
      return h.totals
    },
    students: async (params) => { h.listCalls.push(params); return { items: h.rows, page: 0, size: 20, totalElements: h.rows.length, totalPages: 1 } },
    reviewEnrollment: async (id, body) => { h.enrol.push([id, body]) },
    setAccountStatus: async (id, body) => { h.account.push([id, body]) },
  },
}))

const row = (over = {}) => ({
  profileId: 21, userId: 9, fullName: 'Asha Rao', email: 'asha@college.edu', rollNumber: 'CS001', collegeName: 'ABC College',
  department: 'IT', graduationYear: 2026, cgpa: 8.4, enrollmentStatus: 'UNVERIFIED', placementStatus: 'NOT_PLACED',
  profileCompletion: 55, accountStatus: 'ACTIVE', registeredAt: '2026-11-01T09:00:00Z', ...over,
})

describe('Admin Students page', () => {
  beforeEach(() => {
    h.listCalls.length = 0; h.enrol.length = 0; h.account.length = 0; h.rows = [row()]
    h.totals = { studentsTotal: 0, studentsVerified: 0, studentsUnverified: 0, studentsPlaced: 0, suspendedAccounts: 0 }; h.totalsMode = 'ok'
  })

  it('starts on students awaiting verification', async () => {
    render(<MemoryRouter><Students /></MemoryRouter>)
    expect(await screen.findByText('Asha Rao')).toBeInTheDocument()
    expect(h.listCalls[0]).toMatchObject({ enrollment: 'UNVERIFIED' })
  })

  it('debounces search and sends the term', async () => {
    const user = userEvent.setup()
    render(<MemoryRouter><Students /></MemoryRouter>)
    await screen.findByText('Asha Rao')
    await user.type(screen.getByLabelText('Search'), 'asha')
    await waitFor(() => expect(h.listCalls.at(-1)).toMatchObject({ q: 'asha', page: 0 }), { timeout: 2000 })
    // typing four characters must not fire four requests
    expect(h.listCalls.filter((c) => c.q && c.q !== 'asha')).toHaveLength(0)
  })

  it('verifies enrolment with one click', async () => {
    const user = userEvent.setup()
    render(<MemoryRouter><Students /></MemoryRouter>)
    await user.click(await screen.findByRole('button', { name: 'Verify Asha Rao' }))
    await waitFor(() => expect(h.enrol).toEqual([[21, { decision: 'VERIFY' }]]))
  })

  it('requires a reason to reject and sends it', async () => {
    const user = userEvent.setup()
    render(<MemoryRouter><Students /></MemoryRouter>)
    await user.click(await screen.findByRole('button', { name: 'Reject Asha Rao' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Reject enrolment' }))
    expect(await within(dialog).findByText('Please enter a reason.')).toBeInTheDocument()
    expect(h.enrol).toHaveLength(0)
    await user.type(within(dialog).getByLabelText(/Reason/), 'Roll number not in college records')
    await user.click(within(dialog).getByRole('button', { name: 'Reject enrolment' }))
    await waitFor(() => expect(h.enrol).toEqual([[21, { decision: 'REJECT', remarks: 'Roll number not in college records' }]]))
  })

  it('suspends an active account after confirmation (reason optional)', async () => {
    const user = userEvent.setup()
    render(<MemoryRouter><Students /></MemoryRouter>)
    await user.click(await screen.findByRole('button', { name: 'Suspend Asha Rao' }))
    const dialog = await screen.findByRole('dialog')
    expect(h.account).toHaveLength(0)
    await user.click(within(dialog).getByRole('button', { name: 'Suspend' }))
    await waitFor(() => expect(h.account).toEqual([[9, { status: 'SUSPENDED', reason: '' }]]))
  })

  it('offers reactivation for suspended accounts only', async () => {
    h.rows = [row({ accountStatus: 'SUSPENDED' })]
    render(<MemoryRouter><Students /></MemoryRouter>)
    expect(await screen.findByRole('button', { name: 'Reactivate Asha Rao' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Suspend Asha Rao' })).not.toBeInTheDocument()
  })

  it('hides Verify for an already verified student', async () => {
    h.rows = [row({ enrollmentStatus: 'VERIFIED' })]
    render(<MemoryRouter><Students /></MemoryRouter>)
    await screen.findByText('Asha Rao')
    expect(screen.queryByRole('button', { name: 'Verify Asha Rao' })).not.toBeInTheDocument()
  })

  it('shows an empty state with no matches', async () => {
    h.rows = []
    render(<MemoryRouter><Students /></MemoryRouter>)
    expect(await screen.findByText('No students match')).toBeInTheDocument()
  })

  describe('summary cards', () => {
    const summary = () => screen.getByRole('region', { name: 'Student summary' })
    const stat = (name) => within(summary()).getByText(name).closest('.card')

    it('shows the student totals from the dashboard numbers', async () => {
      h.totals = { studentsTotal: 120, studentsVerified: 100, studentsUnverified: 20, studentsPlaced: 30, suspendedAccounts: 3 }
      render(<MemoryRouter><Students /></MemoryRouter>)
      await screen.findByRole('region', { name: 'Student summary' })
      expect(within(stat('Registered')).getByText('120')).toBeInTheDocument()
      expect(within(stat('Enrolment verified')).getByText('100')).toBeInTheDocument()
      expect(within(stat('Awaiting verification')).getByText('20')).toBeInTheDocument()
      expect(within(stat('Placed')).getByText('30')).toBeInTheDocument()
      expect(within(stat('Suspended accounts')).getByText('3')).toBeInTheDocument()
      expect(await screen.findByText('Asha Rao')).toBeInTheDocument()
    })

    it('shows zeros, not NaN, for an empty or incomplete dashboard', async () => {
      h.totals = { studentsTotal: 0, studentsVerified: null }
      render(<MemoryRouter><Students /></MemoryRouter>)
      await screen.findByRole('region', { name: 'Student summary' })
      for (const label of ['Registered', 'Enrolment verified', 'Awaiting verification', 'Placed', 'Suspended accounts']) {
        expect(within(stat(label)).getByText('0')).toBeInTheDocument()
      }
      expect(summary().textContent).not.toMatch(/NaN/)
    })

    it('shows no cards if the dashboard numbers fail, and the table still works', async () => {
      h.totalsMode = 'fail'
      render(<MemoryRouter><Students /></MemoryRouter>)
      expect(await screen.findByText('Asha Rao')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Verify/ })).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Student summary' })).not.toBeInTheDocument()
    })

    it('shows no cards while the dashboard numbers are still loading, and the table still works', async () => {
      h.totalsMode = 'pending'
      render(<MemoryRouter><Students /></MemoryRouter>)
      expect(await screen.findByText('Asha Rao')).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Student summary' })).not.toBeInTheDocument()
    })
  })
})
