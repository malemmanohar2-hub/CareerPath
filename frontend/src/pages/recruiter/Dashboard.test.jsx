import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RecruiterDashboard from './Dashboard'

const h = vi.hoisted(() => ({ analytics: null, analyticsError: null, announcements: [], drives: [], summaryError: null }))

vi.mock('../../services/recruiterService', () => ({
  recruiterService: {
    me: async () => ({
      fullName: 'Ravi Menon', canPostJobs: true, onboardingSteps: [],
      company: { name: 'Acme Corp', emailDomain: 'acme.com', status: 'APPROVED', reviewRemarks: null },
    }),
  },
}))
vi.mock('../../services/jobService', () => ({
  jobService: {
    summary: async () => {
      if (h.summaryError) throw h.summaryError
      return { jobsByStatus: { PUBLISHED: 3, DRAFT: 1 }, totalApplications: 20, applicationsByStatus: { SELECTED: 2, OFFER_ACCEPTED: 1, APPLIED: 10 } }
    },
  },
}))
vi.mock('../../services/phase9Service', () => ({
  analyticsService: { recruiter: async () => { if (h.analyticsError) throw h.analyticsError; return h.analytics } },
  announcementService: { mine: async () => h.announcements },
  driveService: { upcoming: async () => h.drives },
}))

const apiError = (status, message) => Object.assign(new Error(message), { response: { status, data: { message } } })
const analytics = () => ({ applications: 20, shortlisted: 8, interviewsUpcoming: 5, interviewsDone: 2, offersOpen: 4, offersAccepted: 1, hires: 6, shortlistRate: 40, offerAcceptRate: 20, packages: { count: 0 }, funnel: [], byJob: [], offersByStatus: [], weekly: [] })
const renderPage = () => render(<MemoryRouter><RecruiterDashboard /></MemoryRouter>)
const card = (label) => screen.getByText(label, { selector: 'p' }).closest('.card')

beforeEach(() => { h.analytics = analytics(); h.analyticsError = null; h.announcements = []; h.drives = []; h.summaryError = null })

describe('Recruiter dashboard', () => {
  it('keeps the existing four cards', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: /^Good (morning|afternoon|evening), Ravi$/ })).toBeInTheDocument()
    expect(await screen.findByText('Published jobs', { selector: 'p' })).toBeInTheDocument()
    expect(within(card('Published jobs')).getByText('3')).toBeInTheDocument()
    expect(within(card('Drafts')).getByText('1')).toBeInTheDocument()
    expect(within(card('Total applications')).getByText('20')).toBeInTheDocument()
    expect(within(card('Selected')).getByText('3')).toBeInTheDocument()
    expect(screen.getByText('Company approved')).toBeInTheDocument()
  })

  it('adds shortlisted, interviews, open offers and hires from the analytics', async () => {
    renderPage()
    await screen.findByText('Interviews upcoming', { selector: 'p' })
    const shortlisted = card('Shortlisted')
    expect(within(shortlisted).getByText('8')).toBeInTheDocument()
    expect(within(shortlisted).getByText('40% shortlist rate')).toBeInTheDocument()
    expect(within(card('Interviews upcoming')).getByText('5')).toBeInTheDocument()
    expect(within(card('Open offers')).getByText('4')).toBeInTheDocument()
    expect(within(card('Hires')).getByText('6')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /View hiring analytics/ })).toHaveAttribute('href', '/recruiter/analytics')
  })

  it('opens the matching page when a card is clicked', async () => {
    renderPage()
    await screen.findByText('Interviews upcoming', { selector: 'p' })
    const goes = {
      'Published jobs': '/recruiter/jobs', Drafts: '/recruiter/jobs', 'Total applications': '/recruiter/applications', Selected: '/recruiter/applications',
      Shortlisted: '/recruiter/shortlisted', 'Interviews upcoming': '/recruiter/interviews', 'Open offers': '/recruiter/offers', Hires: '/recruiter/applications',
    }
    for (const [label, href] of Object.entries(goes)) expect(card(label), label).toHaveAttribute('href', href)
  })

  it('keeps the existing cards when the analytics request fails', async () => {
    h.analyticsError = apiError(403, 'Your company is not approved yet.')
    renderPage()
    expect(await screen.findByText('Published jobs', { selector: 'p' })).toBeInTheDocument()
    expect(within(card('Total applications')).getByText('20')).toBeInTheDocument()
    expect(screen.queryByText('Interviews upcoming', { selector: 'p' })).not.toBeInTheDocument()
    expect(screen.queryByText('Hires', { selector: 'p' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /View hiring analytics/ })).not.toBeInTheDocument()
  })

  it('still shows the analytics cards when the job summary fails', async () => {
    h.summaryError = apiError(500, 'down')
    renderPage()
    expect(await screen.findByText('Hires', { selector: 'p' })).toBeInTheDocument()
    expect(screen.queryByText('Published jobs', { selector: 'p' })).not.toBeInTheDocument()
  })

  it('mounts announcements and upcoming drives', async () => {
    h.announcements = [{ id: 1, title: 'Campus closed Monday', body: 'Plan interviews around it.', pinned: false, createdAt: new Date().toISOString() }]
    h.drives = [{ id: 1, title: 'Winter hiring drive', startDate: '2026-12-01', endDate: '2026-12-03', status: 'UPCOMING', jobs: 2 }]
    renderPage()
    expect(await screen.findByText('Campus closed Monday')).toBeInTheDocument()
    expect(await screen.findByText('Winter hiring drive')).toBeInTheDocument()
  })
})
