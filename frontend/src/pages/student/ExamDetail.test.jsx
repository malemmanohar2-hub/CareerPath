import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import StudentExamDetail from './ExamDetail'

const h = vi.hoisted(() => ({ data: null, fail: null, asked: [] }))

vi.mock('../../services/examService', () => ({
  studentExamService: { get: async (id) => { h.asked.push(id); if (h.fail) throw h.fail; return JSON.parse(JSON.stringify(h.data)) } },
}))

const HOUR = 3600000
const iso = (ms) => new Date(Date.now() + ms).toISOString()
const detail = (over = {}) => ({
  examId: 7, attemptId: 70, jobId: 5, jobTitle: 'Backend Engineer', companyName: 'Acme Corp', title: 'Backend screening test',
  durationMinutes: 90, questionCount: 25, totalMarks: 50, passPercent: 60, negativeMarking: 0.25, opensAt: iso(-HOUR), closesAt: iso(24 * HOUR),
  state: 'OPEN', startedAt: null, deadlineAt: null, submittedAt: null, score: null, maxScore: null, percent: null, passed: null,
  instructions: 'Bring a pen and paper.\nNo calculators.', applicationStatus: 'ASSESSMENT', ...over,
})
const renderAt = (path = '/student/exams/7', state) => render(
  <MemoryRouter initialEntries={[{ pathname: path, state }]}>
    <Routes>
      <Route path="/student/exams/:id" element={<StudentExamDetail />} />
      <Route path="/student/exams/:id/take" element={<div>the exam runner</div>} />
      <Route path="/student/exams" element={<div>exam list</div>} />
    </Routes>
  </MemoryRouter>,
)

