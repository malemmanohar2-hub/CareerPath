import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PlacementCalendar, { rangeFor, timeText } from './PlacementCalendar'
import { dayLabel } from '../../components/EventCalendar'
import { formatTime } from '../../utils/calendar'

const h = vi.hoisted(() => ({ calls: [], plan: {} }))

vi.mock('../../services/phase9Service', () => ({
  calendarService: {
    range: async (from, to) => {
      h.calls.push([from, to])
      const p = h.plan[from] || {}
      if (p.gate) await p.gate
      if (p.fail) throw p.fail
      return p.events || []
    },
  },
}))

const local = (y, m, d, hh = 10, mm = 0) => new Date(y, m - 1, d, hh, mm).toISOString()
const cell = (m, d, n, y = 2026) => screen.getByRole('gridcell', { name: `${dayLabel(new Date(y, m - 1, d))}, ${n} event${n === 1 ? '' : 's'}` })
const renderPage = () => render(<MemoryRouter><PlacementCalendar /></MemoryRouter>)
const gate = () => { let release; const promise = new Promise((r) => { release = r }); return { promise, release } }
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 30)) })

const NOV_GRID = '2026-10-26' // November 2026 starts on a Sunday, so its grid starts on Monday 26 October
const DEC_GRID = '2026-11-30'
const OCT_GRID = '2026-09-28'

const DRIVE = { type: 'DRIVE', title: 'Acme campus drive', subtitle: 'Main hall', start: '2026-11-10T00:00:00Z', end: '2026-11-12T00:00:00Z', link: '/admin/drives/7' }
const INTERVIEW = { type: 'INTERVIEW', title: 'Interview: Asha Rao', subtitle: 'Acme, SDE', start: local(2026, 11, 5, 10), end: local(2026, 11, 5, 11), link: '/admin/interviews' }
const JOB = { type: 'JOB_DEADLINE', title: 'Apply to SDE', subtitle: 'Globex', start: local(2026, 11, 5, 17), end: null, link: '/admin/jobs' }
const OFFER = { type: 'OFFER_DEADLINE', title: 'Offer expires', subtitle: 'Initech', start: local(2026, 11, 30, 23, 30), end: null, link: '/admin/offers' }

beforeEach(() => {
  h.calls.length = 0
  h.plan = { [NOV_GRID]: { events: [DRIVE, INTERVIEW, JOB, OFFER] } }
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 3, 12)) // Tuesday 3 November 2026, local
})
afterEach(() => vi.useRealTimers())

const setup = () => userEvent.setup({ advanceTimers: () => {} })

describe('range and time helpers', () => {
  it('asks for the 42-day grid, ending the day after its last cell', () => {
    expect(rangeFor(new Date(2026, 10, 1))).toEqual({ from: '2026-10-26', to: '2026-12-07' })
    expect(rangeFor(new Date(2026, 11, 1))).toEqual({ from: '2026-11-30', to: '2027-01-11' })
    expect(rangeFor(new Date(2026, 8, 1))).toEqual({ from: '2026-08-31', to: '2026-10-12' })
  })
  it('words the time for each kind of event', () => {
    expect(timeText(DRIVE)).toMatch(/^All day, .+ to .+/)
    expect(timeText({ ...DRIVE, end: null })).toBe('All day')
    expect(timeText({ ...DRIVE, end: DRIVE.start })).toBe('All day')
    expect(timeText(INTERVIEW)).toBe(`${formatTime(INTERVIEW.start)} - ${formatTime(INTERVIEW.end)}`)
    expect(timeText(JOB)).toBe(formatTime(JOB.start))
  })
})

