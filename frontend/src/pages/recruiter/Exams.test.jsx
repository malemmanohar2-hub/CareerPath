import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RecruiterExams from './Exams'

const h = vi.hoisted(() => ({ exams: [], jobs: [], jobsFail: false, listFail: null, published: [], closed: [], removed: [], actionFail: null, publishResult: null }))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: () => {}, info: () => {} }) }))
vi.mock('../../services/examService', () => ({
  recruiterExamService: {
    list: async () => { if (h.listFail) throw h.listFail; return JSON.parse(JSON.stringify(h.exams)) },
    publish: async (id) => { if (h.actionFail) throw h.actionFail; h.published.push(id); return h.publishResult || { id, stats: { assigned: 2 } } },
    close: async (id) => { if (h.actionFail) throw h.actionFail; h.closed.push(id); return {} },
    remove: async (id) => { if (h.actionFail) throw h.actionFail; h.removed.push(id) },
  },
}))
vi.mock('../../services/jobService', () => ({
  jobService: { list: async () => { if (h.jobsFail) throw new Error('nope'); return { items: h.jobs, page: 0, totalPages: 1 } } },
}))

const stats = (over = {}) => ({ eligible: 0, assigned: 0, notStarted: 0, inProgress: 0, submitted: 0, absent: 0, passed: 0, failed: 0, ...over })
const exam = (id, status, over = {}) => ({
  id, jobId: id * 10, jobTitle: `Job ${id}`, companyName: 'Nimbus', title: `Exam ${id}`, status, durationMinutes: 60, passPercent: 50, negativeMarking: 0,
  opensAt: '2026-12-01T04:30:00Z', closesAt: '2026-12-03T04:30:00Z', publishedAt: null, questionCount: 10, totalMarks: 20, stats: stats(), ...over,
})

function Where() { const l = useLocation(); return <p data-testid="where">{l.pathname + l.search}</p> }
const renderPage = () => render(
  <MemoryRouter initialEntries={['/recruiter/exams']}>
    <Routes>
      <Route path="/recruiter/exams" element={<RecruiterExams />} />
      <Route path="*" element={<Where />} />
    </Routes>
  </MemoryRouter>,
)
const card = (name) => within(screen.getByRole('article', { name }))

