import { render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import UpcomingDrives from './UpcomingDrives'

const h = vi.hoisted(() => ({ drives: [], fail: false, calls: 0 }))
vi.mock('../services/phase9Service', () => ({
  driveService: { upcoming: async () => { h.calls += 1; if (h.fail) throw new Error('boom'); return h.drives } },
}))

const drive = (id, over = {}) => ({ id, title: `Drive ${id}`, description: null, startDate: '2026-11-10', endDate: '2026-11-12', status: 'UPCOMING', jobs: 3, applications: 0, offersAccepted: 0, ...over })

describe('UpcomingDrives', () => {
  beforeEach(() => { h.drives = []; h.fail = false; h.calls = 0 })

  it('lists each drive with its dates, status and number of jobs', async () => {
    h.drives = [drive(1), drive(2, { title: 'Winter drive', status: 'ONGOING', jobs: 1, startDate: '2026-12-01', endDate: '2026-12-01' })]
    render(<UpcomingDrives />)
    expect(await screen.findByRole('heading', { name: 'Upcoming placement drives' })).toBeInTheDocument()
    const first = screen.getByText('Drive 1').closest('li')
    expect(first).toHaveTextContent(/10 Nov 2026|Nov 10, 2026/)
    expect(first).toHaveTextContent(/ to .*12/)
    expect(within(first).getByText('Upcoming')).toBeInTheDocument()
    expect(first).toHaveTextContent('3 jobs')

    const second = screen.getByText('Winter drive').closest('li')
    expect(second).not.toHaveTextContent(' to ') // one-day drive shows a single date
    expect(within(second).getByText('Ongoing')).toBeInTheDocument()
    expect(second).toHaveTextContent('1 job')
    expect(second).not.toHaveTextContent('1 jobs')
  })

  it('shows unknown statuses in plain words', async () => {
    h.drives = [drive(1, { status: 'REGISTRATION_OPEN' })]
    render(<UpcomingDrives />)
    expect(await screen.findByText('Registration open')).toBeInTheDocument()
  })

  it('renders nothing while loading, when empty, and when the request fails', async () => {
    const empty = render(<UpcomingDrives />)
    expect(empty.container).toBeEmptyDOMElement()
    await waitFor(() => expect(h.calls).toBe(1))
    await Promise.resolve()
    expect(empty.container).toBeEmptyDOMElement()

    h.fail = true
    const failing = render(<UpcomingDrives />)
    await waitFor(() => expect(h.calls).toBe(2))
    await Promise.resolve()
    expect(failing.container).toBeEmptyDOMElement()
  })
})
