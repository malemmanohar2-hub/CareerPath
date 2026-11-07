import { render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Companies from './Companies'

const h = vi.hoisted(() => ({ rows: [], calls: [], totals: null, totalsMode: 'ok' }))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: () => {}, info: () => {} }) }))
vi.mock('../../services/adminService', () => ({
  adminService: {
    companies: async (p) => { h.calls.push(p); return { items: h.rows, page: 0, size: 20, totalElements: h.rows.length, totalPages: 1 } },
    dashboard: async () => {
      if (h.totalsMode === 'fail') throw new Error('dashboard unavailable')
      if (h.totalsMode === 'pending') return new Promise(() => {})
      return h.totals
    },
    documents: async () => [],
    setCompanyStatus: async () => ({}),
  },
}))

const company = (over = {}) => ({
  id: 5, name: 'Acme Corp', industry: 'Software', emailDomain: 'acme.com', website: 'https://acme.com', status: 'PENDING',
  recruiters: 2, documents: 3, registeredAt: '2026-10-02T10:00:00Z', ...over,
})
const summary = () => screen.getByRole('region', { name: 'Company summary' })
const stat = (name) => within(summary()).getByText(name).closest('.card')

describe('Admin companies page', () => {
  beforeEach(() => {
    h.rows = [company()]; h.calls.length = 0; h.totalsMode = 'ok'
    h.totals = { companiesApproved: 9, companiesPending: 2, companiesRejected: 1, companiesSuspended: 3, recruitersTotal: 14 }
  })

  it('keeps listing companies with their status and a Manage button', async () => {
    render(<MemoryRouter><Companies /></MemoryRouter>)
    const row = await screen.findByRole('row', { name: /Acme Corp/ })
    expect(within(row).getByText('Pending review')).toBeInTheDocument()
    expect(within(row).getByRole('button', { name: 'Manage Acme Corp' })).toBeInTheDocument()
    expect(h.calls[0]).toMatchObject({ status: '', page: 0 })
  })

  it('shows the company numbers from the dashboard', async () => {
    render(<MemoryRouter><Companies /></MemoryRouter>)
    await screen.findByRole('region', { name: 'Company summary' })
    expect(within(stat('Approved')).getByText('9')).toBeInTheDocument()
    expect(within(stat('Pending review')).getByText('2')).toBeInTheDocument()
    expect(within(stat('Rejected')).getByText('1')).toBeInTheDocument()
    expect(within(stat('Suspended')).getByText('3')).toBeInTheDocument()
    expect(within(stat('Recruiters')).getByText('14')).toBeInTheDocument()
  })

  it('shows zeros, not NaN, for an empty or incomplete dashboard', async () => {
    h.totals = { companiesApproved: 0, companiesPending: null }
    render(<MemoryRouter><Companies /></MemoryRouter>)
    await screen.findByRole('region', { name: 'Company summary' })
    for (const label of ['Approved', 'Pending review', 'Rejected', 'Suspended', 'Recruiters']) {
      expect(within(stat(label)).getByText('0')).toBeInTheDocument()
    }
    expect(summary().textContent).not.toMatch(/NaN/)
  })

  it('shows no cards if the dashboard numbers fail, and the table still works', async () => {
    h.totalsMode = 'fail'
    render(<MemoryRouter><Companies /></MemoryRouter>)
    expect(await screen.findByRole('row', { name: /Acme Corp/ })).toBeInTheDocument()
    await waitFor(() => expect(h.calls.length).toBeGreaterThan(0))
    expect(screen.queryByRole('region', { name: 'Company summary' })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows no cards while the dashboard numbers are still loading, and the table still works', async () => {
    h.totalsMode = 'pending'
    render(<MemoryRouter><Companies /></MemoryRouter>)
    expect(await screen.findByRole('row', { name: /Acme Corp/ })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Company summary' })).not.toBeInTheDocument()
  })
})
