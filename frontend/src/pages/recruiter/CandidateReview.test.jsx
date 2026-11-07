import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CandidateReview from './CandidateReview'

const h = vi.hoisted(() => ({ review: null, notes: [], blobs: [], saved: [], fail: null, scoreCalls: [] }))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: () => {}, info: () => {} }) }))
vi.mock('../../services/interviewService', () => ({
  applicantService: { changeStatus: async () => ({}) },
  interviewService: { schedule: async () => ({}) },
}))
vi.mock('../../utils/files', async (orig) => ({ ...(await orig()), saveBlob: (blob, name) => { h.saved.push(name) } }))
vi.mock('../../services/reviewService', () => ({
  reviewService: {
    get: async () => { if (h.fail) throw h.fail; return JSON.parse(JSON.stringify(h.review)) },
    setNotes: async (id, notes) => { h.notes.push([id, notes]); return {} },
    resumeBlob: async (id, inline) => { h.blobs.push([id, inline]); return new Blob(['%PDF-1.4'], { type: 'application/pdf' }) },
    setScore: async (id, code, score, reason) => { h.scoreCalls.push([id, code, score, reason]); return { ...h.review.scorecard, overall: 77 } },
    clearScore: async () => h.review.scorecard,
  },
}))

const line = (code, label, weight, auto, reason) => ({ code, label, weight, autoScore: auto, autoReason: reason, manualScore: null, manualReason: null, effectiveScore: auto })
const base = () => ({
  applicationId: 11, jobId: 3, jobTitle: 'Backend Engineer', status: 'APPLIED', appliedAt: '2026-11-01T09:00:00Z',
  candidate: { name: 'Asha Rao', email: 'asha@college.edu', department: 'Information Technology', graduationYear: 2026, cgpa: 8.4, activeBacklogs: 0, backlogHistory: 1,
    collegeName: 'Test College', summary: 'Backend developer who ships.', githubUrl: 'https://github.com/asha', linkedinUrl: 'javascript:alert(1)', placementStatus: 'NOT_PLACED' },
  skills: [{ name: 'Java', proficiency: 'ADVANCED', match: 'REQUIRED' }, { name: 'Docker', proficiency: 'INTERMEDIATE', match: 'PREFERRED' }, { name: 'Chess', proficiency: 'BEGINNER', match: 'OTHER' }],
  missingRequired: [], missingPreferred: ['AWS'],
  projects: [{ title: 'Billing API', description: 'REST service.', techStack: 'Java, SQL', contribution: 'Wrote the schema', githubUrl: 'https://github.com/asha/billing', liveUrl: 'javascript:evil()', startDate: null, endDate: null }],
  internships: [{ companyName: 'Initech', roleTitle: 'Backend Intern', description: 'Built endpoints', startDate: '2025-01-01', endDate: '2025-06-30', workExperience: false }],
  certifications: [{ name: 'AWS Cloud Practitioner', issuer: 'Amazon', issueDate: '2025-08-01', credentialUrl: null }],
  resume: { versionNo: 2, filename: 'asha_cv.pdf', sizeBytes: 20480, uploadedAt: '2026-10-30T10:00:00Z' },
  scorecard: { overall: 66, coveragePercent: 100, lines: [line('RELEVANT_SKILLS', 'Relevant skills', 40, 100, 'Has 2 of 2 required skills'), line('PROJECT_RELEVANCE', 'Project relevance', 25, 40, '1 project')] },
  internalNotes: 'Call Monday', recruiterFeedback: null,
  history: [{ fromStatus: null, toStatus: 'APPLIED', remarks: null, changedByRole: 'STUDENT', changedAt: '2026-11-01T09:00:00Z' }],
  allowedActions: ['REJECTED', 'SHORTLISTED', 'UNDER_REVIEW'],
})

URL.createObjectURL = () => 'blob:resume'
URL.revokeObjectURL = () => {}
const renderPage = () => render(
  <MemoryRouter initialEntries={['/recruiter/applications/11']}>
    <Routes><Route path="/recruiter/applications/:id" element={<CandidateReview />} /></Routes>
  </MemoryRouter>,
)