describe('StudentExamDetail page', () => {
  beforeEach(() => { h.data = detail(); h.fail = null; h.asked.length = 0 })
  afterEach(() => { delete document.documentElement.requestFullscreen })

  it('shows the exam and the rules in plain language', async () => {
    renderAt()
    expect(await screen.findByRole('heading', { name: 'Backend screening test' })).toBeInTheDocument()
    expect(screen.getByText('Backend Engineer · Acme Corp')).toBeInTheDocument()
    const facts = screen.getByLabelText('Exam details')
    expect(facts).toHaveTextContent('1 h 30 min')
    expect(facts).toHaveTextContent('25')
    expect(facts).toHaveTextContent('60%')
    expect(screen.getByText(/The timer runs on our server/)).toBeInTheDocument()
    expect(screen.getByText(/You get one attempt/)).toBeInTheDocument()
    expect(screen.getByText(/A wrong answer costs 25% of that question's marks/)).toBeInTheDocument()
    expect(screen.getByText(/Switching to another tab or window is recorded/)).toBeInTheDocument()
    expect(screen.getByText(/Bring a pen and paper\./)).toBeInTheDocument()
    expect(h.asked).toEqual(['7'])
  })

  it('says there is no negative marking when there is none', async () => {
    h.data = detail({ negativeMarking: 0 })
    renderAt()
    expect(await screen.findByText(/There is no negative marking/)).toBeInTheDocument()
  })

  it('keeps Start disabled until the instructions are acknowledged, then opens the exam', async () => {
    const asked = vi.fn(() => Promise.resolve())
    document.documentElement.requestFullscreen = asked
    const user = userEvent.setup()
    renderAt()
    const start = await screen.findByRole('button', { name: 'Start exam' })
    expect(start).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: /I have read the instructions/ }))
    expect(start).toBeEnabled()
    await user.click(start)
    expect(await screen.findByText('the exam runner')).toBeInTheDocument()
    expect(asked).toHaveBeenCalledTimes(1)
  })

  it('still opens the exam when fullscreen is refused', async () => {
    document.documentElement.requestFullscreen = () => Promise.reject(new Error('not allowed'))
    const user = userEvent.setup()
    renderAt()
    await user.click(await screen.findByRole('checkbox', { name: /I have read the instructions/ }))
    await user.click(screen.getByRole('button', { name: 'Start exam' }))
    expect(await screen.findByText('the exam runner')).toBeInTheDocument()
  })

  it('lets a student who already started go straight back in', async () => {
    h.data = detail({ state: 'IN_PROGRESS', startedAt: iso(-600000), deadlineAt: iso(80 * 60000) })
    const user = userEvent.setup()
    renderAt()
    expect(await screen.findByText('You have already started this exam')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Resume exam' }))
    expect(await screen.findByText('the exam runner')).toBeInTheDocument()
  })

  it('does not allow starting before the window opens, and says when it opens', async () => {
    h.data = detail({ state: 'UPCOMING', opensAt: iso(5 * HOUR), closesAt: iso(30 * HOUR) })
    renderAt()
    expect(await screen.findByText(/Opens in 4 h/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start exam' })).toBeDisabled()
    expect(screen.getByText(/The timer runs on our server/)).toBeInTheDocument() // can read the rules early
  })

  it('shows the score, the pass mark and the outcome after submission', async () => {
    h.data = detail({ state: 'SUBMITTED', startedAt: iso(-3 * HOUR), submittedAt: iso(-3 * HOUR + 754000), score: 36.5, maxScore: 50, percent: 73, passed: true })
    renderAt()
    expect(await screen.findByRole('heading', { name: 'Your result' })).toBeInTheDocument()
    expect(screen.getByText('36.5')).toBeInTheDocument()
    expect(screen.getByText(/out of 50 marks/)).toBeInTheDocument()
    expect(screen.getByText(/You scored 73%\. The pass mark was 60%\./)).toBeInTheDocument()
    expect(screen.getByText('Qualified')).toBeInTheDocument()
    expect(screen.getByText(/time taken 12 min 34 s/)).toBeInTheDocument()
    expect(screen.getByText('You cleared this round')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Start exam|Resume exam/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/Read before you start/)).not.toBeInTheDocument()
  })

  it('is kind but clear when the student did not qualify', async () => {
    h.data = detail({ state: 'SUBMITTED', startedAt: iso(-3 * HOUR), submittedAt: iso(-2 * HOUR), score: 10, maxScore: 50, percent: 20, passed: false })
    renderAt()
    expect(await screen.findByText('Not qualified')).toBeInTheDocument()
    expect(screen.getByText('Thank you for taking the exam')).toBeInTheDocument()
    expect(screen.queryByText('You cleared this round')).not.toBeInTheDocument()
  })

  it('explains a missed exam and who can help', async () => {
    h.data = detail({ state: 'MISSED', opensAt: iso(-40 * HOUR), closesAt: iso(-2 * HOUR) })
    renderAt()
    expect(await screen.findByText('You did not take this exam')).toBeInTheDocument()
    expect(screen.getByText(/contact the recruiter at Acme Corp/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Start exam|Resume exam/ })).not.toBeInTheDocument()
  })

  it('shows why an exam ended when the runner sent the student here with a message', async () => {
    h.data = detail({ state: 'SUBMITTED', startedAt: iso(-HOUR), submittedAt: iso(-1000), score: 5, maxScore: 50, percent: 10, passed: false })
    renderAt('/student/exams/7', { notice: 'The recruiter closed this exam.' })
    expect(await screen.findByText('The recruiter closed this exam.')).toBeInTheDocument()
  })

  it('shows the server message when the exam cannot be found', async () => {
    h.fail = Object.assign(new Error('x'), { response: { status: 404, data: { message: 'Exam not found.' } } })
    renderAt()
    expect(await screen.findByText('Exam not found.')).toBeInTheDocument()
  })

  it('links back to the list of exams', async () => {
    renderAt()
    expect(await screen.findByRole('link', { name: /Back to online exams/ })).toHaveAttribute('href', '/student/exams')
  })

  it('loads the new exam when the student moves from one exam to another', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/student/exams/7']}>
        <Routes>
          <Route path="/student/exams/:id" element={<><StudentExamDetail /><Link to="/student/exams/8">go to eight</Link></>} />
        </Routes>
      </MemoryRouter>,
    )
    await screen.findByRole('heading', { name: 'Backend screening test' })
    h.data = detail({ examId: 8, title: 'Frontend screening test' })
    await user.click(screen.getByRole('link', { name: 'go to eight' }))
    expect(await screen.findByRole('heading', { name: 'Frontend screening test' })).toBeInTheDocument()
    expect(h.asked).toEqual(['7', '8'])
  })
})
