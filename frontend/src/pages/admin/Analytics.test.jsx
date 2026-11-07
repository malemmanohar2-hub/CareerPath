import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Analytics, { lpa, monthName, percent } from './Analytics'

const h = vi.hoisted(() => ({ data: null, fail: null, calls: 0 }))

vi.mock('../../services/phase9Service', () => ({
  analyticsService: {
    admin: async () => {
      h.calls += 1
      if (h.fail) throw h.fail
      return h.data
    },
  },
}))

const full = () => ({
  students: 40, verifiedStudents: 30, placedStudents: 20, placementRate: 66.7,
  companiesApproved: 7, jobsPublished: 12, applications: 85, offersTotal: 25, offersAccepted: 18, interviewsUpcoming: 5,
  packages: { count: 18, average: 8.5, median: 7.25, highest: 24, lowest: 3.5 },
  byDepartment: [
    { department: 'Computer Science', students: 18, placed: 15, placementRate: 83.3 },
    { department: 'Mechanical', students: 12, placed: 5, placementRate: 41.7 },
  ],
  byCompany: [
    { company: 'Initech', jobs: 1, applications: 9, offers: 1, hires: 1, avgPackageLpa: 6 },
    { company: 'Acme Corp', jobs: 3, applications: 30, offers: 12, hires: 10, avgPackageLpa: 9.5 },
    { company: 'Globex', jobs: 2, applications: 20, offers: 0, hires: 0, avgPackageLpa: 0 },
  ],
  applicationsByStatus: [{ name: 'APPLIED', value: 40 }, { name: 'OFFER_ACCEPTED', value: 18 }, { name: 'REJECTED', value: 0 }],
  offersByStatus: [{ name: 'ACCEPTED', value: 18 }, { name: 'PUBLISHED', value: 4 }, { name: 'DECLINED', value: 3 }],
  trend: [
    { month: '2026-06', applications: 4, placements: 0 }, { month: '2026-07', applications: 6, placements: 1 },
    { month: '2026-08', applications: 9, placements: 2 }, { month: '2026-09', applications: 20, placements: 5 },
    { month: '2026-10', applications: 26, placements: 7 }, { month: '2026-11', applications: 20, placements: 5 },
  ],
  topSkills: [{ name: 'Java', value: 9 }, { name: 'React', value: 6 }],
})

const empty = () => ({
  students: 0, verifiedStudents: 0, placedStudents: 0, placementRate: 0, companiesApproved: 0, jobsPublished: 0, applications: 0,
  offersTotal: 0, offersAccepted: 0, interviewsUpcoming: 0,
  packages: { count: 0, average: 0, median: 0, highest: 0, lowest: 0 },
  byDepartment: [], byCompany: [], applicationsByStatus: [], offersByStatus: [],
  trend: ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'].map((month) => ({ month, applications: 0, placements: 0 })),
  topSkills: [],
})

const card = (label) => screen.getByText(label, { selector: 'p' }).closest('.card')

describe('formatting helpers', () => {
  it('trims numbers sensibly', () => {
    expect(percent(66.666)).toBe('66.7%')
    expect(percent(50)).toBe('50%')
    expect(percent(undefined)).toBe('0%')
    expect(lpa(8.5)).toBe('8.5 LPA')
    expect(lpa(12)).toBe('12 LPA')
    expect(lpa(7.256)).toBe('7.26 LPA')
  })
  it('reads the month in UTC', () => {
    expect(monthName('2026-11')).toMatch(/Nov/)
    expect(monthName('2026-01')).toMatch(/Jan.*2026/)
    expect(monthName('garbage')).toBe('garbage')
  })
})

