import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Applications from './Applications'
import { APPLICATION_STATUS } from '../../utils/status'
import { formatDate } from '../../utils/files'

const h = vi.hoisted(() => ({ rows: [], totalPages: 1, calls: [], listFail: null, hang: false, analytics: null, analyticsMode: 'ok' }))

vi.mock('../../services/phase9Service', () => ({
  analyticsService: {
    admin: async () => {
      if (h.analyticsMode === 'fail') throw new Error('analytics unavailable')
      if (h.analyticsMode === 'pending' || h.hang) return new Promise(() => {})
      return h.analytics
    },
  },
  adminApplicationService: {
    list: async (p) => {
      h.calls.push(p)
      if (h.hang) return new Promise(() => {})
      if (h.listFail) { const f = h.listFail; h.listFail = null; throw f }
      return { items: h.rows, page: p.page, size: 20, totalElements: h.rows.length, totalPages: h.totalPages }
    },
  },
}))

const apiError = (status, message) => Object.assign(new Error('x'), { response: { status, data: { message, fieldErrors: [] } } })
const app = (over = {}) => ({
  applicationId: 1, studentName: 'Asha Rao', studentEmail: 'asha@college.edu', department: 'Computer Science', companyName: 'Acme Corp', jobTitle: 'Backend Engineer',
  status: 'SHORTLISTED', appliedAt: '2026-10-02T10:00:00Z', updatedAt: '2026-10-06T12:00:00Z', ...over,
})
const last = () => h.calls.at(-1)

