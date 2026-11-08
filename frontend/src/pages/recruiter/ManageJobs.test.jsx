import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ManageJobs from './ManageJobs'

const h = vi.hoisted(() => ({ duplicated: [], dupFail: null, calls: [], jobs: [], canPost: true, statusChanges: [], removed: [], summary: null, summaryMode: 'ok', exams: [], examsFail: false }))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: () => {}, info: () => {} }) }))
vi.mock('../../services/examService', () => ({
  recruiterExamService: { list: async () => { if (h.examsFail) throw new Error('exams unavailable'); return h.exams } },
}))
vi.mock('../../services/recruiterService', () => ({ recruiterService: { me: async () => ({ canPostJobs: h.canPost, company: { status: h.canPost ? 'APPROVED' : 'PENDING' } }) } }))
vi.mock('../../services/jobService', () => ({
  jobService: {
    summary: async () => {
      if (h.summaryMode === 'fail') throw new Error('summary unavailable')
      if (h.summaryMode === 'pending') return new Promise(() => {})
      return h.summary
    },
    list: async (p) => { h.calls.push(p); return { items: h.jobs, page: 0, size: 20, totalElements: h.jobs.length, totalPages: 1 } },
    setStatus: async (id, status) => { h.statusChanges.push([id, status]); return {} },
    remove: async (id) => { h.removed.push(id) },
    duplicate: async (id) => { if (h.dupFail) throw h.dupFail; h.duplicated.push(id); return { id: 900 + id } },
  },
}))

const job = (id, title, status, over = {}) => ({
  id, title, jobType: 'FULL_TIME', location: 'Hyderabad', status, applicationDeadline: new Date(Date.now() + 5 * 86400000).toISOString(),
  openings: 3, applicationCount: 0, publishedAt: null, createdAt: '2026-11-01T09:00:00Z', ...over,
})

const renderPage = () => render(<MemoryRouter><ManageJobs /></MemoryRouter>)