describe('Placement analytics page', () => {
  beforeEach(() => { h.data = full(); h.fail = null; h.calls = 0 })

  it('shows every headline number from the server', async () => {
    render(<MemoryRouter><Analytics /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'Placement analytics' })).toBeInTheDocument()
    expect(within(card('Placement rate')).getByText('66.7%')).toBeInTheDocument()
    expect(within(card('Students placed')).getByText('20')).toBeInTheDocument()
    expect(within(card('Students placed')).getByText('of 30 verified, 40 registered')).toBeInTheDocument()
    expect(within(card('Offers accepted')).getByText('18')).toBeInTheDocument()
    expect(within(card('Offers accepted')).getByText('of 25 offers made')).toBeInTheDocument()
    expect(within(card('Jobs published')).getByText('12')).toBeInTheDocument()
    expect(within(card('Applications')).getByText('85')).toBeInTheDocument()
    expect(within(card('Upcoming interviews')).getByText('5')).toBeInTheDocument()
    expect(within(card('Approved companies')).getByText('7')).toBeInTheDocument()
  })

  it('shows package figures in LPA', async () => {
    render(<MemoryRouter><Analytics /></MemoryRouter>)
    await screen.findByText('Average package', { selector: 'p' })
    expect(within(card('Average package')).getByText('8.5 LPA')).toBeInTheDocument()
    expect(within(card('Average package')).getByText('across 18 accepted offers')).toBeInTheDocument()
    expect(within(card('Median package')).getByText('7.25 LPA')).toBeInTheDocument()
    expect(within(card('Highest package')).getByText('24 LPA')).toBeInTheDocument()
    expect(within(card('Highest package')).getByText('Lowest: 3.5 LPA')).toBeInTheDocument()
    expect(screen.queryByText('No accepted offers yet')).not.toBeInTheDocument()
  })

  it('says "No accepted offers yet" instead of showing zero packages', async () => {
    h.data = { ...full(), packages: { count: 0, average: 0, median: 0, highest: 0, lowest: 0 }, offersAccepted: 0 }
    render(<MemoryRouter><Analytics /></MemoryRouter>)
    expect(await screen.findByText('No accepted offers yet')).toBeInTheDocument()
    expect(screen.queryByText(/0 LPA/)).not.toBeInTheDocument()
    expect(screen.queryByText('Median package')).not.toBeInTheDocument()
    expect(screen.queryByText('Highest package')).not.toBeInTheDocument()
  })

  it('explains how the placement rate is worked out', async () => {
    render(<MemoryRouter><Analytics /></MemoryRouter>)
    expect(await screen.findByText(/Placement rate = placed students ÷ verified students/)).toBeInTheDocument()
  })

  it('lists departments with verified students, placed and the rate as text', async () => {
    render(<MemoryRouter><Analytics /></MemoryRouter>)
    const row = await screen.findByRole('row', { name: /Computer Science/ })
    const cells = within(row).getAllByRole('cell').map((c) => c.textContent)
    expect(cells).toEqual(['Computer Science', '18', '15', '83.3%'])
    const mech = screen.getByRole('row', { name: /Mechanical/ })
    expect(within(mech).getAllByRole('cell').map((c) => c.textContent)).toEqual(['Mechanical', '12', '5', '41.7%'])
    expect(screen.getByRole('columnheader', { name: 'Verified students' })).toHaveAttribute('scope', 'col')
  })

  it('ranks companies by hires and shows an average package only where someone was hired', async () => {
    render(<MemoryRouter><Analytics /></MemoryRouter>)
    await screen.findByRole('row', { name: /Acme Corp/ })
    const names = screen.getAllByRole('row').map((r) => within(r).queryAllByRole('cell')[0]?.textContent).filter((t) => ['Acme Corp', 'Initech', 'Globex'].includes(t))
    expect(names).toEqual(['Acme Corp', 'Initech', 'Globex'])
    const acme = within(screen.getByRole('row', { name: /Acme Corp/ })).getAllByRole('cell').map((c) => c.textContent)
    expect(acme).toEqual(['Acme Corp', '3', '30', '12', '10', '9.5 LPA'])
    const globex = within(screen.getByRole('row', { name: /Globex/ })).getAllByRole('cell').map((c) => c.textContent)
    expect(globex).toEqual(['Globex', '2', '20', '0', '0', 'None yet'])
  })

  it('describes the charts to screen readers using friendly status names and exact values', async () => {
    render(<MemoryRouter><Analytics /></MemoryRouter>)
    await screen.findByRole('heading', { name: 'Last 6 months' })
    const apps = screen.getByRole('img', { name: /Applications by status/ })
    expect(apps).toHaveAttribute('aria-label', 'Applications by status: Applied 40, Offer accepted 18')
    expect(screen.getByRole('img', { name: /^Offers by status/ })).toHaveAttribute('aria-label', 'Offers by status: Accepted 18, Open 4, Declined 3')
    expect(screen.getByRole('img', { name: /^In-demand skills/ })).toHaveAttribute('aria-label', 'In-demand skills: Java 9, React 6')
    const trend = screen.getByRole('img', { name: /^Applications and placements per month/ }).getAttribute('aria-label')
    expect(trend).toMatch(/Jun.*2026: 4 applications, 0 placements/)
    expect(trend).toMatch(/Oct.*2026: 26 applications, 7 placements/)
    expect(trend.split(';')).toHaveLength(6)
  })

  it('shows friendly empty states and no NaN when there is no data', async () => {
    h.data = empty()
    const { container } = render(<MemoryRouter><Analytics /></MemoryRouter>)
    expect(await screen.findByText('No accepted offers yet')).toBeInTheDocument()
    expect(within(card('Placement rate')).getByText('0%')).toBeInTheDocument()
    expect(screen.getByText('No departments yet')).toBeInTheDocument()
    expect(screen.getByText('No company activity yet')).toBeInTheDocument()
    expect(screen.getByText('No applications yet.')).toBeInTheDocument()
    expect(screen.getByText('No offers yet.')).toBeInTheDocument()
    expect(screen.getByText('No skills data yet.')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /Applications and placements per month/ })).toHaveTextContent('No data yet')
    expect(container.textContent).not.toMatch(/NaN|undefined|null/)
  })

  it('survives a payload with missing sections', async () => {
    h.data = { students: 3, placementRate: null }
    const { container } = render(<MemoryRouter><Analytics /></MemoryRouter>)
    expect(await screen.findByText('No accepted offers yet')).toBeInTheDocument()
    expect(within(card('Students placed')).getByText('0')).toBeInTheDocument()
    expect(screen.getByText('No departments yet')).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/NaN|undefined|null/)
  })

  it('shows a loading state until the data arrives', async () => {
    render(<MemoryRouter><Analytics /></MemoryRouter>)
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
    await screen.findByText('Approved companies')
    expect(screen.queryByRole('status', { name: 'Loading' })).not.toBeInTheDocument()
  })

  it('shows the server message on failure and loads again on retry', async () => {
    h.fail = Object.assign(new Error('x'), { response: { status: 500, data: { message: 'Analytics are unavailable right now.' } } })
    const user = userEvent.setup()
    render(<MemoryRouter><Analytics /></MemoryRouter>)
    expect(await screen.findByRole('alert')).toHaveTextContent('Analytics are unavailable right now.')
    expect(screen.queryByText('Approved companies')).not.toBeInTheDocument()
    h.fail = null
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Approved companies')).toBeInTheDocument()
    expect(h.calls).toBe(2)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