describe('CandidateReview', () => {
  beforeEach(() => { h.review = base(); h.notes.length = 0; h.blobs.length = 0; h.saved.length = 0; h.fail = null; h.scoreCalls.length = 0 })

  it('shows who applied, for what, and where they stand', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Asha Rao' })).toBeInTheDocument()
    expect(screen.getByText(/Applied for Backend Engineer/)).toBeInTheDocument()
    expect(screen.getByText('Applied', { selector: 'span' })).toBeInTheDocument()
    expect(screen.getByText('Information Technology')).toBeInTheDocument()
    expect(screen.getByText('8.4')).toBeInTheDocument()
    expect(screen.getByText('0 active · 1 past')).toBeInTheDocument()
  })

  it('shows the scorecard with its reasons', async () => {
    renderPage()
    expect(await screen.findByText('Has 2 of 2 required skills')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Match' })).toHaveAttribute('aria-valuenow', '66')
  })

  it('labels skills as required or preferred and lists what is not listed', async () => {
    renderPage()
    expect(await screen.findByText(/Java/, { selector: 'li' })).toHaveTextContent('required')
    expect(screen.getByText(/Docker/, { selector: 'li' })).toHaveTextContent('preferred')
    expect(screen.getByText('Chess')).not.toHaveTextContent('required')
    expect(screen.getByText(/Preferred but not listed: AWS/)).toBeInTheDocument()
  })

  it('warns when a required skill has been removed since applying', async () => {
    h.review.missingRequired = ['SQL']
    renderPage()
    const alert = await screen.findByText(/Missing required skill/)
    expect(alert).toHaveTextContent('SQL')
    expect(alert).toHaveTextContent('profile has changed')
  })

  it('shows projects, experience and certifications', async () => {
    renderPage()
    expect(await screen.findByText('Billing API')).toBeInTheDocument()
    expect(screen.getByText(/Wrote the schema/)).toBeInTheDocument()
    expect(screen.getByText('Backend Intern')).toBeInTheDocument()
    expect(screen.getByText('AWS Cloud Practitioner')).toBeInTheDocument()
  })

  it('only turns http(s) links into links; javascript: links are never rendered', async () => {
    renderPage()
    await screen.findByText('Billing API')
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'))
    expect(hrefs).toContain('https://github.com/asha')
    expect(hrefs).toContain('https://github.com/asha/billing')
    expect(hrefs.some((x) => /javascript:/i.test(x || ''))).toBe(false)
    const external = screen.getAllByRole('link').filter((a) => a.getAttribute('target') === '_blank')
    expect(external.length).toBeGreaterThan(0)
    external.forEach((a) => expect(a.getAttribute('rel')).toContain('noopener'))
  })

  it('opens the exact resume inline, and says that doing so is logged', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText(/Opening it is logged/)
    await user.click(screen.getByRole('button', { name: 'Preview' }))
    expect(await screen.findByTitle('Resume preview')).toHaveAttribute('src', 'blob:resume')
    expect(h.blobs).toEqual([['11', true]])
  })

  it('downloads the resume under its own file name', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Download' }))
    await waitFor(() => expect(h.saved).toEqual(['asha_cv.pdf']))
    expect(h.blobs).toEqual([['11', false]])
  })

  it('saves internal notes only when they changed', async () => {
    const user = userEvent.setup()
    renderPage()
    const box = await screen.findByRole('textbox', { name: 'Internal notes' })
    expect(box).toHaveValue('Call Monday')
    expect(screen.getByRole('button', { name: 'Save notes' })).toBeDisabled()
    await user.type(box, ' at 10')
    expect(screen.getByText('17/2000')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save notes' }))
    await waitFor(() => expect(h.notes).toEqual([['11', 'Call Monday at 10']]))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save notes' })).toBeDisabled())
  })

  it('tells the recruiter the notes are private', async () => {
    renderPage()
    expect(await screen.findByText(/The student never does/)).toBeInTheDocument()
  })

  it('lets the recruiter set their own score and updates the match', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Set your own score for Project relevance' }))
    const dialog = await screen.findByRole('dialog')
    await user.clear(within(dialog).getByLabelText('Score (0 to 100)'))
    await user.type(within(dialog).getByLabelText('Score (0 to 100)'), '80')
    await user.type(within(dialog).getByLabelText('Why this score?'), 'Great design sense')
    await user.click(within(dialog).getByRole('button', { name: 'Save score' }))
    await waitFor(() => expect(h.scoreCalls).toEqual([['11', 'PROJECT_RELEVANCE', 80, 'Great design sense']]))
    await waitFor(() => expect(screen.getByRole('progressbar', { name: 'Match' })).toHaveAttribute('aria-valuenow', '77'))
  })

  it('offers Update status only while moves are possible, and Schedule only from shortlisted on', async () => {
    const first = renderPage()
    expect(await screen.findByRole('button', { name: 'Update status' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Schedule interview' })).not.toBeInTheDocument()
    first.unmount()

    h.review = { ...base(), status: 'SHORTLISTED', allowedActions: ['ASSESSMENT'] }
    renderPage()
    expect(await screen.findByRole('button', { name: 'Schedule interview' })).toBeInTheDocument()
  })

  it('has no actions for a finished application', async () => {
    h.review = { ...base(), status: 'REJECTED', allowedActions: [] }
    renderPage()
    await screen.findByRole('heading', { name: 'Asha Rao' })
    expect(screen.queryByRole('button', { name: 'Update status' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Schedule interview' })).not.toBeInTheDocument()
  })

  it('shows the history newest first', async () => {
    h.review.history = [
      { fromStatus: null, toStatus: 'APPLIED', remarks: null, changedByRole: 'STUDENT', changedAt: '2026-11-01T09:00:00Z' },
      { fromStatus: 'APPLIED', toStatus: 'SHORTLISTED', remarks: 'Strong profile', changedByRole: 'RECRUITER', changedAt: '2026-11-02T09:00:00Z' },
    ]
    renderPage()
    const items = await screen.findAllByRole('listitem')
    const text = items.map((i) => i.textContent).filter((t) => /→|Applied/.test(t))
    expect(text[0]).toContain('Applied → Shortlisted')
    expect(screen.getByText('Strong profile')).toBeInTheDocument()
  })

  it('shows a clear error with a retry when the candidate is not found', async () => {
    h.fail = Object.assign(new Error('x'), { response: { status: 404, data: { message: 'Application not found.' } } })
    renderPage()
    expect(await screen.findByText('Application not found.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})
