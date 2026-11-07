import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Applications from './Applications'

const h = vi.hoisted(() => ({ calls: [], rows: [], changes: [], bulk: [], bulkResult: null, bulkFail: null, stats: null, statsMode: 'ok' }))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: () => {}, info: () => {} }) }))
vi.mock('../../services/jobService', () => ({ jobService: { list: async () => ({ items: [{ id: 3, title: 'Backend Engineer' }, { id: 4, title: 'Data Analyst' }] }) } }))
vi.mock('../../services/interviewService', () => ({
  applicantService: {
    list: async (p) => { h.calls.push(p); return { items: h.rows, page: 0, size: 20, totalElements: h.rows.length, totalPages: 1 } },
    changeStatus: async (id, status, remarks) => { h.changes.push([id, status, remarks]); return {} },
  },
  interviewService: { schedule: async () => ({}) },
}))
vi.mock('../../services/phase9Service', () => ({
  analyticsService: {
    recruiter: async () => {
      if (h.statsMode === 'fail') throw new Error('analytics unavailable')
      if (h.statsMode === 'pending') return new Promise(() => {})
      return h.stats
    },
  },
}))
vi.mock('../../services/reviewService', () => ({
  reviewService: {
    bulkStatus: async (ids, status, remarks) => {
      if (h.bulkFail) throw h.bulkFail
      h.bulk.push([ids, status, remarks])
      return h.bulkResult || { succeeded: ids.length, failed: 0, items: ids.map((id) => ({ applicationId: id, ok: true, message: 'Updated' })) }
    },
    criteria: async () => ({ jobId: 3, isDefault: true, criteria: [
      { code: 'RELEVANT_SKILLS', label: 'Relevant skills', weight: 40, autoScored: true },
      { code: 'RESUME_COMPLETENESS', label: 'Profile and resume completeness', weight: 60, autoScored: true },
    ] }),
    saveCriteria: async () => ({}),
  },
}))

const row = (over = {}) => ({
  applicationId: 11, jobId: 3, jobTitle: 'Backend Engineer', studentName: 'Asha Rao', studentEmail: 'asha@college.edu', department: 'IT',
  cgpa: 8.4, graduationYear: 2026, status: 'APPLIED', appliedAt: '2026-11-01T09:00:00Z', resumeVersion: 2,
  allowedActions: ['REJECTED', 'SHORTLISTED', 'UNDER_REVIEW'], matchScore: null, ...over,
})
const three = () => [row(), row({ applicationId: 12, studentName: 'Zara Khan', studentEmail: 'zara@college.edu' }), row({ applicationId: 13, studentName: 'Dev Patel', studentEmail: 'dev@college.edu', jobId: 4, jobTitle: 'Data Analyst' })]

function Where() { return <output data-testid="loc">{useLocation().pathname + useLocation().search}</output> }
const renderPage = (props = {}) => render(
  <MemoryRouter initialEntries={['/recruiter/applications']}>
    <Routes><Route path="*" element={<><Applications {...props} /><Where /></>} /></Routes>
  </MemoryRouter>,
)
const last = () => h.calls.at(-1)

