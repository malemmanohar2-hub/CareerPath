import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Interviews from './Interviews'

const h = vi.hoisted(() => ({ role: 'STUDENT', list: [], reschedules: [], statuses: [], mineMode: 'ok', ics: [], downloads: [], toasts: [], icsFail: null }))

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { role: h.role, fullName: 'X', email: 'x@y.z' } }) }))
vi.mock('../context/ToastContext', () => ({ useToast: () => ({ success: (m) => h.toasts.push(['ok', m]), error: (m) => h.toasts.push(['err', m]), info: () => {} }) }))
vi.mock('../services/calendarService', () => ({
  calendarService: {
    mine: async () => { h.ics.push('mine'); if (h.icsFail) throw h.icsFail; return new Blob(['BEGIN:VCALENDAR'], { type: 'text/calendar' }) },
    interview: async (id) => { h.ics.push(`interview ${id}`); if (h.icsFail) throw h.icsFail; return new Blob(['BEGIN:VCALENDAR'], { type: 'text/calendar' }) },
  },
}))
vi.mock('../utils/calendarExport', async (orig) => ({ ...(await orig()), downloadIcs: (blob, name) => { h.downloads.push(name) } }))
vi.mock('../services/interviewService', () => ({
  interviewService: {
    mine: async () => {
      if (h.mineMode === 'fail') throw new Error('interviews unavailable')
      if (h.mineMode === 'pending') return new Promise(() => {})
      return h.list
    },
    requestReschedule: async (id, reason) => { h.reschedules.push([id, reason]); return {} },
    setStatus: async (id, s) => { h.statuses.push([id, s]); return {} },
    update: async () => ({}),
    feedback: async () => ({}),
  },
}))

const soon = (days, h2 = 10) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(h2, 0, 0, 0); return d.toISOString() }
const iv = (over = {}) => ({
  id: 1, applicationId: 5, jobTitle: 'Backend Engineer', companyName: 'Acme Corp', studentName: 'Asha Rao', studentDepartment: 'IT',
  roundType: 'TECHNICAL', scheduledStart: soon(2), scheduledEnd: soon(2, 11), mode: 'ONLINE', meetingLink: 'https://meet.example.com/x',
  location: null, instructions: 'Bring ID', status: 'SCHEDULED', rescheduleReason: null, feedback: [], ...over,
})
const renderPage = () => render(<MemoryRouter><Interviews /></MemoryRouter>)

