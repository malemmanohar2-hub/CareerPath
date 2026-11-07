import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import StudentExams from './Exams'

const h = vi.hoisted(() => ({ list: [], fail: null }))

const cal = vi.hoisted(() => ({ calls: [], downloads: [] }))
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: () => {}, info: () => {} }) }))
vi.mock('../../services/calendarService', () => ({ calendarService: { mine: async () => { cal.calls.push('mine'); return new Blob(['BEGIN:VCALENDAR']) } } }))
vi.mock('../../utils/calendarExport', async (orig) => ({ ...(await orig()), downloadIcs: (b, name) => { cal.downloads.push(name) } }))
vi.mock('../../services/examService', () => ({
  studentExamService: { list: async () => { if (h.fail) throw h.fail; return JSON.parse(JSON.stringify(h.list)) } },
}))

const HOUR = 3600000
const iso = (ms) => new Date(Date.now() + ms).toISOString()
const row = (over = {}) => ({
  examId: 1, attemptId: 11, jobId: 5, jobTitle: 'Backend Engineer', companyName: 'Acme Corp', title: 'Backend screening test',
  durationMinutes: 60, questionCount: 20, totalMarks: 40, passPercent: 50, opensAt: iso(-HOUR), closesAt: iso(30 * HOUR), state: 'OPEN',
  startedAt: null, deadlineAt: null, submittedAt: null, score: null, maxScore: null, percent: null, passed: null, ...over,
})
const mixed = () => [
  row({ examId: 1, title: 'Open exam' }),
  row({ examId: 2, title: 'Running exam', state: 'IN_PROGRESS', startedAt: iso(-600000), deadlineAt: iso(50 * 60000) }),
  row({ examId: 3, title: 'Done exam', state: 'SUBMITTED', submittedAt: iso(-2 * HOUR), score: 30, maxScore: 40, percent: 75, passed: true }),
  row({ examId: 4, title: 'Failed exam', state: 'SUBMITTED', submittedAt: iso(-2 * HOUR), score: 8, maxScore: 40, percent: 20, passed: false }),
  row({ examId: 5, title: 'Later exam', state: 'UPCOMING', opensAt: iso(5 * HOUR), closesAt: iso(40 * HOUR) }),
  row({ examId: 6, title: 'Gone exam', state: 'MISSED', opensAt: iso(-40 * HOUR), closesAt: iso(-HOUR) }),
]
const renderPage = () => render(<MemoryRouter><StudentExams /></MemoryRouter>)
const card = (title) => screen.getByRole('article', { name: new RegExp(`^${title} for`) })
const titles = () => screen.queryAllByRole('article').map((a) => within(a).getByRole('heading').textContent)

