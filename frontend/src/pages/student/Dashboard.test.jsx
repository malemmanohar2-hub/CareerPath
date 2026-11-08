import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import StudentDashboard from './Dashboard'
import { AssistantProvider } from '../../components/assistant/AssistantProvider'

const h = vi.hoisted(() => ({
  profile: null, summary: null, summaryError: null, unread: 0,
  visible: true, visibilityError: null, sets: [], setError: null, gate: null, toasts: [],
  announcements: [], announcementsError: null, drives: [], drivesError: null, exams: [], examsError: null, insights: null, insightsError: null,
}))

vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 7, fullName: 'Asha Rao', role: 'STUDENT' } }) }))
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: (m) => h.toasts.push(['ok', m]), error: (m) => h.toasts.push(['err', m]), info: () => {} }) }))
vi.mock('../../hooks/useUnreadCount', () => ({ default: () => ({ count: h.unread, setCount: () => {}, refresh: () => {} }) }))
vi.mock('../../services/studentService', () => ({ studentService: { dashboard: async () => h.profile } }))
vi.mock('../../services/jobService', () => ({
  studentJobService: {
    summary: async () => { if (h.summaryError) throw h.summaryError; return h.summary },
    eligible: async () => [],
    skillInsights: async () => { if (h.insightsError) throw h.insightsError; return h.insights },
  },
}))
vi.mock('../../services/examService', () => ({
  studentExamService: { list: async () => { if (h.examsError) throw h.examsError; return h.exams } },
}))
vi.mock('../../services/phase9Service', () => ({
  candidateService: {
    visibility: async () => { if (h.visibilityError) throw h.visibilityError; return { searchable: h.visible } },
    setVisibility: async (v) => {
      h.sets.push(v)
      if (h.gate) await h.gate
      if (h.setError) throw h.setError
      return { searchable: v }
    },
  },
  announcementService: { mine: async () => { if (h.announcementsError) throw h.announcementsError; return h.announcements } },
  driveService: { upcoming: async () => { if (h.drivesError) throw h.drivesError; return h.drives } },
}))

const apiError = (status, message) => Object.assign(new Error(message), { response: { status, data: { message } } })
const profile = () => ({
  fullName: 'Asha Rao', enrollmentStatus: 'VERIFIED', enrollmentRemarks: null, placementStatus: 'NOT_PLACED', profileCompletion: 80,
  department: 'IT', collegeName: 'Demo Institute', completionMissing: [], skills: 6, projects: 2, resumes: 1, certifications: 1, internships: 0,
})
const summary = () => ({ openJobs: 21, eligibleJobs: 9, applications: 7, shortlisted: 4, interviewsUpcoming: 2, offersOpen: 1, offersAccepted: 3 })
const renderPage = () => render(<MemoryRouter><StudentDashboard /></MemoryRouter>)
const stat = (label) => screen.getByRole('link', { name: new RegExp(`^${label}`) })

beforeEach(() => {
  h.profile = profile(); h.summary = summary(); h.summaryError = null; h.unread = 0
  h.visible = true; h.visibilityError = null; h.sets.length = 0; h.setError = null; h.gate = null; h.toasts.length = 0
  h.announcements = []; h.announcementsError = null; h.drives = []; h.drivesError = null; h.exams = []; h.examsError = null; h.insights = null; h.insightsError = null
  localStorage.clear()
})

