import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdminDashboard from './Dashboard'

const h = vi.hoisted(() => ({ analytics: null, analyticsError: null, mail: null, mailError: null, announcements: [], drives: [] }))

vi.mock('../../services/adminService', () => ({
  adminService: {
    dashboard: async () => ({
      studentsTotal: 120, studentsVerified: 100, studentsUnverified: 20, studentsPlaced: 30, recruitersTotal: 14,
      companiesApproved: 9, companiesPending: 2, companiesRejected: 1, companiesSuspended: 0, suspendedAccounts: 0,
    }),
  },
}))
vi.mock('../../services/offerService', () => ({ emailAdminService: { summary: async () => { if (h.mailError) throw h.mailError; return h.mail } } }))
vi.mock('../../services/phase9Service', () => ({
  analyticsService: { admin: async () => { if (h.analyticsError) throw h.analyticsError; return h.analytics } },
  announcementService: { mine: async () => h.announcements },
  driveService: { upcoming: async () => h.drives },
}))

const apiError = (status, message) => Object.assign(new Error(message), { response: { status, data: { message } } })
const analytics = () => ({
  students: 120, verifiedStudents: 100, placedStudents: 30, placementRate: 25.04, companiesApproved: 9, jobsPublished: 17, applications: 340,
  offersTotal: 44, offersAccepted: 31, interviewsUpcoming: 8, packages: { count: 31, average: 7.25, median: 6.5, highest: 24, lowest: 3.5 },
})
const renderPage = () => render(<MemoryRouter><AdminDashboard /></MemoryRouter>)
const card = (label) => screen.getByText(label, { selector: 'p' }).closest('.card')

beforeEach(() => {
  h.analytics = analytics(); h.analyticsError = null; h.mail = { counts: { SENT: 50, PENDING: 0, FAILED: 0, DEAD: 0 }, total: 50 }; h.mailError = null
  h.announcements = []; h.drives = []
})

describe('Admin dashboard', () => {
  it('keeps the existing cards, alerts and charts', async () => {
    renderPage()
    expect(await screen.findByText('Registered students')).toBeInTheDocument()
    expect(within(card('Registered students')).getByText('120')).toBeInTheDocument()
    expect(within(card('Students placed')).getByText('30')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /2 company registrations are waiting for review/ })).toHaveAttribute('href', '/admin/recruiters')
    expect(screen.getByRole('link', { name: /20 students need enrolment verification/ })).toHaveAttribute('href', '/admin/students')
    expect(screen.getByText('Companies by status')).toBeInTheDocument()
  })

  it('adds the season numbers from the analytics', async () => {
    renderPage()
    await screen.findByText('Placement rate', { selector: 'p' })
    const rate = card('Placement rate')
    expect(within(rate).getByText('25%')).toBeInTheDocument()
    expect(within(rate).getByText('30 of 120 students')).toBeInTheDocument()
    const accepted = card('Offers accepted')
    expect(within(accepted).getByText('31')).toBeInTheDocument()
    expect(within(accepted).getByText('44 offers made')).toBeInTheDocument()
    const avg = card('Average package')
    expect(within(avg).getByText('7.25 LPA')).toBeInTheDocument()
    expect(within(avg).getByText('Median 6.5 LPA')).toBeInTheDocument()
    expect(within(card('Highest package')).getByText('24 LPA')).toBeInTheDocument()
    expect(within(card('Jobs published')).getByText('17')).toBeInTheDocument()
    expect(within(card('Applications')).getByText('340')).toBeInTheDocument()
    expect(within(card('Upcoming interviews')).getByText('8')).toBeInTheDocument()
    expect(within(card('Approved companies')).getByText('9')).toBeInTheDocument()
  })

  it('opens the matching page when a card is clicked', async () => {
    renderPage()
    await screen.findByText('Placement rate', { selector: 'p' })
    const goes = {
      'Registered students': '/admin/students', 'Enrolment verified': '/admin/students', Recruiters: '/admin/recruiters', 'Students placed': '/admin/students',
      'Placement rate': '/admin/analytics', 'Offers accepted': '/admin/offers', 'Average package': '/admin/analytics', 'Highest package': '/admin/analytics',
      'Jobs published': '/admin/jobs', Applications: '/admin/applications', 'Upcoming interviews': '/admin/interviews', 'Approved companies': '/admin/companies',
    }
    for (const [label, href] of Object.entries(goes)) expect(card(label), label).toHaveAttribute('href', href)
  })

  it('shows a dash instead of NaN when no offers have been accepted', async () => {
    h.analytics = { ...analytics(), placementRate: null, packages: { count: 0, average: null, median: null, highest: null, lowest: null } }
    const { container } = renderPage()
    await screen.findByText('Placement rate', { selector: 'p' })
    expect(within(card('Placement rate')).getByText('-')).toBeInTheDocument()
    expect(within(card('Average package')).getByText('-')).toBeInTheDocument()
    expect(within(card('Average package')).getByText('No accepted offers yet')).toBeInTheDocument()
    expect(within(card('Highest package')).getByText('-')).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/NaN|undefined/)
  })

  it('shows "All delivered" when nothing failed', async () => {
    renderPage()
    const link = await screen.findByRole('link', { name: /Email delivery/ })
    expect(link).toHaveTextContent('All delivered')
    expect(link).toHaveAttribute('href', '/admin/emails')
  })

  it('counts failed and gave-up emails together and links to the email page', async () => {
    h.mail = { counts: { SENT: 50, PENDING: 1, FAILED: 2, DEAD: 1 }, total: 54 }
    renderPage()
    const link = await screen.findByRole('link', { name: /Email delivery/ })
    expect(link).toHaveTextContent('3 emails have failed or been given up on')
    expect(link).toHaveAttribute('href', '/admin/emails')
  })

  it('uses the singular for one undelivered email', async () => {
    h.mail = { counts: { FAILED: 0, DEAD: 1 }, total: 1 }
    renderPage()
    expect(await screen.findByRole('link', { name: /Email delivery/ })).toHaveTextContent('1 email has failed or been given up on')
  })

  it('keeps everything else when the analytics request fails', async () => {
    h.analyticsError = apiError(500, 'Analytics are down.')
    renderPage()
    expect(await screen.findByText('Registered students')).toBeInTheDocument()
    await screen.findByRole('link', { name: /Email delivery/ })
    expect(screen.queryByText('Placement rate', { selector: 'p' })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(within(card('Registered students')).getByText('120')).toBeInTheDocument()
  })

  it('keeps everything else when the email summary fails', async () => {
    h.mailError = apiError(500, 'Mail is down.')
    renderPage()
    expect(await screen.findByText('Placement rate', { selector: 'p' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Email delivery/ })).not.toBeInTheDocument()
    expect(screen.queryByText('All delivered')).not.toBeInTheDocument()
    expect(within(card('Registered students')).getByText('120')).toBeInTheDocument()
  })

  it('mounts announcements and upcoming drives', async () => {
    h.announcements = [{ id: 1, title: 'Season kick-off', body: 'Welcome everyone.', pinned: true, createdAt: new Date().toISOString() }]
    h.drives = [{ id: 1, title: 'Winter hiring drive', startDate: '2026-12-01', endDate: '2026-12-03', status: 'UPCOMING', jobs: 2 }]
    renderPage()
    expect(await screen.findByText('Season kick-off')).toBeInTheDocument()
    expect(await screen.findByText('Winter hiring drive')).toBeInTheDocument()
  })
})