describe('Interviews page', () => {
  beforeEach(() => { h.role = 'STUDENT'; h.list = [iv()]; h.reschedules.length = 0; h.statuses.length = 0; h.mineMode = 'ok'; h.ics.length = 0; h.downloads.length = 0; h.toasts.length = 0; h.icsFail = null })

  it('shows an empty state with a student-friendly hint', async () => {
    h.list = []
    renderPage()
    expect(await screen.findByText('No interviews yet')).toBeInTheDocument()
    expect(screen.getByText(/you will see it here/i)).toBeInTheDocument()
  })

  it('lists upcoming interviews with the join link and instructions (student view)', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Upcoming' })).toBeInTheDocument()
    const card = screen.getByRole('article', { name: /Technical interview for Backend Engineer/ })
    expect(within(card).getByText(/Backend Engineer at Acme Corp/)).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: /Join meeting/ })).toHaveAttribute('href', 'https://meet.example.com/x')
    expect(within(card).getByText(/Bring ID/)).toBeInTheDocument()
    expect(screen.getByRole('grid')).toBeInTheDocument()
  })

  describe('Join video call', () => {
    const card = () => screen.getByRole('article', { name: /Technical interview for Backend Engineer/ })

    it('is the primary action of a live online interview, next to the external link when there is one', async () => {
      renderPage()
      await screen.findByRole('heading', { name: 'Upcoming' })
      expect(within(card()).getByRole('link', { name: /Join video call/ })).toHaveAttribute('href', '/call/1')
      expect(within(card()).getByRole('link', { name: /Join meeting/ })).toHaveAttribute('href', 'https://meet.example.com/x')
    })

    it('is there with no external link at all, which is the built-in call default', async () => {
      h.list = [iv({ meetingLink: null })]
      renderPage()
      await screen.findByRole('heading', { name: 'Upcoming' })
      expect(within(card()).getByRole('link', { name: /Join video call/ })).toHaveAttribute('href', '/call/1')
      expect(within(card()).queryByRole('link', { name: /Join meeting/ })).not.toBeInTheDocument()
    })

    it.each(['RECRUITER', 'ADMIN'])('is shown to the %s too', async (role) => {
      h.role = role
      renderPage()
      await screen.findByRole('heading', { name: 'Upcoming' })
      expect(within(card()).getByRole('link', { name: /Join video call/ })).toHaveAttribute('href', '/call/1')
    })

    it('stays also for a reschedule request, which is still live', async () => {
      h.list = [iv({ status: 'RESCHEDULE_REQUESTED', rescheduleReason: 'Exam clash' })]
      renderPage()
      await screen.findByRole('heading', { name: 'Upcoming' })
      expect(within(card()).getByRole('link', { name: /Join video call/ })).toBeInTheDocument()
    })

    it('is not offered for cancelled or completed interviews, or for on-site and phone ones', async () => {
      for (const over of [{ status: 'CANCELLED' }, { status: 'COMPLETED' }, { mode: 'ONSITE', location: 'Hall 2', meetingLink: null }, { mode: 'PHONE', meetingLink: null }]) {
        h.list = [iv(over)]
        const { unmount } = renderPage()
        await screen.findByRole('grid')
        expect(screen.queryByRole('link', { name: /Join video call/ })).not.toBeInTheDocument()
        unmount()
      }
    })
  })

  it('lets a student request a reschedule, but only with a real reason', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Request reschedule' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Send request' }))
    expect(await within(dialog).findByText('Please enter a reason.')).toBeInTheDocument()
    await user.type(within(dialog).getByLabelText(/Why do you need/), 'abc')
    await user.click(within(dialog).getByRole('button', { name: 'Send request' }))
    expect(await within(dialog).findByText(/at least 5 characters/)).toBeInTheDocument()
    expect(h.reschedules).toHaveLength(0)
    await user.clear(within(dialog).getByLabelText(/Why do you need/))
    await user.type(within(dialog).getByLabelText(/Why do you need/), 'Exam clash that morning')
    await user.click(within(dialog).getByRole('button', { name: 'Send request' }))
    await waitFor(() => expect(h.reschedules).toEqual([[1, 'Exam clash that morning']]))
  })

  it('hides the reschedule button once a request is pending or after the interview', async () => {
    h.list = [iv({ id: 1, status: 'RESCHEDULE_REQUESTED', rescheduleReason: 'Exam clash' }), iv({ id: 2, status: 'COMPLETED' })]
    renderPage()
    await screen.findAllByRole('article')
    expect(screen.queryByRole('button', { name: 'Request reschedule' })).not.toBeInTheDocument()
  })

  it('never shows feedback to students', async () => {
    h.list = [iv({ feedback: [{ rating: 4, strengths: 'Clear thinker', improvements: 'x', result: 'PASS', createdAt: new Date().toISOString() }] })]
    renderPage()
    await screen.findAllByRole('article')
    expect(screen.queryByText(/Clear thinker/)).not.toBeInTheDocument()
  })

  it('recruiters see candidate names, edit and cancel (with confirmation)', async () => {
    h.role = 'RECRUITER'
    const user = userEvent.setup()
    renderPage()
    const card = (await screen.findAllByRole('article'))[0]
    expect(within(card).getByText(/Asha Rao · Backend Engineer/)).toBeInTheDocument()
    await user.click(within(card).getByRole('button', { name: 'Cancel' }))
    const dialog = await screen.findByRole('dialog')
    expect(h.statuses).toHaveLength(0)
    await user.click(within(dialog).getByRole('button', { name: 'Cancel interview' }))
    await waitFor(() => expect(h.statuses).toEqual([[1, 'CANCELLED']]))
  })

  it('recruiters see recorded feedback and a Reschedule action for a requested change', async () => {
    h.role = 'RECRUITER'
    h.list = [iv({ status: 'RESCHEDULE_REQUESTED', rescheduleReason: 'Exam clash', feedback: [{ rating: 4, strengths: 'Clear thinker', improvements: null, result: 'PASS', createdAt: new Date().toISOString() }] })]
    renderPage()
    const card = (await screen.findAllByRole('article'))[0]
    expect(within(card).getByText(/Exam clash/)).toBeInTheDocument()
    expect(within(card).getByText(/Clear thinker/)).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Reschedule' })).toBeInTheDocument()
  })

  it('offers Add feedback only for interviews that have started and have none yet', async () => {
    h.role = 'RECRUITER'
    h.list = [iv({ id: 1, scheduledStart: new Date(Date.now() - 3600000).toISOString(), scheduledEnd: new Date(Date.now() + 3600000).toISOString() }), iv({ id: 2 })]
    renderPage()
    const cards = await screen.findAllByRole('article')
    expect(screen.getAllByRole('button', { name: 'Add feedback' })).toHaveLength(1)
    expect(cards.length).toBeGreaterThan(0)
  })

  it('admins get a read-only view with no actions', async () => {
    h.role = 'ADMIN'
    renderPage()
    await screen.findAllByRole('article')
    expect(screen.queryByRole('button', { name: /^(Cancel|Edit|Reschedule|Add feedback|No-show|Request reschedule)$/i })).not.toBeInTheDocument()
  })

  describe('summary cards', () => {
    const today = (hour) => { const d = new Date(); d.setHours(hour, 0, 0, 0); return d.toISOString() }
    const summary = () => screen.getByRole('region', { name: 'Interview summary' })
    const stat = (name) => within(summary()).getByText(name).closest('.card')

    it('counts upcoming, today, reschedule requests and completed interviews', async () => {
      h.list = [
        iv({ id: 1, status: 'SCHEDULED', scheduledStart: soon(2) }),
        iv({ id: 2, status: 'RESCHEDULE_REQUESTED', scheduledStart: soon(3), rescheduleReason: 'Exam clash' }),
        iv({ id: 3, status: 'RESCHEDULED', scheduledStart: soon(5) }),
        iv({ id: 4, status: 'COMPLETED', scheduledStart: soon(-3) }),
        iv({ id: 5, status: 'COMPLETED', scheduledStart: soon(-4) }),
        iv({ id: 6, status: 'CANCELLED', scheduledStart: soon(4) }),
        iv({ id: 7, status: 'COMPLETED', scheduledStart: today(12) }),
        iv({ id: 8, status: 'CANCELLED', scheduledStart: today(9) }),
        iv({ id: 9, status: 'NO_SHOW', scheduledStart: soon(-1) }),
      ]
      renderPage()
      await screen.findByRole('region', { name: 'Interview summary' })
      expect(within(stat('Upcoming')).getByText('3')).toBeInTheDocument()
      expect(within(stat('Today')).getByText('1')).toBeInTheDocument()
      expect(within(stat('Reschedule requests')).getByText('1')).toBeInTheDocument()
      expect(within(stat('Completed')).getByText('3')).toBeInTheDocument()
    })

    it('counts every upcoming interview, not just the six shown in the list', async () => {
      h.list = Array.from({ length: 8 }, (_, n) => iv({ id: n + 1, scheduledStart: soon(n + 1) }))
      renderPage()
      await screen.findByRole('region', { name: 'Interview summary' })
      expect(within(stat('Upcoming')).getByText('8')).toBeInTheDocument()
    })

    it('shows zeros, not NaN, when nothing is upcoming, today or completed', async () => {
      h.list = [iv({ status: 'CANCELLED', scheduledStart: soon(-5) })]
      renderPage()
      await screen.findByRole('region', { name: 'Interview summary' })
      for (const label of ['Upcoming', 'Today', 'Reschedule requests', 'Completed']) {
        expect(within(stat(label)).getByText('0')).toBeInTheDocument()
      }
      expect(summary().textContent).not.toMatch(/NaN/)
    })

    it('is shown to recruiters and admins too', async () => {
      for (const role of ['RECRUITER', 'ADMIN']) {
        h.role = role
        const { unmount } = renderPage()
        await screen.findByRole('region', { name: 'Interview summary' })
        expect(within(stat('Upcoming')).getByText('1')).toBeInTheDocument()
        unmount()
      }
    })

    it('is hidden when there are no interviews', async () => {
      h.list = []
      renderPage()
      await screen.findByText('No interviews yet')
      expect(screen.queryByRole('region', { name: 'Interview summary' })).not.toBeInTheDocument()
    })

    it('shows no cards when the interviews cannot be loaded', async () => {
      h.mineMode = 'fail'
      renderPage()
      expect(await screen.findByText('Could not load this page')).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Interview summary' })).not.toBeInTheDocument()
    })

    it('shows no cards while the interviews are still loading', async () => {
      h.mineMode = 'pending'
      renderPage()
      expect(await screen.findByRole('status', { name: 'Loading' })).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Interview summary' })).not.toBeInTheDocument()
    })
  })
})

