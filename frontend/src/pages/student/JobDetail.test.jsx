import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import JobDetail from './JobDetail'

const h = vi.hoisted(() => ({ view: null, applied: [], failApply: null, similar: [], saves: [], failSave: null, toasts: [], match: null, matchFail: false, matchPending: false }))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: (m) => h.toasts.push(['ok', m]), error: (m) => h.toasts.push(['err', m]), info: () => {} }) }))
vi.mock('../../services/jobService', () => ({
  studentJobService: {
    detail: async () => h.view,
    apply: async (id) => { if (h.failApply) throw h.failApply; h.applied.push(id); return {} },
    similar: async () => h.similar,
    jobMatch: async () => { if (h.matchPending) return new Promise(() => {}); if (h.matchFail) throw new Error('match unavailable'); return h.match },
    save: async (id) => { if (h.failSave) throw h.failSave; h.saves.push(['save', id]) },
    unsave: async (id) => { h.saves.push(['unsave', id]) },
  },
}))

const job = {
  id: 5, companyName: 'Acme Corp', title: 'Backend Engineer', description: 'Build services.', jobType: 'FULL_TIME', location: 'Hyderabad', workMode: 'HYBRID',
  salaryMinLpa: 6, salaryMaxLpa: 12, minCgpa: 7.5, maxActiveBacklogs: 0, graduationYear: 2026, allowedDepartments: ['Information Technology'],
  openings: 3, applicationDeadline: new Date(Date.now() + 5 * 86400000).toISOString(), requiredSkills: ['Java'], preferredSkills: ['Docker'], rounds: [{ roundNo: 1, roundType: 'TECHNICAL', description: null }],
}
const eligibility = (status, checks = []) => ({ status, checks, skillMatchPercent: 50, missingRequiredSkills: [], missingPreferredSkills: [] })

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/student/jobs/5']}>
      <Routes>
        <Route path="/student/jobs/:id" element={<JobDetail />} />
        <Route path="/student/applications" element={<div>my applications page</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('JobDetail page', () => {
  beforeEach(() => { h.applied.length = 0; h.failApply = null; h.similar = []; h.saves.length = 0; h.failSave = null; h.toasts.length = 0; h.match = null; h.matchFail = false; h.matchPending = false })

  it('shows the posting and the server-computed eligibility', async () => {
    h.view = { job, eligibility: eligibility('ELIGIBLE', [{ code: 'CGPA', label: 'Minimum CGPA', state: 'PASS', detail: 'Meets the minimum' }]), applicationId: null, applicationStatus: null }
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Backend Engineer' })).toBeInTheDocument()
    expect(screen.getByText('Meets the minimum')).toBeInTheDocument()
    expect(screen.getByText('6 - 12 LPA')).toBeInTheDocument()
    expect(screen.getByText('Information Technology', { exact: false })).toBeInTheDocument()
  })

  it('disables Apply and explains why when the student is not eligible', async () => {
    h.view = { job, eligibility: eligibility('NOT_ELIGIBLE', [{ code: 'CGPA', label: 'Minimum CGPA', state: 'FAIL', detail: 'Below the minimum' }]), applicationId: null, applicationStatus: null }
    renderPage()
    const apply = await screen.findByRole('button', { name: 'Apply now' })
    expect(apply).toBeDisabled()
    expect(screen.getByText(/do not meet every requirement/)).toBeInTheDocument()
  })

  it('disables Apply with a different message while verification is pending', async () => {
    h.view = { job, eligibility: eligibility('NOT_VERIFIED'), applicationId: null, applicationStatus: null }
    renderPage()
    expect(await screen.findByRole('button', { name: 'Apply now' })).toBeDisabled()
    expect(screen.getByText(/not verified/i, { selector: 'div,p' })).toBeInTheDocument()
  })

  it('applies when eligible and goes to my applications', async () => {
    h.view = { job, eligibility: eligibility('ELIGIBLE'), applicationId: null, applicationStatus: null }
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Apply now' }))
    await waitFor(() => expect(h.applied).toEqual([5]))
    expect(await screen.findByText('my applications page')).toBeInTheDocument()
  })

  it('shows the application state instead of an Apply button once applied', async () => {
    h.view = { job, eligibility: eligibility('ELIGIBLE'), applicationId: 77, applicationStatus: 'SHORTLISTED' }
    renderPage()
    expect(await screen.findByRole('link', { name: 'View my application' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Apply now' })).not.toBeInTheDocument()
    expect(screen.getAllByText('Shortlisted').length).toBeGreaterThan(0)
  })

  it('stays on the page and refreshes when the server refuses the application', async () => {
    h.view = { job, eligibility: eligibility('ELIGIBLE'), applicationId: null, applicationStatus: null }
    h.failApply = Object.assign(new Error('x'), { response: { status: 422, data: { message: 'You are not eligible to apply.' } } })
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Apply now' }))
    await waitFor(() => expect(screen.queryByText('my applications page')).not.toBeInTheDocument())
    expect(screen.getByRole('heading', { name: 'Backend Engineer' })).toBeInTheDocument()
  })

  describe('save, share and similar jobs', () => {
    const similarView = (id, title) => ({
      job: { ...job, id, title, companyId: 9, status: 'PUBLISHED' },
      eligibility: eligibility('ELIGIBLE'), applicationId: null, applicationStatus: null, saved: false,
    })

    it('saves the job and shows it as saved', async () => {
      h.view = { job, eligibility: eligibility('ELIGIBLE'), applicationId: null, applicationStatus: null, saved: false }
      const user = userEvent.setup()
      renderPage()
      const save = await screen.findByRole('button', { name: 'Save job' })
      expect(save).toHaveAttribute('aria-pressed', 'false')
      await user.click(save)
      await waitFor(() => expect(h.saves).toEqual([['save', 5]]))
      expect(await screen.findByRole('button', { name: 'Saved' })).toHaveAttribute('aria-pressed', 'true')
    })

    it('opens already saved and can be unsaved', async () => {
      h.view = { job, eligibility: eligibility('ELIGIBLE'), applicationId: null, applicationStatus: null, saved: true }
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('button', { name: 'Saved' }))
      await waitFor(() => expect(h.saves).toEqual([['unsave', 5]]))
      expect(await screen.findByRole('button', { name: 'Save job' })).toBeInTheDocument()
    })

    it('goes back to unsaved and says why when the server refuses', async () => {
      h.view = { job, eligibility: eligibility('ELIGIBLE'), applicationId: null, applicationStatus: null, saved: false }
      h.failSave = Object.assign(new Error('Job not found.'), { response: { status: 404, data: { message: 'Job not found.' } } })
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('button', { name: 'Save job' }))
      await waitFor(() => expect(h.toasts).toContainEqual(['err', 'Job not found.']))
      expect(screen.getByRole('button', { name: 'Save job' })).toHaveAttribute('aria-pressed', 'false')
    })

    it('copies the link to the page', async () => {
      h.view = { job, eligibility: eligibility('ELIGIBLE'), applicationId: null, applicationStatus: null, saved: false }
      const user = userEvent.setup()
      const writeText = vi.spyOn(navigator.clipboard, 'writeText')
      renderPage()
      await user.click(await screen.findByRole('button', { name: /Copy link/ }))
      await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/student/jobs/5`))
      expect(h.toasts).toContainEqual(['ok', 'Link copied.'])
    })

    it('lists similar jobs that link to their own detail pages', async () => {
      h.view = { job, eligibility: eligibility('ELIGIBLE'), applicationId: null, applicationStatus: null, saved: false }
      h.similar = [similarView(7, 'Platform Engineer'), similarView(8, 'API Developer')]
      renderPage()
      const heading = await screen.findByRole('heading', { name: 'Similar jobs' })
      expect(heading).toBeInTheDocument()
      expect(await screen.findByRole('link', { name: 'Platform Engineer' })).toHaveAttribute('href', '/student/jobs/7')
      expect(screen.getByRole('link', { name: 'API Developer' })).toHaveAttribute('href', '/student/jobs/8')
    })

    it('shows no similar-jobs section when there are none', async () => {
      h.view = { job, eligibility: eligibility('ELIGIBLE'), applicationId: null, applicationStatus: null, saved: false }
      renderPage()
      await screen.findByRole('heading', { name: 'Backend Engineer' })
      expect(screen.queryByRole('heading', { name: 'Similar jobs' })).not.toBeInTheDocument()
    })

    it('hides the save button for a closed job the student never saved', async () => {
      h.view = { job: { ...job, status: 'CLOSED' }, eligibility: eligibility('ELIGIBLE'), applicationId: 3, applicationStatus: 'APPLIED', saved: false }
      renderPage()
      await screen.findByRole('heading', { name: 'Backend Engineer' })
      expect(screen.queryByRole('button', { name: 'Save job' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Copy link/ })).toBeInTheDocument()
    })
  })
})

describe('JobDetail page: Your match', () => {
  beforeEach(() => { h.match = null; h.matchFail = false; h.matchPending = false; h.similar = []; h.toasts.length = 0 })
  const view = () => ({ job, eligibility: eligibility('ELIGIBLE'), applicationId: null, applicationStatus: null })
  const match = () => ({
    jobId: 5, score: 72, verdict: 'GOOD', matched: [{ name: 'Java', required: true }], missing: [{ name: 'Spring Boot', required: true }], bonus: [{ name: 'Docker', required: false }],
    eligibility: 'ELIGIBLE', headline: 'You match 1 of 2 required skills.', tips: ['Add Spring Boot once you have used it.'], practiceTopics: ['Coding & Technical'],
  })

  it('shows the match card with the score, verdict, skills, tips and the practice link for this job', async () => {
    h.view = view(); h.match = match()
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Your match' })).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Match score' })).toHaveAttribute('aria-valuenow', '72')
    expect(screen.getByText('Good match')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add Spring Boot to your skills' })).toHaveAttribute('href', '/student/skills')
    expect(screen.getByRole('link', { name: /Practice for this job/ })).toHaveAttribute('href', '/student/practice?topics=Coding%20%26%20Technical')
    expect(screen.getByText('Add Spring Boot once you have used it.')).toBeInTheDocument()
  })

  it('shows a skeleton while the match loads, and the rest of the page is already usable', async () => {
    h.view = view(); h.matchPending = true
    renderPage()
    expect(await screen.findByRole('button', { name: 'Apply now' })).toBeEnabled()
    expect(screen.getByRole('status', { name: 'Checking your match' })).toBeInTheDocument()
  })

  it('shows nothing noisy when the match cannot be loaded', async () => {
    h.view = view(); h.matchFail = true
    renderPage()
    expect(await screen.findByRole('button', { name: 'Apply now' })).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Checking your match' })).not.toBeInTheDocument())
    expect(screen.queryByText('Your match')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