describe('Admin applications page', () => {
  beforeEach(() => {
    h.rows = [app()]; h.totalPages = 1; h.calls.length = 0; h.listFail = null; h.hang = false
    h.analytics = { applications: 0, applicationsByStatus: [] }; h.analyticsMode = 'ok'
  })

  it('lists each application with student, department, job, company, status and dates', async () => {
    h.rows = [app(), app({ applicationId: 2, studentName: 'Zara Khan', studentEmail: 'zara@college.edu', department: null, status: 'REJECTED', jobTitle: 'Data Analyst', companyName: 'Globex' })]
    render(<Applications />)
    const row = await screen.findByRole('row', { name: /Asha Rao/ })
    expect(within(row).getByText('asha@college.edu')).toBeInTheDocument()
    expect(within(row).getByText('Computer Science')).toBeInTheDocument()
    expect(within(row).getByText('Backend Engineer')).toBeInTheDocument()
    expect(within(row).getByText('Acme Corp')).toBeInTheDocument()
    expect(within(row).getByText('Shortlisted')).toBeInTheDocument()
    expect(within(row).getByText(formatDate('2026-10-02T10:00:00Z'))).toBeInTheDocument()
    expect(within(row).getByText(formatDate('2026-10-06T12:00:00Z'))).toBeInTheDocument()
    const other = screen.getByRole('row', { name: /Zara Khan/ })
    expect(within(other).getByText('Not selected')).toBeInTheDocument()
    expect(within(other).getByText('Globex')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Status' })).toHaveAttribute('scope', 'col')
  })

  it('is read-only: no row actions', async () => {
    render(<Applications />)
    await screen.findByText('Asha Rao')
    expect(within(screen.getByRole('table')).queryByRole('button')).not.toBeInTheDocument()
    expect(screen.getByText(/read-only/)).toBeInTheDocument()
  })

  it('loads the first page with no filters', async () => {
    render(<Applications />)
    await screen.findByText('Asha Rao')
    expect(h.calls[0]).toEqual({ status: '', q: '', page: 0, size: 20 })
  })

  it('offers every application status with its friendly label', async () => {
    render(<Applications />)
    const select = await screen.findByLabelText('Status')
    const options = within(select).getAllByRole('option')
    expect(options).toHaveLength(Object.keys(APPLICATION_STATUS).length + 1)
    expect(within(select).getByRole('option', { name: 'All statuses' })).toHaveValue('')
    for (const [value, s] of Object.entries(APPLICATION_STATUS)) expect(within(select).getByRole('option', { name: s.label })).toHaveValue(value)
  })

  it('filters by status and returns to page 1', async () => {
    h.totalPages = 3
    const user = userEvent.setup()
    render(<Applications />)
    await screen.findByText('Page 1 of 3')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(last().page).toBe(1))
    await user.selectOptions(screen.getByLabelText('Status'), 'HR_INTERVIEW')
    await waitFor(() => expect(last()).toEqual({ status: 'HR_INTERVIEW', q: '', page: 0, size: 20 }))
  })

  it('debounces the search and sends it trimmed', async () => {
    const user = userEvent.setup()
    render(<Applications />)
    await screen.findByText('Asha Rao')
    const before = h.calls.length
    await user.type(screen.getByRole('searchbox'), ' acme ')
    expect(h.calls.length).toBe(before)
    await waitFor(() => expect(last().q).toBe('acme'))
    expect(h.calls.length).toBe(before + 1)
  })

  it('pages through the results', async () => {
    h.totalPages = 2
    const user = userEvent.setup()
    render(<Applications />)
    await screen.findByText('Page 1 of 2')
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await screen.findByText('Page 2 of 2')
    expect(last().page).toBe(1)
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
  })

  it('distinguishes "nothing yet" from "nothing matches"', async () => {
    h.rows = []
    const user = userEvent.setup()
    render(<Applications />)
    expect(await screen.findByText('No applications yet')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Status'), 'SELECTED')
    expect(await screen.findByText('No matching applications')).toBeInTheDocument()
  })

  it('shows a loading state', () => {
    h.hang = true
    render(<Applications />)
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
  })

  it('shows the error and retries', async () => {
    h.listFail = apiError(500, 'Applications are unavailable.')
    const user = userEvent.setup()
    render(<Applications />)
    expect(await screen.findByText('Applications are unavailable.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Asha Rao')).toBeInTheDocument()
  })

  describe('summary cards', () => {
    const summary = () => screen.getByRole('region', { name: 'Application summary' })
    const stat = (name) => within(summary()).getByText(name).closest('.card')

    it('adds up the stages from the analytics', async () => {
      h.analytics = {
        applications: 120,
        applicationsByStatus: [
          { name: 'APPLIED', value: 30 }, { name: 'UNDER_REVIEW', value: 20 }, { name: 'SHORTLISTED', value: 10 }, { name: 'ASSESSMENT', value: 5 },
          { name: 'TECHNICAL_INTERVIEW', value: 4 }, { name: 'HR_INTERVIEW', value: 1 }, { name: 'SELECTED', value: 8 }, { name: 'OFFER_ACCEPTED', value: 7 },
          { name: 'REJECTED', value: 25 }, { name: 'WITHDRAWN', value: 10 },
        ],
      }
      render(<Applications />)
      await screen.findByRole('region', { name: 'Application summary' })
      expect(within(stat('Total applications')).getByText('120')).toBeInTheDocument()
      expect(within(stat('In progress')).getByText('70')).toBeInTheDocument()
      expect(within(stat('Selected or placed')).getByText('15')).toBeInTheDocument()
      expect(within(stat('Not selected')).getByText('25')).toBeInTheDocument()
      expect(await screen.findByText('Asha Rao')).toBeInTheDocument()
    })

    it('shows zeros, not NaN, when the analytics are empty or incomplete', async () => {
      h.analytics = { applications: null, applicationsByStatus: [{ name: 'REJECTED', value: null }] }
      render(<Applications />)
      await screen.findByRole('region', { name: 'Application summary' })
      for (const label of ['Total applications', 'In progress', 'Selected or placed', 'Not selected']) {
        expect(within(stat(label)).getByText('0')).toBeInTheDocument()
      }
      expect(summary().textContent).not.toMatch(/NaN/)
    })

    it('shows no cards if the analytics fail, and the list still works', async () => {
      h.analyticsMode = 'fail'
      render(<Applications />)
      expect(await screen.findByText('Asha Rao')).toBeInTheDocument()
      await waitFor(() => expect(h.calls.length).toBeGreaterThan(0))
      expect(screen.queryByRole('region', { name: 'Application summary' })).not.toBeInTheDocument()
      expect(screen.queryByText(/could not load/i)).not.toBeInTheDocument()
    })

    it('shows no cards while the analytics are still loading, and the list still works', async () => {
      h.analyticsMode = 'pending'
      render(<Applications />)
      expect(await screen.findByText('Asha Rao')).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Application summary' })).not.toBeInTheDocument()
    })
  })
})
