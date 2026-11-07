import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import MyApplications from './MyApplications'

const h = vi.hoisted(() => ({ apps: [], changes: [] }))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: () => {}, info: () => {} }) }))
vi.mock('../../services/jobService', () => ({
  studentJobService: {
    applications: async () => h.apps,
    changeStatus: async (id, status) => { h.changes.push([id, status]); return {} },
  },
}))

const app = (over = {}) => ({
  id: 1, jobId: 5, jobTitle: 'Backend Engineer', companyName: 'Acme Corp', status: 'APPLIED', resumeVersion: 2,
  appliedAt: '2026-11-01T09:00:00Z', updatedAt: '2026-11-01T09:00:00Z', recruiterFeedback: null, internalNotes: null,
  history: [{ fromStatus: null, toStatus: 'APPLIED', remarks: null, changedByRole: 'STUDENT', changedAt: '2026-11-01T09:00:00Z' }],
  allowedActions: ['WITHDRAWN'], ...over,
})

const renderPage = () => render(<MemoryRouter><MyApplications /></MemoryRouter>)

describe('MyApplications page', () => {
  beforeEach(() => { h.apps = [app()]; h.changes.length = 0 })

  it('points an application in the assessment round to the online exams', async () => {
    h.apps = [app({ status: 'ASSESSMENT', allowedActions: ['WITHDRAWN'] }), app({ id: 2, jobTitle: 'Data Analyst', status: 'SHORTLISTED' })]
    renderPage()
    const card = await screen.findByRole('article', { name: /Backend Engineer at Acme Corp/ })
    expect(within(card).getByRole('link', { name: 'Online assessment: open exams' })).toHaveAttribute('href', '/student/exams')
    const other = screen.getByRole('article', { name: /Data Analyst/ })
    expect(within(other).queryByRole('link', { name: /Online assessment/ })).not.toBeInTheDocument()
  })

  it('shows an empty state with a link to browse jobs', async () => {
    h.apps = []
    renderPage()
    expect(await screen.findByText('No applications yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Browse jobs' })).toHaveAttribute('href', '/student/jobs')
  })

  it('shows the job, resume version and progress timeline', async () => {
    h.apps = [app({ history: [
      { fromStatus: null, toStatus: 'APPLIED', remarks: null, changedByRole: 'STUDENT', changedAt: '2026-11-01T09:00:00Z' },
      { fromStatus: 'APPLIED', toStatus: 'SHORTLISTED', remarks: 'Strong projects', changedByRole: 'RECRUITER', changedAt: '2026-11-02T09:00:00Z' },
    ], status: 'SHORTLISTED' })]
    renderPage()
    const card = await screen.findByRole('article', { name: /Backend Engineer at Acme Corp/ })
    expect(within(card).getByText(/resume v2/)).toBeInTheDocument()
    const timeline = within(card).getByRole('list', { name: 'Application progress' })
    expect(within(timeline).getAllByRole('listitem')).toHaveLength(2)
    expect(within(timeline).getByText(/Strong projects/)).toBeInTheDocument()
  })

  it('shows recruiter feedback for a rejection and offers no actions', async () => {
    h.apps = [app({ status: 'REJECTED', recruiterFeedback: 'Looking for more backend experience', allowedActions: [] })]
    renderPage()
    expect(await screen.findByText('Looking for more backend experience')).toBeInTheDocument()
    expect(within(screen.getByRole('article')).getByText('Not selected')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Withdraw|Accept|Decline/ })).not.toBeInTheDocument()
  })

  it('asks for confirmation before withdrawing, then sends the change', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Withdraw application' }))
    const dialog = await screen.findByRole('dialog')
    expect(h.changes).toHaveLength(0)
    await user.click(within(dialog).getByRole('button', { name: 'Withdraw' }))
    await waitFor(() => expect(h.changes).toEqual([[1, 'WITHDRAWN']]))
  })

  it('lets the student cancel the confirmation without changing anything', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Withdraw application' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    expect(h.changes).toHaveLength(0)
  })

  it('offers accept / decline when selected and sends the chosen action', async () => {
    h.apps = [app({ status: 'SELECTED', allowedActions: ['OFFER_ACCEPTED', 'OFFER_DECLINED'] })]
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByText(/you have been selected/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Accept offer' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Accept offer' }))
    await waitFor(() => expect(h.changes).toEqual([[1, 'OFFER_ACCEPTED']]))
  })

  describe('summary cards', () => {
    const stat = (name) => within(screen.getByRole('region', { name: 'Application summary' })).getByText(name).closest('.card')

    it('counts applications by stage', async () => {
      const statuses = ['APPLIED', 'UNDER_REVIEW', 'SHORTLISTED', 'TECHNICAL_INTERVIEW', 'SELECTED', 'OFFER_ACCEPTED', 'OFFER_DECLINED', 'REJECTED', 'REJECTED', 'WITHDRAWN']
      h.apps = statuses.map((status, i) => app({ id: i + 1, status, allowedActions: [] }))
      renderPage()
      await screen.findAllByRole('article')
      expect(within(stat('Total applications')).getByText('10')).toBeInTheDocument()
      expect(within(stat('In progress')).getByText('4')).toBeInTheDocument()
      expect(within(stat('Shortlisted or further')).getByText('5')).toBeInTheDocument()
      expect(within(stat('Selected / offers')).getByText('2')).toBeInTheDocument()
      expect(within(stat('Not selected')).getByText('2')).toBeInTheDocument()
    })

    it('shows zeros, not NaN, when nothing is in a stage', async () => {
      h.apps = [app({ status: 'WITHDRAWN', allowedActions: [] })]
      renderPage()
      await screen.findByRole('article')
      expect(within(stat('Total applications')).getByText('1')).toBeInTheDocument()
      for (const label of ['In progress', 'Shortlisted or further', 'Selected / offers', 'Not selected']) {
        expect(within(stat(label)).getByText('0')).toBeInTheDocument()
      }
      expect(screen.getByRole('region', { name: 'Application summary' }).textContent).not.toMatch(/NaN/)
    })

    describe('clicking a card', () => {
      const statuses = ['APPLIED', 'SHORTLISTED', 'SELECTED', 'REJECTED', 'REJECTED']
      const titled = () => { h.apps = statuses.map((status, i) => app({ id: i + 1, jobTitle: `Role ${i + 1}`, status, allowedActions: [] })) }
      const shown = () => screen.getAllByRole('article').map((a) => a.getAttribute('aria-label').split(' at ')[0])

      it('shows only those applications, and clicking again shows them all', async () => {
        const user = userEvent.setup()
        titled()
        renderPage()
        await screen.findAllByRole('article')
        expect(shown()).toHaveLength(5)
        const card = screen.getByRole('button', { name: /Not selected/ })
        await user.click(card)
        expect(shown()).toEqual(['Role 4', 'Role 5'])
        expect(card).toHaveAttribute('aria-pressed', 'true')
        await user.click(card)
        expect(shown()).toHaveLength(5)
        expect(card).toHaveAttribute('aria-pressed', 'false')
      })

      it('uses the same grouping as the number on the card', async () => {
        const user = userEvent.setup()
        titled()
        renderPage()
        await screen.findAllByRole('article')
        await user.click(screen.getByRole('button', { name: /Shortlisted or further/ }))
        expect(shown()).toEqual(['Role 2', 'Role 3'])
      })

      it('"Total applications" clears the choice', async () => {
        const user = userEvent.setup()
        titled()
        renderPage()
        await screen.findAllByRole('article')
        await user.click(screen.getByRole('button', { name: /Selected \/ offers/ }))
        expect(shown()).toEqual(['Role 3'])
        await user.click(screen.getByRole('button', { name: /Total applications/ }))
        expect(shown()).toHaveLength(5)
      })
    })

    it('is hidden when there are no applications', async () => {
      h.apps = []
      renderPage()
      await screen.findByText('No applications yet')
      expect(screen.queryByRole('region', { name: 'Application summary' })).not.toBeInTheDocument()
    })
  })
})