describe('Recruiter Applications page', () => {
  beforeEach(() => {
    h.calls.length = 0; h.changes.length = 0; h.bulk.length = 0; h.bulkResult = null; h.bulkFail = null; h.rows = [row()]
    h.stats = { applications: 0, shortlisted: 0, interviewsUpcoming: 0, hires: 0, shortlistRate: 0 }; h.statsMode = 'ok'
  })

  it('lists candidates with academics, resume version and status', async () => {
    renderPage()
    expect(await screen.findByText('Asha Rao')).toBeInTheDocument()
    expect(screen.getByText('asha@college.edu')).toBeInTheDocument()
    expect(screen.getByText(/CGPA 8.4/)).toBeInTheDocument()
    expect(screen.getByText('resume v2')).toBeInTheDocument()
    expect(within(screen.getByRole('row', { name: /Asha Rao/ })).getByText('Applied')).toBeInTheDocument()
  })

  it('links every candidate to their full review', async () => {
    renderPage()
    expect(await screen.findByRole('link', { name: 'Asha Rao' })).toHaveAttribute('href', '/recruiter/applications/11')
    expect(screen.getByRole('link', { name: 'Review Asha Rao' })).toHaveAttribute('href', '/recruiter/applications/11')
  })

  it('shows an empty state when nobody has applied', async () => {
    h.rows = []
    renderPage()
    expect(await screen.findByText('No applications yet')).toBeInTheDocument()
  })

  it('offers Schedule interview only for shortlisted-or-later candidates', async () => {
    h.rows = [row(), row({ applicationId: 12, studentName: 'Zara Khan', status: 'SHORTLISTED', allowedActions: ['ASSESSMENT'] })]
    renderPage()
    await screen.findByText('Zara Khan')
    expect(screen.getByRole('button', { name: 'Schedule interview for Zara Khan' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Schedule interview for Asha Rao' })).not.toBeInTheDocument()
  })

  it('hides Update status when no moves are possible (final states)', async () => {
    h.rows = [row({ status: 'REJECTED', allowedActions: [] })]
    renderPage()
    await screen.findByText('Asha Rao')
    expect(screen.queryByRole('button', { name: /Update status/ })).not.toBeInTheDocument()
  })

  it('moves a candidate forward without needing feedback', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Update status of Asha Rao' }))
    const dialog = await screen.findByRole('dialog')
    await user.selectOptions(within(dialog).getByLabelText('Move to'), 'SHORTLISTED')
    await user.click(within(dialog).getByRole('button', { name: 'Update' }))
    await waitFor(() => expect(h.changes).toHaveLength(1))
    expect(h.changes[0].slice(0, 2)).toEqual([11, 'SHORTLISTED'])
    expect(h.changes[0][2] || '').toBe('')
  })

  it('requires feedback to reject and passes it on', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Update status of Asha Rao' }))
    const dialog = await screen.findByRole('dialog')
    await user.selectOptions(within(dialog).getByLabelText('Move to'), 'REJECTED')
    await user.click(within(dialog).getByRole('button', { name: 'Update' }))
    expect(await within(dialog).findByText(/give feedback/i)).toBeInTheDocument()
    expect(h.changes).toHaveLength(0)
    await user.type(within(dialog).getByLabelText('Feedback'), 'Needs more backend depth')
    await user.click(within(dialog).getByRole('button', { name: 'Update' }))
    await waitFor(() => expect(h.changes).toEqual([[11, 'REJECTED', 'Needs more backend depth']]))
  })

  it('filters by status and by job', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Asha Rao')
    await user.selectOptions(screen.getByLabelText('Status'), 'SHORTLISTED')
    await waitFor(() => expect(last()).toMatchObject({ status: 'SHORTLISTED', page: 0 }))
    await waitFor(() => expect(screen.getByRole('option', { name: 'Backend Engineer' })).toBeInTheDocument())
    await user.selectOptions(screen.getByLabelText('Job'), '3')
    await waitFor(() => expect(last()).toMatchObject({ jobId: '3' }))
  })

  it('starts on the requested status for the Shortlisted view', async () => {
    renderPage({ initialStatus: 'SHORTLISTED', title: 'Shortlisted students' })
    expect(await screen.findByRole('heading', { name: 'Shortlisted students' })).toBeInTheDocument()
    expect(last()).toMatchObject({ status: 'SHORTLISTED' })
    expect(screen.getByLabelText('Status')).toHaveValue('SHORTLISTED')
  })

  // ---------------------------------------------------------------- selection and bulk actions

  describe('selection and bulk actions', () => {
    beforeEach(() => { h.rows = three() })

    it('shows no bulk bar until someone is selected', async () => {
      renderPage()
      await screen.findByText('Asha Rao')
      expect(screen.queryByRole('region', { name: 'Bulk actions' })).not.toBeInTheDocument()
    })

    it('selects individual candidates and counts them', async () => {
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('checkbox', { name: 'Select Asha Rao' }))
      await user.click(screen.getByRole('checkbox', { name: 'Select Zara Khan' }))
      expect(within(screen.getByRole('region', { name: 'Bulk actions' })).getByText('2 selected')).toBeInTheDocument()
    })

    it('select-all toggles the whole page, and the header shows a mixed state', async () => {
      const user = userEvent.setup()
      renderPage()
      const all = await screen.findByRole('checkbox', { name: 'Select all candidates on this page' })
      await user.click(screen.getByRole('checkbox', { name: 'Select Asha Rao' }))
      expect(all.indeterminate).toBe(true)
      await user.click(all)
      expect(screen.getByText('3 selected')).toBeInTheDocument()
      expect(all.checked).toBe(true)
      await user.click(all)
      expect(screen.queryByRole('region', { name: 'Bulk actions' })).not.toBeInTheDocument()
    })

    it('shortlists everyone selected in one call', async () => {
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('checkbox', { name: 'Select Asha Rao' }))
      await user.click(screen.getByRole('checkbox', { name: 'Select Zara Khan' }))
      await user.click(screen.getByRole('button', { name: 'Shortlist' }))
      await waitFor(() => expect(h.bulk).toHaveLength(1))
      expect(h.bulk[0][0]).toEqual([11, 12])
      expect(h.bulk[0][1]).toBe('SHORTLISTED')
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Bulk actions' })).not.toBeInTheDocument()) // selection cleared
    })

    it('can mark candidates as under review', async () => {
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('checkbox', { name: 'Select Dev Patel' }))
      await user.click(screen.getByRole('button', { name: 'Mark under review' }))
      await waitFor(() => expect(h.bulk[0].slice(0, 2)).toEqual([[13], 'UNDER_REVIEW']))
    })

    it('needs feedback before rejecting several students and sends it with the request', async () => {
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('checkbox', { name: 'Select Asha Rao' }))
      await user.click(screen.getByRole('checkbox', { name: 'Select Zara Khan' }))
      await user.click(screen.getByRole('button', { name: 'Reject…' }))
      const dialog = await screen.findByRole('dialog', { name: 'Reject 2 candidates' })
      await user.click(within(dialog).getByRole('button', { name: 'Reject 2' }))
      expect(await within(dialog).findByText('Please enter a reason.')).toBeInTheDocument()
      expect(h.bulk).toHaveLength(0)
      await user.type(within(dialog).getByLabelText('Feedback for the students'), 'Not shortlisted this round')
      await user.click(within(dialog).getByRole('button', { name: 'Reject 2' }))
      await waitFor(() => expect(h.bulk).toEqual([[[11, 12], 'REJECTED', 'Not shortlisted this round']]))
    })

    it('names each candidate that could not be updated and why', async () => {
      h.bulkResult = { succeeded: 1, failed: 1, items: [
        { applicationId: 11, ok: true, message: 'Updated' },
        { applicationId: 12, ok: false, message: 'An application that is rejected cannot be changed to shortlisted.' },
      ] }
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('checkbox', { name: 'Select Asha Rao' }))
      await user.click(screen.getByRole('checkbox', { name: 'Select Zara Khan' }))
      await user.click(screen.getByRole('button', { name: 'Shortlist' }))
      expect(await screen.findByText('Some candidates could not be updated')).toBeInTheDocument()
      expect(screen.getByText(/Zara Khan: An application that is rejected cannot be changed to shortlisted\./)).toBeInTheDocument()
      expect(screen.queryByText(/Asha Rao: /)).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Dismiss' }))
      expect(screen.queryByText('Some candidates could not be updated')).not.toBeInTheDocument()
    })

    it('keeps the selection when the request itself fails', async () => {
      h.bulkFail = Object.assign(new Error('x'), { response: { status: 500, data: { message: 'Server error.' } } })
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('checkbox', { name: 'Select Asha Rao' }))
      await user.click(screen.getByRole('button', { name: 'Shortlist' }))
      await waitFor(() => expect(screen.getByRole('button', { name: 'Shortlist' })).toBeEnabled())
      expect(screen.getByText('1 selected')).toBeInTheDocument()
    })

    it('Compare needs 2 to 4 candidates of the same job', async () => {
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('checkbox', { name: 'Select Asha Rao' }))
      const compare = () => screen.getByRole('button', { name: /^Compare selected candidates/ })
      expect(compare()).toBeDisabled()
      expect(compare()).toHaveAttribute('title', 'Select at least 2 candidates')

      await user.click(screen.getByRole('checkbox', { name: 'Select Dev Patel' })) // a different job
      expect(compare()).toBeDisabled()
      expect(compare()).toHaveAttribute('title', 'Candidates must be for the same job')

      await user.click(screen.getByRole('checkbox', { name: 'Select Dev Patel' }))
      await user.click(screen.getByRole('checkbox', { name: 'Select Zara Khan' }))
      expect(compare()).toBeEnabled()
    })

    it('Compare opens the comparison page with the chosen ids', async () => {
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('checkbox', { name: 'Select Asha Rao' }))
      await user.click(screen.getByRole('checkbox', { name: 'Select Zara Khan' }))
      await user.click(screen.getByRole('button', { name: /^Compare selected candidates/ }))
      expect(screen.getByTestId('loc')).toHaveTextContent('/recruiter/applications/compare?ids=11,12')
    })

    it('does not allow comparing more than four', async () => {
      h.rows = [11, 12, 13, 14, 15].map((id) => row({ applicationId: id, studentName: `Student ${id}`, studentEmail: `s${id}@x.edu` }))
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('checkbox', { name: 'Select all candidates on this page' }))
      const compare = screen.getByRole('button', { name: /^Compare selected candidates/ })
      expect(compare).toBeDisabled()
      expect(compare).toHaveAttribute('title', 'Compare up to 4 candidates at a time')
    })

    it('clears the selection with one click, and when the filters change', async () => {
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('checkbox', { name: 'Select Asha Rao' }))
      await user.click(screen.getByRole('button', { name: 'Clear selection' }))
      expect(screen.queryByRole('region', { name: 'Bulk actions' })).not.toBeInTheDocument()

      await user.click(screen.getByRole('checkbox', { name: 'Select Asha Rao' }))
      await user.selectOptions(screen.getByLabelText('Status'), 'APPLIED')
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Bulk actions' })).not.toBeInTheDocument())
    })
  })

  // ---------------------------------------------------------------- sorting by match and criteria

  describe('match sorting and scoring criteria', () => {
    it('only sends sort=match once a job is chosen, and explains why until then', async () => {
      const user = userEvent.setup()
      renderPage()
      await screen.findByText('Asha Rao')
      await user.selectOptions(screen.getByLabelText('Sort'), 'match')
      expect(await screen.findByText(/Choose a job to sort its applicants by match/)).toBeInTheDocument()
      expect(last().sort).toBeFalsy()
      await waitFor(() => expect(screen.getByRole('option', { name: 'Backend Engineer' })).toBeInTheDocument())
      await user.selectOptions(screen.getByLabelText('Job'), '3')
      await waitFor(() => expect(last()).toMatchObject({ jobId: '3', sort: 'match' }))
      expect(screen.queryByText(/Choose a job to sort its applicants by match/)).not.toBeInTheDocument()
    })

    it('shows a Match column with each candidate\'s score when sorted by match', async () => {
      h.rows = [row({ matchScore: 93 }), row({ applicationId: 12, studentName: 'Zara Khan', matchScore: 41 }), row({ applicationId: 13, studentName: 'No Score', matchScore: null })]
      const user = userEvent.setup()
      renderPage()
      await screen.findByText('Asha Rao')
      expect(screen.queryByRole('columnheader', { name: 'Match' })).not.toBeInTheDocument()
      await waitFor(() => expect(screen.getByRole('option', { name: 'Backend Engineer' })).toBeInTheDocument())
      await user.selectOptions(screen.getByLabelText('Job'), '3')
      await user.selectOptions(screen.getByLabelText('Sort'), 'match')
      expect(await screen.findByRole('columnheader', { name: 'Match' })).toBeInTheDocument()
      expect(screen.getByRole('meter', { name: 'Asha Rao match score' })).toHaveAttribute('aria-valuenow', '93')
      expect(screen.getByRole('meter', { name: 'Zara Khan match score' })).toHaveAttribute('aria-valuenow', '41')
      expect(screen.getByRole('meter', { name: 'No Score match score' })).toHaveAttribute('aria-valuetext', 'Not scored')
    })

    it('forgets the match sort when the job is cleared', async () => {
      const user = userEvent.setup()
      renderPage()
      await screen.findByText('Asha Rao')
      await waitFor(() => expect(screen.getByRole('option', { name: 'Backend Engineer' })).toBeInTheDocument())
      await user.selectOptions(screen.getByLabelText('Job'), '3')
      await user.selectOptions(screen.getByLabelText('Sort'), 'match')
      await waitFor(() => expect(last().sort).toBe('match'))
      await user.selectOptions(screen.getByLabelText('Job'), '')
      await waitFor(() => expect(last().sort).toBeFalsy())
    })

    it('offers Scoring criteria only when one job is chosen, and opens that job\'s weights', async () => {
      const user = userEvent.setup()
      renderPage()
      await screen.findByText('Asha Rao')
      expect(screen.queryByRole('button', { name: 'Scoring criteria' })).not.toBeInTheDocument()
      await waitFor(() => expect(screen.getByRole('option', { name: 'Backend Engineer' })).toBeInTheDocument())
      await user.selectOptions(screen.getByLabelText('Job'), '3')
      await user.click(await screen.findByRole('button', { name: 'Scoring criteria' }))
      const dialog = await screen.findByRole('dialog', { name: 'Scoring criteria · Backend Engineer' })
      expect(await within(dialog).findByLabelText('Relevant skills')).toHaveValue(40)
    })
  })

  describe('summary cards', () => {
    const summary = () => screen.getByRole('region', { name: 'Application summary' })
    const stat = (name) => within(summary()).getByText(name).closest('.card')

    it('shows the recruiter numbers, with the shortlist rate as a hint', async () => {
      h.stats = { applications: 80, shortlisted: 20, interviewsUpcoming: 5, hires: 3, shortlistRate: 25 }
      renderPage()
      await screen.findByRole('region', { name: 'Application summary' })
      expect(within(stat('Applications')).getByText('80')).toBeInTheDocument()
      expect(within(stat('Shortlisted')).getByText('20')).toBeInTheDocument()
      expect(within(stat('Shortlisted')).getByText('25% of applicants')).toBeInTheDocument()
      expect(within(stat('Interviews coming up')).getByText('5')).toBeInTheDocument()
      expect(within(stat('Hires')).getByText('3')).toBeInTheDocument()
      expect(await screen.findByText('Asha Rao')).toBeInTheDocument()
    })

    it('shows zeros, not NaN, for a recruiter with no activity or a missing rate', async () => {
      h.stats = { applications: 0, shortlisted: null, shortlistRate: null }
      renderPage()
      await screen.findByRole('region', { name: 'Application summary' })
      for (const label of ['Applications', 'Shortlisted', 'Interviews coming up', 'Hires']) {
        expect(within(stat(label)).getByText('0')).toBeInTheDocument()
      }
      expect(summary().textContent).not.toMatch(/NaN|of applicants/)
    })

    it('shows no cards if the analytics fail, and the table and its actions still work', async () => {
      h.statsMode = 'fail'
      renderPage()
      const row = await screen.findByRole('row', { name: /Asha Rao/ })
      expect(within(row).getByText('Applied')).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Application summary' })).not.toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('shows no cards while the analytics are still loading, and the table still works', async () => {
      h.statsMode = 'pending'
      renderPage()
      expect(await screen.findByText('Asha Rao')).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Application summary' })).not.toBeInTheDocument()
    })
  })
})
