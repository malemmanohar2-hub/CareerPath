import { render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Jobs from './Jobs'

const h = vi.hoisted(() => ({ rows: [], calls: [], analytics: null, analyticsMode: 'ok' }))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: () => {}, info: () => {} }) }))
vi.mock('../../services/adminService', () => ({
  adminService: {
    jobs: async (p) => { h.calls.push(p); return { items: h.rows, page: 0, size: 20, totalElements: h.rows.length, totalPages: 1 } },
    setJobStatus: async () => ({}),
  },
}))
vi.mock('../../services/phase9Service', () => ({
  analyticsService: {
    admin: async () => {
      if (h.analyticsMode === 'fail') throw new Error('analytics unavailable')
      if (h.analyticsMode === 'pending') return new Promise(() => {})
      return h.analytics
    },
  },
}))

const job = (over = {}) => ({
  id: 3, title: 'Backend Engineer', companyName: 'Acme Corp', jobType: 'FULL_TIME', status: 'PUBLISHED', minCgpa: 7, maxActiveBacklogs: 0,
  applicationDeadline: '2026-12-01T10:00:00Z', applicationCount: 12, openings: 5, ...over,
})
const summary = () => screen.getByRole('region', { name: 'Job summary' })
const stat = (name) => within(summary()).getByText(name).closest('.card')

describe('Admin jobs page', () => {
  beforeEach(() => {
    h.rows = [job()]; h.calls.length = 0; h.analyticsMode = 'ok'
    h.analytics = { jobsPublished: 17, applications: 340, interviewsUpcoming: 8, companiesApproved: 9 }
  })

  it('keeps listing published jobs first, with a Close button', async () => {
    render(<MemoryRouter><Jobs /></MemoryRouter>)
    const row = await screen.findByRole('row', { name: /Backend Engineer/ })
    expect(within(row).getByText('12 / 5 openings')).toBeInTheDocument()
    expect(within(row).getByRole('button', { name: 'Close Backend Engineer' })).toBeInTheDocument()
    expect(h.calls[0]).toMatchObject({ status: 'PUBLISHED', page: 0 })
  })

  it('shows the job numbers from the placement analytics', async () => {
    render(<MemoryRouter><Jobs /></MemoryRouter>)
    await screen.findByRole('region', { name: 'Job summary' })
    expect(within(stat('Published jobs')).getByText('17')).toBeInTheDocument()
    expect(within(stat('Applications received')).getByText('340')).toBeInTheDocument()
    expect(within(stat('Upcoming interviews')).getByText('8')).toBeInTheDocument()
    expect(within(stat('Approved companies')).getByText('9')).toBeInTheDocument()
  })

  it('shows zeros, not NaN, for empty or incomplete analytics', async () => {
    h.analytics = { jobsPublished: 0, applications: null }
    render(<MemoryRouter><Jobs /></MemoryRouter>)
    await screen.findByRole('region', { name: 'Job summary' })
    for (const label of ['Published jobs', 'Applications received', 'Upcoming interviews', 'Approved companies']) {
      expect(within(stat(label)).getByText('0')).toBeInTheDocument()
    }
    expect(summary().textContent).not.toMatch(/NaN/)
  })

  it('shows no cards if the analytics fail, and the table still works', async () => {
    h.analyticsMode = 'fail'
    render(<MemoryRouter><Jobs /></MemoryRouter>)
    expect(await screen.findByRole('row', { name: /Backend Engineer/ })).toBeInTheDocument()
    await waitFor(() => expect(h.calls.length).toBeGreaterThan(0))
    expect(screen.queryByRole('region', { name: 'Job summary' })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows no cards while the analytics are still loading, and the table still works', async () => {
    h.analyticsMode = 'pending'
    render(<MemoryRouter><Jobs /></MemoryRouter>)
    expect(await screen.findByRole('row', { name: /Backend Engineer/ })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Job summary' })).not.toBeInTheDocument()
  })
})