describe('StudentExams page', () => {
  beforeEach(() => { h.list = mixed(); h.fail = null })
  afterEach(() => { vi.useRealTimers() })

  it('explains where exams come from when there are none', async () => {
    h.list = []
    renderPage()
    expect(await screen.findByText('No exams assigned yet')).toBeInTheDocument()
    expect(screen.getByText(/shortlists you for a job that has an online round/)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Exam summary' })).not.toBeInTheDocument()
  })

  it('shows what the exam is: job, company, length, marks and window', async () => {
    renderPage()
    const open = within(await screen.findByRole('article', { name: /^Open exam for/ }))
    expect(open.getByText('Backend Engineer · Acme Corp')).toBeInTheDocument()
    expect(open.getByText('1 h')).toBeInTheDocument()
    expect(open.getByText('20')).toBeInTheDocument()
    expect(open.getByText('40')).toBeInTheDocument()
    expect(open.getByText('50%')).toBeInTheDocument()
    expect(open.getByText('Open now')).toBeInTheDocument()
    expect(open.getByText(/Window closes in/)).toBeInTheDocument()
  })

  it('offers the right action for each state', async () => {
    renderPage()
    await screen.findAllByRole('article')
    expect(screen.getByRole('link', { name: 'Start exam: Open exam' })).toHaveAttribute('href', '/student/exams/1')
    expect(screen.getByRole('link', { name: 'Resume exam: Running exam' })).toHaveAttribute('href', '/student/exams/2/take')
    expect(screen.getByRole('link', { name: 'View result: Done exam' })).toHaveAttribute('href', '/student/exams/3')
    const later = within(card('Later exam'))
    expect(later.getByRole('button', { name: /Later exam opens/ })).toBeDisabled()
    expect(later.getByRole('link', { name: 'Read instructions: Later exam' })).toHaveAttribute('href', '/student/exams/5')
    expect(later.getByText(/Opens in 4 h/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View details: Gone exam' })).toHaveAttribute('href', '/student/exams/6')
  })

  it('shows the score and whether the student qualified once submitted', async () => {
    renderPage()
    await screen.findAllByRole('article')
    const done = within(card('Done exam'))
    expect(done.getByText('Score 30 / 40 (75%)')).toBeInTheDocument()
    expect(done.getByText('Qualified')).toBeInTheDocument()
    const failed = within(card('Failed exam'))
    expect(failed.getByText('Score 8 / 40 (20%)')).toBeInTheDocument()
    expect(failed.getByText('Not qualified')).toBeInTheDocument()
  })

  it('says plainly that a missed exam was missed', async () => {
    renderPage()
    await screen.findAllByRole('article')
    const gone = within(card('Gone exam'))
    expect(gone.getByText('Missed')).toBeInTheDocument()
    expect(gone.getByText(/window closed before you started/)).toBeInTheDocument()
  })

  it('counts each group on the cards at the top', async () => {
    renderPage()
    await screen.findAllByRole('article')
    const count = (label) => screen.getByRole('button', { name: new RegExp(`^${label}`) })
    expect(count('To take now')).toHaveAccessibleName(/^To take now 1/)
    expect(count('Upcoming')).toHaveAccessibleName(/^Upcoming 1/)
    expect(count('In progress')).toHaveAccessibleName(/^In progress 1/)
    expect(count('Completed')).toHaveAccessibleName(/^Completed 2/)
    expect(count('Missed')).toHaveAccessibleName(/^Missed 1/)
  })

  it('narrows the list when a card is clicked, and shows everything again on a second click', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findAllByRole('article')
    expect(titles()).toHaveLength(6)
    await user.click(screen.getByRole('button', { name: /^Completed/ }))
    expect(titles()).toEqual(['Done exam', 'Failed exam'])
    expect(screen.getByRole('button', { name: /^Completed/ })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: /^Missed/ }))
    expect(titles()).toEqual(['Gone exam'])
    await user.click(screen.getByRole('button', { name: /^Missed/ }))
    expect(titles()).toHaveLength(6)
  })

  it('says so when a group has nothing in it', async () => {
    h.list = [row()]
    const user = userEvent.setup()
    renderPage()
    await screen.findAllByRole('article')
    await user.click(screen.getByRole('button', { name: /^Missed/ }))
    expect(screen.getByText(/No exams in this group/)).toBeInTheDocument()
  })

  it('opens an upcoming exam by itself when its window starts', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    h.list = [row({ examId: 9, title: 'Soon exam', state: 'UPCOMING', opensAt: iso(30000), closesAt: iso(5 * HOUR) })]
    renderPage()
    const soon = await screen.findByRole('article', { name: /^Soon exam for/ })
    expect(within(soon).getByText('Upcoming')).toBeInTheDocument()
    expect(within(soon).queryByRole('link', { name: /Start exam/ })).not.toBeInTheDocument()
    await act(async () => { vi.advanceTimersByTime(32000) })
    expect(within(soon).getByText('Open now')).toBeInTheDocument()
    expect(within(soon).getByRole('link', { name: 'Start exam: Soon exam' })).toBeInTheDocument()
  })

  it('shows the time left on a running exam and keeps counting', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    h.list = [row({ state: 'IN_PROGRESS', deadlineAt: iso(10 * 60000 + 500) })]
    renderPage()
    const running = await screen.findByRole('article')
    expect(within(running).getByText('10:01')).toBeInTheDocument()
    await act(async () => { vi.advanceTimersByTime(60000) })
    expect(within(running).getByText('09:01')).toBeInTheDocument()
  })

  it('shows the server message when the exams cannot be loaded', async () => {
    h.fail = Object.assign(new Error('x'), { response: { status: 500, data: { message: 'Exams are down.' } } })
    renderPage()
    expect(await screen.findByText('Exams are down.')).toBeInTheDocument()
  })
})

describe('StudentExams page: calendar export', () => {
  it('has a "Download my schedule (.ics)" button in the header, even with no exams', async () => {
    h.list = []; h.fail = null
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByText('No exams assigned yet')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Download my schedule (.ics)' }))
    await vi.waitFor(() => expect(cal.downloads).toEqual(['campushire-schedule.ics']))
    expect(cal.calls).toEqual(['mine'])
  })
})