describe('Placement calendar page', () => {
  it('requests the visible grid for the current month', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Placement calendar', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /November 2026/ })).toBeInTheDocument()
    await waitFor(() => expect(h.calls).toEqual([[NOV_GRID, '2026-12-07']]))
  })

  it('counts events per day, with a drive on each of its days', async () => {
    renderPage()
    await waitFor(() => expect(cell(11, 5, 2)).toBeInTheDocument())
    expect(cell(11, 10, 1)).toHaveTextContent('Acme campus drive')
    expect(cell(11, 11, 1)).toHaveTextContent('Acme campus drive')
    expect(cell(11, 12, 1)).toHaveTextContent('Acme campus drive')
    expect(cell(11, 9, 0)).toBeInTheDocument()
    expect(cell(11, 13, 0)).toBeInTheDocument()
  })

  it('puts a late-evening event on its own day at the end of the month', async () => {
    renderPage()
    await waitFor(() => expect(cell(11, 30, 1)).toHaveTextContent('Offer expires'))
    expect(cell(12, 1, 0)).toBeInTheDocument()
  })

  it('lists the selected day with time, type, title, subtitle and a link', async () => {
    const user = setup()
    renderPage()
    await waitFor(() => expect(cell(11, 5, 2)).toBeInTheDocument())
    await user.click(cell(11, 5, 2))
    const list = screen.getByRole('list', { name: /^Events on / })
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Interview')
    expect(items[0]).toHaveTextContent(`${formatTime(INTERVIEW.start)} - ${formatTime(INTERVIEW.end)}`)
    expect(items[0]).toHaveTextContent('Acme, SDE')
    expect(within(items[0]).getByRole('link', { name: 'Interview: Asha Rao' })).toHaveAttribute('href', '/admin/interviews')
    expect(items[1]).toHaveTextContent('Job deadline')
    expect(within(items[1]).getByText(formatTime(JOB.start))).toBeInTheDocument()
    expect(within(items[1]).getByRole('link', { name: 'Apply to SDE' })).toHaveAttribute('href', '/admin/jobs')
  })

  it('shows a drive as "All day" on any day of its run, and labels its type in words', async () => {
    const user = setup()
    renderPage()
    await waitFor(() => expect(cell(11, 11, 1)).toBeInTheDocument())
    await user.click(cell(11, 11, 1))
    const item = within(screen.getByRole('list', { name: /^Events on / })).getByRole('listitem')
    expect(item).toHaveTextContent('Drive')
    expect(item).toHaveTextContent(/All day, 10 Nov to 12 Nov|All day, Nov 10 to Nov 12/)
    expect(item).toHaveTextContent('Main hall')
    expect(within(item).getByRole('link', { name: 'Acme campus drive' })).toHaveAttribute('href', '/admin/drives/7')
  })

  it('shows plain text when an event has no link', async () => {
    h.plan[NOV_GRID] = { events: [{ ...JOB, link: null }] }
    const user = setup()
    renderPage()
    await waitFor(() => expect(cell(11, 5, 1)).toBeInTheDocument())
    await user.click(cell(11, 5, 1))
    expect(screen.getByText('Apply to SDE', { selector: 'p' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Apply to SDE' })).not.toBeInTheDocument()
  })

  it('opens on today and says so kindly when nothing is on', async () => {
    renderPage()
    await waitFor(() => expect(cell(11, 3, 0)).toHaveAttribute('aria-selected', 'true'))
    expect(await screen.findByText('Nothing scheduled')).toBeInTheDocument()
    expect(screen.getByText(/No drives, interviews or deadlines on /)).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: /^Events on / })).not.toBeInTheDocument()
  })

  it('shows a key that names every type', async () => {
    renderPage()
    const key = await screen.findByRole('list', { name: 'Key' })
    expect(within(key).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Drive', 'Interview', 'Job deadline', 'Offer deadline'])
  })

  it('shows a loading message while events arrive', async () => {
    const g = gate()
    h.plan[NOV_GRID] = { gate: g.promise, events: [INTERVIEW] }
    renderPage()
    expect((await screen.findAllByText('Loading events…')).length).toBeGreaterThan(0)
    expect(screen.queryByText('Nothing scheduled')).not.toBeInTheDocument()
    g.release()
    await waitFor(() => expect(cell(11, 5, 1)).toBeInTheDocument())
    expect(screen.queryByText('Loading events…')).not.toBeInTheDocument()
  })

  it('fetches again for the new month when navigating, and selects its first day', async () => {
    h.plan[DEC_GRID] = { events: [{ ...INTERVIEW, title: 'December interview', start: local(2026, 12, 15, 9), end: null }] }
    const user = setup()
    renderPage()
    await waitFor(() => expect(h.calls).toHaveLength(1))
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    expect(screen.getByRole('heading', { name: /December 2026/ })).toBeInTheDocument()
    await waitFor(() => expect(h.calls).toEqual([[NOV_GRID, '2026-12-07'], [DEC_GRID, '2027-01-11']]))
    await waitFor(() => expect(cell(12, 15, 1)).toHaveTextContent('December interview'))
    expect(cell(12, 1, 0)).toHaveAttribute('aria-selected', 'true')
    await user.click(screen.getByRole('button', { name: 'Previous month' }))
    await user.click(screen.getByRole('button', { name: 'Previous month' }))
    await waitFor(() => expect(h.calls.at(-1)).toEqual([OCT_GRID, '2026-11-09']))
    expect(screen.getByRole('heading', { name: /October 2026/ })).toBeInTheDocument()
  })

  it('"Today" jumps back and selects today', async () => {
    const user = setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    await user.click(screen.getByRole('button', { name: 'Today' }))
    expect(screen.getByRole('heading', { name: /November 2026/ })).toBeInTheDocument()
    await waitFor(() => expect(cell(11, 3, 0)).toHaveAttribute('aria-selected', 'true'))
    expect(h.calls.at(-1)).toEqual([NOV_GRID, '2026-12-07'])
  })

  it('ignores a slow response for a month the user has already left', async () => {
    const slow = gate()
    h.plan[NOV_GRID] = { gate: slow.promise, events: [{ ...JOB, title: 'Stale event', start: local(2026, 12, 16, 9) }] }
    h.plan[DEC_GRID] = { events: [{ ...INTERVIEW, title: 'Fresh event', start: local(2026, 12, 15, 9), end: null }] }
    const user = setup()
    renderPage()
    await waitFor(() => expect(h.calls).toHaveLength(1))
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    await waitFor(() => expect(cell(12, 15, 1)).toHaveTextContent('Fresh event'))

    slow.release() // the November answer now arrives late
    await flush()

    expect(cell(12, 16, 0)).toBeInTheDocument()
    expect(cell(12, 15, 1)).toHaveTextContent('Fresh event')
    expect(screen.queryByText('Stale event')).not.toBeInTheDocument()
    expect(screen.queryByText('Loading events…')).not.toBeInTheDocument()
  })

  it('ignores a slow failure for a month the user has already left', async () => {
    const slow = gate()
    h.plan[NOV_GRID] = { gate: slow.promise, fail: Object.assign(new Error('x'), { response: { status: 500, data: { message: 'Old failure' } } }) }
    const user = setup()
    renderPage()
    await waitFor(() => expect(h.calls).toHaveLength(1))
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    await waitFor(() => expect(h.calls).toHaveLength(2))
    slow.release()
    await flush()
    expect(screen.queryByText('Old failure')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows the server message on failure and retries the same month', async () => {
    h.plan[NOV_GRID] = { fail: Object.assign(new Error('x'), { response: { status: 500, data: { message: 'The calendar is unavailable.' } } }) }
    const user = setup()
    renderPage()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Could not load the calendar')
    expect(alert).toHaveTextContent('The calendar is unavailable.')
    h.plan[NOV_GRID] = { events: [INTERVIEW] }
    await user.click(within(alert).getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(cell(11, 5, 1)).toBeInTheDocument())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(h.calls).toEqual([[NOV_GRID, '2026-12-07'], [NOV_GRID, '2026-12-07']])
  })

  it('still lets the user move on after a failure', async () => {
    h.plan[NOV_GRID] = { fail: new Error('Network Error') }
    h.plan[DEC_GRID] = { events: [{ ...INTERVIEW, start: local(2026, 12, 15, 9), end: null }] }
    const user = setup()
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent(/Cannot reach the server/)
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    await waitFor(() => expect(cell(12, 15, 1)).toBeInTheDocument())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