describe('Student dashboard', () => {
  it('keeps the existing content', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: /^Good (morning|afternoon|evening), Asha$/ })).toBeInTheDocument()
    expect(screen.getByText('Profile completion')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Browse jobs/ })).toHaveAttribute('href', '/student/jobs')
    expect(await screen.findByText('You qualify for')).toBeInTheDocument()
    expect(screen.getByText('Recommended for you')).toBeInTheDocument()
    expect(screen.getByText('Resume versions')).toBeInTheDocument()
  })

  it('links to the leaderboard without loading anything about anyone', async () => {
    renderPage()
    const card = await screen.findByRole('region', { name: 'Leaderboard' })
    expect(within(card).getByRole('link', { name: /Open the leaderboard/ })).toHaveAttribute('href', '/student/leaderboard')
    expect(within(card).getByText(/off by default/i)).toBeInTheDocument()
  })

  it('shows the job-search numbers, with links to the right pages', async () => {
    h.unread = 5
    renderPage()
    await screen.findByText('Upcoming interviews')
    expect(stat('Upcoming interviews')).toHaveAccessibleName('Upcoming interviews 2')
    expect(stat('Upcoming interviews')).toHaveAttribute('href', '/student/interviews')
    expect(stat('Offers waiting for your answer')).toHaveAccessibleName(/Offers waiting for your answer 1/)
    expect(stat('Offers waiting for your answer')).toHaveAttribute('href', '/student/offers')
    expect(stat('Offers accepted')).toHaveAccessibleName('Offers accepted 3')
    expect(stat('Offers accepted')).toHaveAttribute('href', '/student/offers')
    expect(stat('Unread notifications')).toHaveAccessibleName('Unread notifications 5')
    expect(stat('Unread notifications')).toHaveAttribute('href', '/student/notifications')
    // the existing "Your job search" panel still shows the other four numbers
    const panel = screen.getByRole('heading', { name: 'Your job search' }).closest('section')
    expect(within(panel).getByText('21')).toBeInTheDocument()
    expect(within(panel).getByText('9')).toBeInTheDocument()
    expect(within(panel).getByText('7')).toBeInTheDocument()
    expect(within(panel).getByText('4')).toBeInTheDocument()
  })

  describe('online exams card', () => {
    const exam = (state, over = {}) => ({
      examId: 1, title: 'Round 1', state, opensAt: '2020-01-01T00:00:00Z', closesAt: '2099-01-01T00:00:00Z', ...over,
    })

    it('counts the exams that are open or in progress, and links to the exams page', async () => {
      h.exams = [exam('OPEN'), exam('IN_PROGRESS', { examId: 2 }), exam('SUBMITTED', { examId: 3 }), exam('MISSED', { examId: 4 })]
      renderPage()
      await screen.findByText('Upcoming interviews')
      const card = await screen.findByRole('link', { name: /^Online exams/ })
      expect(card).toHaveAccessibleName(/^Online exams 2/)
      expect(card).toHaveAttribute('href', '/student/exams')
    })

    it('shows zero when nothing is waiting', async () => {
      h.exams = [exam('SUBMITTED')]
      renderPage()
      expect(await screen.findByRole('link', { name: /^Online exams 0/ })).toBeInTheDocument()
    })

    it('is left out, without any error, when the exams cannot be loaded', async () => {
      h.examsError = apiError(500, 'Exams are down.')
      renderPage()
      expect(await screen.findByText('Upcoming interviews')).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: /^Online exams/ })).not.toBeInTheDocument()
      expect(screen.queryByText(/Exams are down/)).not.toBeInTheDocument()
    })
  })

  it('still renders everything else when the job summary fails', async () => {
    h.summaryError = apiError(500, 'Summary is down.')
    h.unread = 2
    renderPage()
    expect(await screen.findByText('Profile completion')).toBeInTheDocument()
    expect(await screen.findByText(/Summary is down\./)).toBeInTheDocument() // the existing panel's own message
    expect(screen.queryByText('Upcoming interviews')).not.toBeInTheDocument()
    expect(screen.queryByText('Offers accepted')).not.toBeInTheDocument()
    expect(stat('Unread notifications')).toHaveAccessibleName('Unread notifications 2')
    expect(screen.getByText('Skills')).toBeInTheDocument()
  })

  it('shows announcements and upcoming drives', async () => {
    h.announcements = [{ id: 1, title: 'Resume workshop', body: 'Friday at 3 pm in the seminar hall.', audience: 'STUDENT', pinned: true, createdAt: new Date().toISOString(), expired: false }]
    h.drives = [{ id: 1, title: 'Winter hiring drive', startDate: '2026-12-01', endDate: '2026-12-03', status: 'UPCOMING', jobs: 4 }]
    renderPage()
    expect(await screen.findByText('Resume workshop')).toBeInTheDocument()
    expect(screen.getByText('Pinned')).toBeInTheDocument()
    expect(await screen.findByText('Winter hiring drive')).toBeInTheDocument()
  })

  it('is not disturbed by failing announcements and drives', async () => {
    h.announcementsError = apiError(500, 'x')
    h.drivesError = apiError(500, 'y')
    renderPage()
    expect(await screen.findByText('Profile completion')).toBeInTheDocument()
    await screen.findByRole('switch')
    expect(screen.queryByRole('heading', { name: 'Announcements' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Upcoming placement drives' })).not.toBeInTheDocument()
  })

  describe('"Let companies find you" switch', () => {
    it('is an accessible switch that reflects the saved setting and explains itself', async () => {
      renderPage()
      const sw = await screen.findByRole('switch', { name: 'Let companies find you' })
      await waitFor(() => expect(sw).toBeEnabled())
      expect(sw).toHaveAttribute('aria-checked', 'true')
      expect(sw).toHaveAccessibleDescription(/never shown in search/)
    })

    it('shows off when the student is hidden', async () => {
      h.visible = false
      renderPage()
      const sw = await screen.findByRole('switch', { name: 'Let companies find you' })
      await waitFor(() => expect(sw).toBeEnabled())
      expect(sw).toHaveAttribute('aria-checked', 'false')
    })

    it('saves the opposite value, flips at once, and confirms with a toast', async () => {
      let release
      h.gate = new Promise((r) => { release = r })
      const user = userEvent.setup()
      renderPage()
      const sw = await screen.findByRole('switch', { name: 'Let companies find you' })
      await waitFor(() => expect(sw).toBeEnabled())
      await user.click(sw)
      expect(h.sets).toEqual([false])
      expect(sw).toHaveAttribute('aria-checked', 'false') // optimistic
      expect(sw).toBeDisabled() // no double clicks while saving
      release()
      await waitFor(() => expect(sw).toBeEnabled())
      expect(sw).toHaveAttribute('aria-checked', 'false')
      expect(h.toasts).toContainEqual(['ok', 'You no longer appear in candidate search.'])

      await user.click(sw)
      expect(h.sets).toEqual([false, true])
      await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'))
      expect(h.toasts).toContainEqual(['ok', 'Recruiters can now find you.'])
    })

    it('goes back and shows the server message when saving fails', async () => {
      h.setError = apiError(500, 'Could not save right now.')
      const user = userEvent.setup()
      renderPage()
      const sw = await screen.findByRole('switch', { name: 'Let companies find you' })
      await waitFor(() => expect(sw).toBeEnabled())
      await user.click(sw)
      await waitFor(() => expect(h.toasts).toContainEqual(['err', 'Could not save right now.']))
      await waitFor(() => expect(sw).toBeEnabled())
      expect(sw).toHaveAttribute('aria-checked', 'true') // reverted
      expect(h.toasts.some(([kind]) => kind === 'ok')).toBe(false)
    })

    it('is disabled with a message when the setting cannot be loaded', async () => {
      h.visibilityError = apiError(500, 'Visibility unavailable.')
      renderPage()
      expect(await screen.findByText(/We could not load this setting\. Visibility unavailable\./)).toBeInTheDocument()
      expect(screen.getByRole('switch', { name: 'Let companies find you' })).toBeDisabled()
      expect(h.sets).toEqual([])
    })
  })

  it('shows a placement-readiness score computed from the dashboard data, with prioritised next steps', async () => {
    localStorage.clear()
    renderPage()
    const ring = await screen.findByRole('progressbar', { name: 'Placement readiness' })
    expect(ring).toHaveAttribute('aria-valuenow', '84')
    const card = screen.getByRole('heading', { name: 'Placement readiness' }).closest('section')
    expect(within(card).getByText('Almost ready')).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: /Take an aptitude practice test/ })).toHaveAttribute('href', '/student/practice')
    expect(within(card).getByRole('link', { name: /Add a certification or internship/ })).toHaveAttribute('href', '/student/skills')
  })

  it('counts a saved practice session toward readiness', async () => {
    localStorage.setItem('campushire.practice.history', JSON.stringify([{ at: '2026-11-05T10:00:00Z', percent: 70, topics: [], total: 10, correct: 7 }]))
    renderPage()
    expect(await screen.findByRole('progressbar', { name: 'Placement readiness' })).toHaveAttribute('aria-valuenow', '89')
    localStorage.clear()
  })

  it('invites the student to practise aptitude', async () => {
    renderPage()
    expect(await screen.findByRole('link', { name: /Start practising/ })).toHaveAttribute('href', '/student/practice')
  })
})

