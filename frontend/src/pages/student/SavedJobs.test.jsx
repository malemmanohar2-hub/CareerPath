import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SavedJobs from './SavedJobs'

const h = vi.hoisted(() => ({ list: [], failList: null, calls: [] }))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: () => {}, info: () => {} }) }))
vi.mock('../../services/jobService', () => ({
  studentJobService: {
    saved: async () => { if (h.failList) throw h.failList; return JSON.parse(JSON.stringify(h.list)) },
    save: async (id) => { h.calls.push(['save', id]) },
    unsave: async (id) => { h.calls.push(['unsave', id]) },
  },
}))

const day = 86400000
const view = (id, title, jobOver = {}) => ({
  job: { id, companyId: 3, companyName: 'Acme Corp', title, status: 'PUBLISHED', jobType: 'FULL_TIME', location: 'Hyderabad', workMode: 'HYBRID',
    salaryMinLpa: 6, salaryMaxLpa: 12, applicationDeadline: new Date(Date.now() + 5 * day).toISOString(), requiredSkills: ['Java'], preferredSkills: [], ...jobOver },
  eligibility: { status: 'ELIGIBLE', checks: [], skillMatchPercent: 80, missingRequiredSkills: [], missingPreferredSkills: [] },
  applicationId: null, applicationStatus: null, saved: true,
})
const renderPage = () => render(<MemoryRouter><SavedJobs /></MemoryRouter>)

describe('SavedJobs page', () => {
  beforeEach(() => { h.list = [view(1, 'Backend Engineer'), view(2, 'Data Analyst')]; h.failList = null; h.calls.length = 0 })

  it('lists the bookmarked jobs, each marked as saved and linking to its page', async () => {
    renderPage()
    expect(await screen.findByRole('link', { name: 'Backend Engineer' })).toHaveAttribute('href', '/student/jobs/1')
    expect(screen.getByRole('link', { name: 'Data Analyst' })).toHaveAttribute('href', '/student/jobs/2')
    expect(screen.getAllByRole('button', { name: /from saved jobs/ })).toHaveLength(2)
  })

  it('takes a job off the page as soon as it is unsaved', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Remove Backend Engineer from saved jobs' }))
    await waitFor(() => expect(h.calls).toEqual([['unsave', 1]]))
    await waitFor(() => expect(screen.queryByText('Backend Engineer')).not.toBeInTheDocument())
    expect(screen.getByText('Data Analyst')).toBeInTheDocument()
  })

  it('shows jobs that have closed without a link, and says so', async () => {
    h.list = [view(1, 'Backend Engineer'), view(2, 'Old Role', { status: 'CLOSED' }), view(3, 'Late Role', { applicationDeadline: new Date(Date.now() - day).toISOString() })]
    renderPage()
    await screen.findByText('Old Role')
    expect(screen.queryByRole('link', { name: 'Old Role' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Late Role' })).not.toBeInTheDocument()
    expect(screen.getAllByText('Closed')).toHaveLength(2)
    expect(screen.getByText('2 of these are no longer accepting applications.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Backend Engineer' })).toBeInTheDocument()
  })

  it('invites the student to browse when nothing is saved', async () => {
    h.list = []
    renderPage()
    expect(await screen.findByText('No saved jobs yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Browse jobs' })).toHaveAttribute('href', '/student/jobs')
  })

  it('shows the server message when loading fails', async () => {
    h.failList = Object.assign(new Error('x'), { response: { status: 500, data: { message: 'Could not load saved jobs.' } } })
    renderPage()
    expect(await screen.findByText('Could not load saved jobs.')).toBeInTheDocument()
  })
})