describe('Recruiter exams list', () => {
  beforeEach(() => {
    h.published.length = 0; h.closed.length = 0; h.removed.length = 0; h.actionFail = null; h.listFail = null; h.jobsFail = false; h.publishResult = null
    h.exams = [
      exam(1, 'DRAFT', { stats: stats({ eligible: 3 }) }),
      exam(2, 'PUBLISHED', { stats: stats({ assigned: 4, notStarted: 2, submitted: 2, passed: 1, failed: 1 }) }),
      exam(3, 'CLOSED', { stats: stats({ assigned: 5, submitted: 4, absent: 1, passed: 3, failed: 1 }) }),
    ]
    h.jobs = [{ id: 10, title: 'Has an exam', status: 'PUBLISHED' }, { id: 77, title: 'Fresh Job', status: 'PUBLISHED' }, { id: 78, title: 'Old Archived Job', status: 'ARCHIVED' }, { id: 79, title: 'Draft Job', status: 'DRAFT' }]
  })

  it('shows every exam with its status and numbers', async () => {
    renderPage()
    expect(await screen.findByRole('article', { name: 'Exam 1' })).toBeInTheDocument()
    expect(card('Exam 1').getByText('Draft')).toBeInTheDocument()
    expect(card('Exam 1').getByText('3 shortlisted candidates will get this exam when you publish.')).toBeInTheDocument()
    expect(card('Exam 2').getByText('Live')).toBeInTheDocument()
    expect(card('Exam 2').getByText('2 of 4')).toBeInTheDocument()
    expect(card('Exam 2').getByText(/2 yet to start · 1 passed · 1 failed/)).toBeInTheDocument()
    expect(card('Exam 3').getByText('Closed')).toBeInTheDocument()
    expect(card('Exam 3').getByText(/1 absent/)).toBeInTheDocument()
    expect(card('Exam 1').getByText('10 questions · 20 marks')).toBeInTheDocument()
  })

  it('offers the right actions for each status', async () => {
    renderPage()
    await screen.findByRole('article', { name: 'Exam 1' })
    expect(screen.getByRole('link', { name: 'Edit Exam 1' })).toHaveAttribute('href', '/recruiter/exams/1/edit')
    expect(screen.getByRole('button', { name: 'Publish Exam 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete Exam 1' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Results of Exam 1' })).not.toBeInTheDocument()

    expect(screen.getByRole('link', { name: 'Results of Exam 2' })).toHaveAttribute('href', '/recruiter/exams/2')
    expect(screen.getByRole('button', { name: 'Close Exam 2' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete Exam 2' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Edit Exam 2' })).not.toBeInTheDocument()

    expect(screen.getByRole('link', { name: 'Results of Exam 3' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Close Exam 3|Publish Exam 3|Delete Exam 3/ })).not.toBeInTheDocument()
  })

  it('counts exams on the cards and narrows the list when one is clicked', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('article', { name: 'Exam 1' })
    expect(screen.getByRole('button', { name: /^Drafts 1/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Live 1/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Closed 1/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Yet to appear 2/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Live/ }))
    expect(screen.getByRole('button', { name: /^Live/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('article', { name: 'Exam 1' })).not.toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Exam 2' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Live/ })) // clicking it again shows everything
    expect(screen.getByRole('article', { name: 'Exam 1' })).toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Exam 3' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Yet to appear/ }))
    expect(screen.getAllByRole('article')).toHaveLength(1)
    expect(screen.getByRole('article', { name: 'Exam 2' })).toBeInTheDocument()
  })

  it('explains who will be emailed before publishing, then publishes', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Publish Exam 1' }))
    const dialog = screen.getByRole('dialog', { name: 'Publish this exam?' })
    expect(within(dialog).getByText(/sent to 3 shortlisted candidates\. They get an email/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }))
    await waitFor(() => expect(h.published).toEqual([1]))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('says so when nobody is shortlisted yet', async () => {
    h.exams = [exam(1, 'DRAFT')]
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByText('No one is shortlisted yet. Anyone you shortlist later gets the exam automatically.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Publish Exam 1' }))
    expect(within(screen.getByRole('dialog')).getByText(/No one is shortlisted yet; anyone you shortlist later gets it automatically/)).toBeInTheDocument()
  })

  it('closes a live exam only after confirming', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Close Exam 2' }))
    expect(h.closed).toEqual([])
    const dialog = screen.getByRole('dialog', { name: 'Close this exam now?' })
    expect(within(dialog).getByText(/marked absent/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Close exam' }))
    await waitFor(() => expect(h.closed).toEqual([2]))
  })

  it('deletes a draft after confirming and keeps the page working when that fails', async () => {
    const user = userEvent.setup()
    h.actionFail = Object.assign(new Error('x'), { response: { status: 409, data: { message: 'Only a draft can be deleted.' } } })
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Delete Exam 1' }))
    await user.click(within(screen.getByRole('dialog', { name: 'Delete this draft?' })).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(h.removed).toEqual([])
    expect(screen.getByRole('article', { name: 'Exam 1' })).toBeInTheDocument()

    h.actionFail = null
    await user.click(screen.getByRole('button', { name: 'Delete Exam 1' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(h.removed).toEqual([1]))
  })

  it('creates an exam for a job that has none, skipping jobs with an exam and archived jobs', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('article', { name: 'Exam 1' })
    await user.click(screen.getByRole('button', { name: /Create exam/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Create an online exam' })
    const select = await within(dialog).findByRole('combobox', { name: 'Job' })
    const options = within(select).getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(['Choose a job', 'Fresh Job', 'Draft Job'])
    expect(within(dialog).getByRole('button', { name: 'Continue' })).toBeDisabled()
    await user.selectOptions(select, 'Fresh Job')
    await user.click(within(dialog).getByRole('button', { name: 'Continue' }))
    expect(await screen.findByTestId('where')).toHaveTextContent('/recruiter/exams/new?jobId=77')
  })

  it('tells you when every job already has an exam', async () => {
    h.jobs = [{ id: 10, title: 'Has an exam', status: 'PUBLISHED' }]
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('article', { name: 'Exam 1' })
    await user.click(screen.getByRole('button', { name: /Create exam/ }))
    expect(await screen.findByText(/already has an exam, or you have no active jobs/)).toBeInTheDocument()
  })

  it('shows a friendly empty state with a way to start', async () => {
    h.exams = []
    renderPage()
    expect(await screen.findByText('No online exams yet')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Exam summary' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Create exam/ }).length).toBeGreaterThan(0)
  })

  it('shows the server message when the list cannot be loaded', async () => {
    h.listFail = Object.assign(new Error('x'), { response: { status: 500, data: { message: 'Exams are unavailable.' } } })
    renderPage()
    expect(await screen.findByText('Exams are unavailable.')).toBeInTheDocument()
  })
})