describe('Student dashboard: skills in demand and achievements', () => {
  const insights = () => ({
    openJobs: 6, yourSkillCount: 7,
    inDemand: [{ skill: 'Java', jobs: 4, have: true }, { skill: 'Docker', jobs: 3, have: false }],
    gaps: [{ skill: 'Docker', jobs: 3 }], strengths: [{ skill: 'Java', jobs: 4 }],
  })

  it('shows the Skills in demand widget with the tick and a gap that links to practice and skills', async () => {
    h.insights = insights()
    renderPage()
    expect(await screen.findByRole('heading', { name: /Skills in demand/ })).toBeInTheDocument()
    const bars = within(screen.getByRole('list', { name: 'Most wanted skills' })).getAllByRole('listitem')
    expect(within(bars[0]).getByText('You have this')).toBeInTheDocument()
    expect(within(bars[1]).queryByText('You have this')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Practise Coding & Technical for Docker' })).toHaveAttribute('href', '/student/practice?topics=Coding%20%26%20Technical')
    expect(screen.getByRole('link', { name: 'Add Docker to your skills' })).toHaveAttribute('href', '/student/skills')
  })

  it('leaves the widget out when the insights fail, and the rest of the dashboard is unaffected', async () => {
    h.insightsError = new Error('nope')
    renderPage()
    expect(await screen.findByText('Recommended for you')).toBeInTheDocument()
    await waitFor(() => expect(document.querySelector('.skeleton')).toBeNull())
    expect(screen.queryByText(/Skills in demand/)).not.toBeInTheDocument()
  })

  it('shows the compact practice streak strip, linking to practice', async () => {
    renderPage()
    const strip = await screen.findByRole('link', { name: /Practice streak 0 days, 0 of 7 badges earned/ })
    expect(strip).toHaveAttribute('href', '/student/practice')
  })

  it('counts local practice sessions in the strip', async () => {
    const at = new Date().toISOString()
    localStorage.setItem('campushire.practice.history', JSON.stringify([{ at, percent: 90, topics: ['Verbal Ability'], total: 10, correct: 9 }]))
    renderPage()
    expect(await screen.findByRole('link', { name: /Practice streak 1 day, 2 of 7 badges earned/ })).toBeInTheDocument()
  })

  it('has no assistant card outside a student session (no provider)', async () => {
    renderPage()
    await screen.findByText('Profile completion')
    expect(screen.queryByRole('heading', { name: 'Ask CampusHire Assistant' })).not.toBeInTheDocument()
  })

  it('invites the student to ask the assistant, and a sample question sends it', async () => {
    const chat = vi.fn(() => new Promise(() => {}))
    const service = { status: async () => ({ mode: 'AI', dailyLimit: 100, usedToday: 0 }), chat }
    render(<MemoryRouter initialEntries={['/student']}><AssistantProvider service={service}><StudentDashboard /></AssistantProvider></MemoryRouter>)
    const card = (await screen.findByRole('heading', { name: 'Ask CampusHire Assistant' })).closest('section')
    const samples = within(card).getByRole('list', { name: 'Sample questions' })
    expect(within(samples).getAllByRole('button')).toHaveLength(3)
    await userEvent.setup().click(within(samples).getByRole('button', { name: 'Explain time complexity with an example' }))
    expect(chat).toHaveBeenCalledTimes(1)
    expect(chat.mock.calls[0][0]).toEqual({ messages: [{ role: 'user', content: 'Explain time complexity with an example' }], page: 'dashboard', includeProfile: true })
    // the existing content is still there
    expect(await screen.findByText('Profile completion')).toBeInTheDocument()
  })
})