describe('Interviews page: calendar export', () => {
  beforeEach(() => { h.role = 'STUDENT'; h.list = [iv()]; h.mineMode = 'ok'; h.ics.length = 0; h.downloads.length = 0; h.toasts.length = 0; h.icsFail = null })

  it.each(['STUDENT', 'RECRUITER', 'ADMIN'])('offers "Download my schedule (.ics)" in the header for a %s, and downloads it', async (role) => {
    h.role = role
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Download my schedule (.ics)' }))
    await waitFor(() => expect(h.downloads).toEqual(['campushire-schedule.ics']))
    expect(h.ics).toEqual(['mine'])
  })

  it('keeps the header button even when there are no interviews yet (the schedule also has drives and exams)', async () => {
    h.list = []
    renderPage()
    expect(await screen.findByText('No interviews yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download my schedule (.ics)' })).toBeInTheDocument()
  })

  it('adds one interview to the calendar from its card', async () => {
    h.list = [iv({ id: 31 })]
    const user = userEvent.setup()
    renderPage()
    const card = await screen.findByRole('article', { name: /Technical interview for Backend Engineer/ })
    await user.click(within(card).getByRole('button', { name: 'Add to calendar' }))
    await waitFor(() => expect(h.downloads).toEqual(['campushire-interview-31.ics']))
    expect(h.ics).toEqual(['interview 31'])
  })

  it('shows the error in a toast when the download fails', async () => {
    h.icsFail = Object.assign(new Error('x'), { response: { status: 500, data: { message: 'Calendar is unavailable.' } } })
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Download my schedule (.ics)' }))
    await waitFor(() => expect(h.toasts).toContainEqual(['err', 'Calendar is unavailable.']))
    expect(h.downloads).toHaveLength(0)
  })
})

