import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RecruiterAnalytics, { conversion, pct } from './Analytics'

const h = vi.hoisted(() => ({ data: null, error: null, calls: 0 }))
vi.mock('../../services/phase9Service', () => ({
  analyticsService: { recruiter: async () => { h.calls += 1; if (h.error) throw h.error; return h.data } },
}))

const make = (over = {}) => ({
  applications: 40, shortlisted: 20, interviewsUpcoming: 3, interviewsDone: 9, offersOpen: 2, offersAccepted: 4, hires: 3,
  shortlistRate: 50, offerAcceptRate: 66.666,
  packages: { count: 4, average: 8.5, median: 8, highest: 12, lowest: 6 },
  funnel: [{ label: 'Applied', count: 40 }, { label: 'Shortlisted', count: 20 }, { label: 'Interviewed', count: 10 }, { label: 'Selected', count: 5 }, { label: 'Joined', count: 3 }],
  byJob: [
    { jobId: 1, title: 'Backend Engineer', status: 'PUBLISHED', applications: 25, shortlisted: 12, selected: 3, hires: 2 },
    { jobId: 2, title: 'Data Analyst', status: 'CLOSED', applications: 15, shortlisted: 8, selected: 2, hires: 1 },
  ],
  offersByStatus: [{ name: 'PUBLISHED', value: 2 }, { name: 'ACCEPTED', value: 4 }, { name: 'DECLINED', value: 1 }],
  weekly: [{ name: '2026-10-19', value: 2 }, { name: '2026-10-26', value: 5 }],
  ...over,
})
const apiError = (status, message) => Object.assign(new Error(message), { response: { status, data: { message } } })
const renderPage = () => render(<MemoryRouter><RecruiterAnalytics /></MemoryRouter>)
const card = (label) => screen.getByText(label, { selector: 'p' }).closest('.card')

beforeEach(() => { h.data = make(); h.error = null; h.calls = 0 })

describe('helpers', () => {
  it('conversion never divides by zero', () => {
    expect(conversion(0, 0)).toBeNull()
    expect(conversion(0, 5)).toBeNull()
    expect(conversion(40, 20)).toBe('50%')
    expect(conversion(3, 1)).toBe('33%')
  })
  it('pct rounds to one decimal and tolerates missing values', () => {
    expect(pct(66.666)).toBe('66.7%')
    expect(pct(50)).toBe('50%')
    expect(pct(null)).toBe('-')
    expect(pct(undefined)).toBe('-')
  })
})

describe('Recruiter hiring analytics', () => {
  it('shows the headline numbers on stat cards', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Hiring analytics' })
    expect(await screen.findByText('Interviews upcoming', { selector: 'p' })).toBeInTheDocument()
    expect(within(card('Applications')).getByText('40')).toBeInTheDocument()
    const shortlisted = card('Shortlisted')
    expect(within(shortlisted).getByText('20')).toBeInTheDocument()
    expect(within(shortlisted).getByText('50% shortlist rate')).toBeInTheDocument()
    const interviews = card('Interviews upcoming')
    expect(within(interviews).getByText('3')).toBeInTheDocument()
    expect(within(interviews).getByText('9 completed')).toBeInTheDocument()
    expect(within(card('Open offers')).getByText('2')).toBeInTheDocument()
    expect(within(card('Hires')).getByText('3')).toBeInTheDocument()
    const acceptance = card('Offer acceptance')
    expect(within(acceptance).getByText('66.7%')).toBeInTheDocument()
    expect(within(acceptance).getByText('4 accepted')).toBeInTheDocument()
    const pkg = card('Average package')
    expect(within(pkg).getByText('8.5 LPA')).toBeInTheDocument()
    expect(within(pkg).getByText('Median 8 LPA · highest 12 LPA')).toBeInTheDocument()
  })

  it('draws the funnel as text with counts and the conversion from the previous step', async () => {
    renderPage()
    const funnel = await screen.findByRole('list', { name: 'Hiring funnel' })
    const steps = within(funnel).getAllByRole('listitem')
    expect(steps).toHaveLength(5)
    expect(steps[0]).toHaveTextContent('Applied40')
    expect(steps[0]).not.toHaveTextContent('% of')
    expect(steps[1]).toHaveTextContent('Shortlisted2050% of Applied')
    expect(steps[2]).toHaveTextContent('Interviewed1050% of Shortlisted')
    expect(steps[3]).toHaveTextContent('Selected550% of Interviewed')
    expect(steps[4]).toHaveTextContent('Joined360% of Selected')
  })

  it('has no NaN or Infinity when a funnel step is empty', async () => {
    h.data = make({ funnel: [{ label: 'Applied', count: 5 }, { label: 'Shortlisted', count: 0 }, { label: 'Interviewed', count: 0 }, { label: 'Selected', count: 0 }, { label: 'Joined', count: 0 }],
      shortlistRate: 0, offerAcceptRate: null, packages: { count: 0, average: null, median: null, highest: null, lowest: null } })
    const { container } = renderPage()
    const funnel = await screen.findByRole('list', { name: 'Hiring funnel' })
    const steps = within(funnel).getAllByRole('listitem')
    expect(steps[1]).toHaveTextContent('Shortlisted00% of Applied')
    expect(steps[2]).toHaveTextContent('Interviewed0no shortlisted yet')
    expect(container.textContent).not.toMatch(/NaN|Infinity/)
    expect(within(card('Offer acceptance')).getByText('-')).toBeInTheDocument()
    const pkg = card('Average package')
    expect(within(pkg).getByText('-')).toBeInTheDocument()
    expect(within(pkg).getByText('No accepted offers yet')).toBeInTheDocument()
  })

  it('lists every job with its numbers and a status label', async () => {
    renderPage()
    const row = await screen.findByRole('row', { name: /Backend Engineer/ })
    expect(within(row).getAllByRole('cell').map((c) => c.textContent)).toEqual(['Backend Engineer', 'Published', '25', '12', '3', '2'])
    const closed = screen.getByRole('row', { name: /Data Analyst/ })
    expect(within(closed).getAllByRole('cell').map((c) => c.textContent)).toEqual(['Data Analyst', 'Closed', '15', '8', '2', '1'])
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Job', 'Status', 'Applications', 'Shortlisted', 'Selected', 'Hires'])
  })

  it('exposes the offer and weekly charts with text alternatives', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Offers by status' })
    expect(screen.getByRole('img', { name: 'Offers by status' })).toBeInTheDocument()
    expect(screen.getByText('Open: 2')).toBeInTheDocument()
    expect(screen.getByText('Accepted: 4')).toBeInTheDocument()
    expect(screen.getByText('Declined: 1')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Applications per week' })).toBeInTheDocument()
    expect(screen.getByText(/^(26 Oct|Oct 26): 5$/)).toBeInTheDocument()
    expect(screen.getByText(/^(19 Oct|Oct 19): 2$/)).toBeInTheDocument()
  })

  it('shows a friendly empty state when there are no applications yet', async () => {
    h.data = make({ applications: 0, shortlisted: 0, funnel: [], byJob: [], offersByStatus: [], weekly: [] })
    renderPage()
    expect(await screen.findByText('No applications yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Manage jobs' })).toHaveAttribute('href', '/recruiter/jobs')
    expect(screen.queryByRole('list', { name: 'Hiring funnel' })).not.toBeInTheDocument()
  })

  it('shows the server message and retries', async () => {
    h.error = apiError(403, 'Your company is not approved yet.')
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('Your company is not approved yet.')
    h.error = null
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('list', { name: 'Hiring funnel' })).toBeInTheDocument()
    expect(h.calls).toBe(2)
  })
})
