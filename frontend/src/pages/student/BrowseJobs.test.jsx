import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import BrowseJobs from './BrowseJobs'

const h = vi.hoisted(() => ({ calls: [], items: [], saves: [], total: null }))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: () => {}, info: () => {} }) }))

vi.mock('../../services/jobService', () => ({
  studentJobService: {
    browse: async (p) => { h.calls.push(p); return { items: h.items, page: 0, size: 12, totalElements: h.total ?? h.items.length, totalPages: 1 } },
    save: async (id) => { h.saves.push(['save', id]) },
    unsave: async (id) => { h.saves.push(['unsave', id]) },
  },
}))

const view = (id, title, status, extra = {}) => ({
  job: { id, companyName: 'Acme Corp', title, jobType: 'FULL_TIME', location: 'Hyderabad', workMode: 'HYBRID', salaryMinLpa: 6, salaryMaxLpa: 12,
    applicationDeadline: new Date(Date.now() + 5 * 86400000).toISOString(), requiredSkills: ['Java', 'SQL'], preferredSkills: [] },
  eligibility: { status, checks: [], skillMatchPercent: 70, missingRequiredSkills: [], missingPreferredSkills: [] },
  applicationId: null, applicationStatus: null, ...extra,
})

const renderPage = () => render(<MemoryRouter><BrowseJobs /></MemoryRouter>)

describe('BrowseJobs page', () => {
  beforeEach(() => { h.calls.length = 0; h.saves.length = 0; h.total = null; h.items = [view(1, 'Backend Engineer', 'ELIGIBLE'), view(2, 'Data Analyst', 'NOT_ELIGIBLE'), view(3, 'QA Engineer', 'NOT_VERIFIED')] })

  it('shows each job with the server eligibility verdict', async () => {
    renderPage()
    expect(await screen.findByText('Backend Engineer')).toBeInTheDocument()
    expect(screen.getByText('Eligible')).toBeInTheDocument()
    expect(screen.getByText('Not eligible')).toBeInTheDocument()
    expect(screen.getByText('Not yet verified')).toBeInTheDocument()
  })

  it('shows the application status instead of the verdict once applied', async () => {
    h.items = [view(1, 'Backend Engineer', 'ELIGIBLE', { applicationId: 9, applicationStatus: 'SHORTLISTED' })]
    renderPage()
    expect(await screen.findByText('Shortlisted')).toBeInTheDocument()
    expect(screen.queryByText('Eligible')).not.toBeInTheDocument()
  })

  it('links each card to its detail page', async () => {
    renderPage()
    const link = await screen.findByRole('link', { name: 'Backend Engineer' })
    expect(link).toHaveAttribute('href', '/student/jobs/1')
  })

  it('debounces search and sends type and mode filters', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Backend Engineer')
    await user.type(screen.getByLabelText('Search'), 'data')
    await waitFor(() => expect(h.calls.at(-1)).toMatchObject({ q: 'data', page: 0 }), { timeout: 2000 })
    await user.selectOptions(screen.getByLabelText('Type'), 'INTERNSHIP')
    await waitFor(() => expect(h.calls.at(-1)).toMatchObject({ type: 'INTERNSHIP' }))
    await user.selectOptions(screen.getByLabelText('Work mode'), 'REMOTE')
    await waitFor(() => expect(h.calls.at(-1)).toMatchObject({ mode: 'REMOTE' }))
  })

  it('sorts, filters by salary and freshness, and starts with none of them applied', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Backend Engineer')
    expect(h.calls[0]).toMatchObject({ page: 0, size: 12 })
    expect(h.calls[0].sort).toBeFalsy()
    expect(h.calls[0].minSalary).toBeFalsy()
    expect(h.calls[0].postedWithinDays).toBeFalsy()
    await user.selectOptions(screen.getByLabelText('Sort by'), 'salary')
    await waitFor(() => expect(h.calls.at(-1)).toMatchObject({ sort: 'salary', page: 0 }))
    await user.selectOptions(screen.getByLabelText('Salary'), '8')
    await waitFor(() => expect(h.calls.at(-1)).toMatchObject({ minSalary: '8', sort: 'salary' }))
    await user.selectOptions(screen.getByLabelText('Posted'), '7')
    await waitFor(() => expect(h.calls.at(-1)).toMatchObject({ postedWithinDays: '7', minSalary: '8', sort: 'salary' }))
  })

  it('says how many jobs match and clears every filter in one click', async () => {
    const user = userEvent.setup()
    h.total = 27
    renderPage()
    await screen.findByText('Backend Engineer')
    expect(screen.getByText('27 jobs found')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Type'), 'INTERNSHIP')
    await user.selectOptions(screen.getByLabelText('Salary'), '5')
    await user.click(await screen.findByRole('button', { name: 'Clear filters' }))
    expect(screen.getByLabelText('Type')).toHaveValue('')
    expect(screen.getByLabelText('Salary')).toHaveValue('')
    await waitFor(() => expect(h.calls.at(-1).type).toBeFalsy())
    expect(h.calls.at(-1).minSalary).toBeFalsy()
  })

  it('does not offer to clear filters when only the sort order changed', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Backend Engineer')
    await user.selectOptions(screen.getByLabelText('Sort by'), 'newest')
    await waitFor(() => expect(h.calls.at(-1)).toMatchObject({ sort: 'newest' }))
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
  })

  it('marks recent jobs as New and shows saved jobs as saved', async () => {
    h.items = [
      view(1, 'Fresh Role', 'ELIGIBLE', { saved: true }),
      view(2, 'Old Role', 'ELIGIBLE'),
    ]
    h.items[0].job.publishedAt = new Date(Date.now() - 86400000).toISOString()
    h.items[1].job.publishedAt = new Date(Date.now() - 20 * 86400000).toISOString()
    renderPage()
    await screen.findByText('Fresh Role')
    expect(screen.getAllByText('New')).toHaveLength(1)
    expect(screen.getByRole('button', { name: /Remove Fresh Role from saved jobs/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Save Old Role' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('saves and unsaves a job from its card', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Save Backend Engineer' }))
    await waitFor(() => expect(h.saves).toEqual([['save', 1]]))
    const saved = await screen.findByRole('button', { name: /Remove Backend Engineer from saved jobs/ })
    await user.click(saved)
    await waitFor(() => expect(h.saves).toEqual([['save', 1], ['unsave', 1]]))
    expect(await screen.findByRole('button', { name: 'Save Backend Engineer' })).toBeInTheDocument()
  })

  it('links the company name to its company page when the job carries one', async () => {
    h.items[0].job.companyId = 44
    renderPage()
    expect(await screen.findByRole('link', { name: 'Acme Corp' })).toHaveAttribute('href', '/student/companies/44')
  })

  it('shows an empty state', async () => {
    h.items = []
    renderPage()
    expect(await screen.findByText('No open jobs match')).toBeInTheDocument()
  })
})