describe('ManageJobs page', () => {
  beforeEach(() => {
    h.calls.length = 0; h.statusChanges.length = 0; h.removed.length = 0; h.canPost = true; h.exams = []; h.examsFail = false
    h.summary = { jobsByStatus: { PUBLISHED: 3, DRAFT: 1, CLOSED: 2, ARCHIVED: 1 }, applicationsByStatus: { APPLIED: 9 }, totalJobs: 7, totalApplications: 42 }; h.summaryMode = 'ok'
    h.jobs = [job(1, 'Draft Role', 'DRAFT'), job(2, 'Live Role', 'PUBLISHED', { applicationCount: 4 }), job(3, 'Old Role', 'CLOSED'), job(4, 'Gone Role', 'ARCHIVED')]
  })

  it('lists jobs with status and application counts', async () => {
    renderPage()
    expect(await screen.findByText('Live Role')).toBeInTheDocument()
    const table = within(screen.getByRole('table'))
    expect(table.getByText('Published')).toBeInTheDocument() // the status badge (the tab bar has a "Published" label too)
    expect(table.getByText('4')).toBeInTheDocument()
  })

  it('offers only the sensible actions for each status', async () => {
    renderPage()
    await screen.findByText('Live Role')
    expect(screen.getByRole('button', { name: 'Publish Draft Role' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete Draft Role' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Close Live Role' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete Live Role' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reopen Old Role' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Archive Old Role' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^(Publish|Close|Reopen|Archive|Delete) Gone Role/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Duplicate Gone Role' })).toBeInTheDocument() // an old role can be posted again
    expect(screen.queryByRole('link', { name: 'Edit Gone Role' })).not.toBeInTheDocument()
  })

  it('links published jobs (only) to their best-fit candidates', async () => {
    renderPage()
    await screen.findByText('Live Role')
    expect(screen.getByRole('link', { name: 'Best-fit candidates for Live Role' })).toHaveAttribute('href', '/recruiter/jobs/2/best-fit')
    for (const t of ['Draft Role', 'Old Role', 'Gone Role']) expect(screen.queryByRole('link', { name: `Best-fit candidates for ${t}` })).not.toBeInTheDocument()
  })

  it('does not offer best-fit for a published job whose deadline has passed (the server refuses it)', async () => {
    h.jobs = [job(5, 'Late Role', 'PUBLISHED', { applicationDeadline: '2020-01-01T00:00:00Z' })]
    renderPage()
    await screen.findByText('Late Role')
    expect(screen.queryByRole('link', { name: 'Best-fit candidates for Late Role' })).not.toBeInTheDocument()
  })

  it('never offers delete for a draft that already has applications', async () => {
    h.jobs = [job(1, 'Odd Draft', 'DRAFT', { applicationCount: 2 })]
    renderPage()
    await screen.findByText('Odd Draft')
    expect(screen.queryByRole('button', { name: 'Delete Odd Draft' })).not.toBeInTheDocument()
  })

  it('confirms before publishing and then calls the API', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Publish Draft Role' }))
    const dialog = await screen.findByRole('dialog')
    expect(h.statusChanges).toHaveLength(0)
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }))
    await waitFor(() => expect(h.statusChanges).toEqual([[1, 'PUBLISHED']]))
  })

  it('confirms before deleting a draft', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Delete Draft Role' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(h.removed).toEqual([1]))
  })

  it('filters by status tab', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Live Role')
    await user.click(screen.getByRole('tab', { name: 'Drafts' }))
    await waitFor(() => expect(h.calls.at(-1)).toMatchObject({ status: 'DRAFT', page: 0 }))
  })

  it('hides every management action and explains why while the company is not approved', async () => {
    h.canPost = false
    renderPage()
    expect(await screen.findByText('Company not approved yet')).toBeInTheDocument()
    await screen.findByText('Live Role')
    expect(screen.queryByRole('link', { name: 'Post a job' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^(Publish|Close|Archive|Delete|Reopen|Duplicate) / })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /^Best-fit candidates/ })).not.toBeInTheDocument()
  })

  describe('online exam links', () => {
    it('offers to add an exam to a job that has none', async () => {
      renderPage()
      await screen.findByText('Live Role')
      expect(screen.getByRole('link', { name: 'Add an online exam for Live Role' })).toHaveAttribute('href', '/recruiter/exams/new?jobId=2')
      expect(screen.queryByRole('link', { name: /Add an online exam for Gone Role/ })).not.toBeInTheDocument() // archived jobs get none
    })

    it('opens the existing exam: the editor while a draft, the results once published', async () => {
      h.exams = [{ id: 31, jobId: 1, status: 'DRAFT' }, { id: 32, jobId: 2, status: 'PUBLISHED' }]
      renderPage()
      await screen.findByText('Live Role')
      expect(await screen.findByRole('link', { name: 'Online exam for Draft Role' })).toHaveAttribute('href', '/recruiter/exams/31/edit')
      expect(screen.getByRole('link', { name: 'Online exam for Live Role' })).toHaveAttribute('href', '/recruiter/exams/32')
    })

    it('still lists the jobs when the exams cannot be loaded', async () => {
      h.examsFail = true
      renderPage()
      expect(await screen.findByText('Live Role')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Add an online exam for Live Role' })).toBeInTheDocument()
    })
  })

  describe('duplicating a job', () => {
    it('copies the job and opens the new draft for editing', async () => {
      h.duplicated.length = 0; h.dupFail = null
      const user = userEvent.setup()
      render(
        <MemoryRouter initialEntries={['/recruiter/jobs']}>
          <Routes>
            <Route path="/recruiter/jobs" element={<ManageJobs />} />
            <Route path="/recruiter/jobs/:id/edit" element={<div>editing the copy</div>} />
          </Routes>
        </MemoryRouter>,
      )
      await user.click(await screen.findByRole('button', { name: 'Duplicate Live Role' }))
      await waitFor(() => expect(h.duplicated).toEqual([2]))
      expect(await screen.findByText('editing the copy')).toBeInTheDocument()
    })

    it('stays on the list when the copy fails', async () => {
      h.duplicated.length = 0
      h.dupFail = Object.assign(new Error('nope'), { response: { status: 403, data: { message: 'Your company is not approved.' } } })
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('button', { name: 'Duplicate Live Role' }))
      await waitFor(() => expect(screen.getByRole('button', { name: 'Duplicate Live Role' })).toBeEnabled())
      expect(h.duplicated).toEqual([])
      expect(screen.getByText('Live Role')).toBeInTheDocument()
      h.dupFail = null
    })

    it('is not offered while the company is not approved', async () => {
      h.canPost = false
      renderPage()
      await screen.findByText('Live Role')
      expect(screen.queryByRole('button', { name: /^Duplicate/ })).not.toBeInTheDocument()
    })
  })

  describe('summary cards', () => {
    const summary = () => screen.getByRole('region', { name: 'Job summary' })
    const stat = (name) => within(summary()).getByText(name).closest('.card')

    it('shows the job and application totals', async () => {
      renderPage()
      await screen.findByRole('region', { name: 'Job summary' })
      expect(within(stat('Total jobs')).getByText('7')).toBeInTheDocument()
      expect(within(stat('Published')).getByText('3')).toBeInTheDocument()
      expect(within(stat('Drafts')).getByText('1')).toBeInTheDocument()
      expect(within(stat('Closed')).getByText('2')).toBeInTheDocument()
      expect(within(stat('Applications received')).getByText('42')).toBeInTheDocument()
      expect(await screen.findByText('Live Role')).toBeInTheDocument()
    })

    it('shows zeros, not NaN, for a recruiter with no jobs', async () => {
      h.summary = { jobsByStatus: {}, applicationsByStatus: {}, totalJobs: 0, totalApplications: 0 }
      renderPage()
      await screen.findByRole('region', { name: 'Job summary' })
      for (const label of ['Total jobs', 'Published', 'Drafts', 'Closed', 'Applications received']) {
        expect(within(stat(label)).getByText('0')).toBeInTheDocument()
      }
      expect(summary().textContent).not.toMatch(/NaN/)
    })

    it('shows no cards if the summary fails, and the table still works', async () => {
      h.summaryMode = 'fail'
      renderPage()
      expect(await screen.findByText('Live Role')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Close Live Role' })).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Job summary' })).not.toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('shows no cards while the summary is still loading, and the table still works', async () => {
      h.summaryMode = 'pending'
      renderPage()
      expect(await screen.findByText('Live Role')).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Job summary' })).not.toBeInTheDocument()
    })
  })
})
