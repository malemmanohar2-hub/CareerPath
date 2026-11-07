import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import EventCalendar, { dayLabel, eventDayKeys, eventType, groupEventsByDay } from './EventCalendar'

const local = (y, m, d, h = 10, min = 0) => new Date(y, m - 1, d, h, min).toISOString()
const cell = (m, d, n) => screen.getByRole('gridcell', { name: `${dayLabel(new Date(2026, m - 1, d))}, ${n} event${n === 1 ? '' : 's'}` })

const events = [
  { type: 'DRIVE', title: 'Acme campus drive', subtitle: 'Main hall', start: '2026-11-10T00:00:00Z', end: '2026-11-12T00:00:00Z', link: '/admin/drives' },
  { type: 'INTERVIEW', title: 'Interview: Asha', subtitle: 'Acme', start: local(2026, 11, 5, 10), end: local(2026, 11, 5, 11), link: '/admin/interviews' },
  { type: 'INTERVIEW', title: 'Interview: Ravi', subtitle: 'Acme', start: local(2026, 11, 5, 14), end: null, link: '/admin/interviews' },
  { type: 'JOB_DEADLINE', title: 'Apply to SDE', subtitle: 'Globex', start: local(2026, 11, 5, 17), end: null, link: '/admin/jobs' },
  { type: 'OFFER_DEADLINE', title: 'Offer expires', subtitle: 'Initech', start: local(2026, 11, 30, 23, 30), end: null, link: '/admin/offers' },
]

function Harness({ list = events, initial = new Date(2026, 10, 1) }) {
  const [month, setMonth] = useState(initial)
  const [selected, setSelected] = useState('2026-11-12')
  return (<><EventCalendar events={list} month={month} onMonthChange={setMonth} selected={selected} onSelect={setSelected} /><output data-testid="sel">{selected}</output></>)
}

afterEach(() => vi.useRealTimers())

describe('eventDayKeys', () => {
  it('spreads a drive over every day from start to end inclusive, in UTC', () => {
    expect(eventDayKeys(events[0])).toEqual(['2026-11-10', '2026-11-11', '2026-11-12'])
  })
  it('puts a one-day drive, or a drive without an end, on a single day', () => {
    expect(eventDayKeys({ type: 'DRIVE', start: '2026-11-10T00:00:00Z', end: '2026-11-10T00:00:00Z' })).toEqual(['2026-11-10'])
    expect(eventDayKeys({ type: 'DRIVE', start: '2026-11-10T00:00:00Z', end: null })).toEqual(['2026-11-10'])
  })
  it('does not loop backwards when a drive ends before it starts', () => {
    expect(eventDayKeys({ type: 'DRIVE', start: '2026-11-10T00:00:00Z', end: '2026-11-01T00:00:00Z' })).toEqual(['2026-11-10'])
  })
  it('carries a drive over a month boundary', () => {
    expect(eventDayKeys({ type: 'DRIVE', start: '2026-11-29T00:00:00Z', end: '2026-12-02T00:00:00Z' })).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02'])
  })
  it('places every other event on the viewer\'s local day, even just before midnight', () => {
    expect(eventDayKeys({ type: 'INTERVIEW', start: local(2026, 11, 30, 23, 30) })).toEqual(['2026-11-30'])
    expect(eventDayKeys({ type: 'JOB_DEADLINE', start: local(2026, 12, 1, 0, 15) })).toEqual(['2026-12-01'])
  })
  it('ignores an event with an unreadable start', () => {
    expect(eventDayKeys({ type: 'INTERVIEW', start: 'not a date' })).toEqual([])
  })
})

describe('groupEventsByDay', () => {
  it('lists all-day drives first, then the rest by time', () => {
    const day = groupEventsByDay(events)['2026-11-05']
    expect(day.map((e) => e.title)).toEqual(['Interview: Asha', 'Interview: Ravi', 'Apply to SDE'])
    const mixed = groupEventsByDay([
      { type: 'INTERVIEW', title: 'Early', start: local(2026, 11, 11, 8) },
      events[0],
    ])['2026-11-11']
    expect(mixed.map((e) => e.title)).toEqual(['Acme campus drive', 'Early'])
  })
})

describe('EventCalendar', () => {
  it('shows the month, weekday headers and a 42-day grid', () => {
    render(<Harness />)
    expect(screen.getByRole('heading', { name: /November 2026/ })).toBeInTheDocument()
    expect(screen.getByText('Mon')).toBeInTheDocument()
    expect(screen.getAllByRole('gridcell')).toHaveLength(42)
  })

  it('names each day with its number of events', () => {
    render(<Harness />)
    expect(cell(11, 5, 3)).toHaveTextContent('5')
    expect(cell(11, 20, 0)).toBeInTheDocument()
    expect(cell(11, 5, 3).getAttribute('aria-label')).toMatch(/, 3 events$/)
    expect(cell(11, 30, 1).getAttribute('aria-label')).toMatch(/, 1 event$/)
  })

  it('shows a multi-day drive on each of its days and nowhere else', () => {
    render(<Harness />)
    for (const d of [10, 11, 12]) expect(cell(11, d, 1)).toHaveTextContent('Acme campus drive')
    expect(cell(11, 9, 0)).not.toHaveTextContent('Acme campus drive')
    expect(cell(11, 13, 0)).not.toHaveTextContent('Acme campus drive')
  })

  it('keeps events either side of midnight on a month boundary on their own days', () => {
    render(<Harness list={[events[4], { type: 'JOB_DEADLINE', title: 'Next month deadline', start: local(2026, 12, 1, 0, 15) }]} />)
    expect(cell(11, 30, 1)).toHaveTextContent('Offer expires')
    expect(cell(12, 1, 1)).toHaveTextContent('Next month deadline')
    expect(cell(12, 1, 1)).toHaveClass('text-slate-300') // greyed: it belongs to December
  })

  it('explains every colour in words', () => {
    render(<Harness />)
    const key = screen.getByRole('list', { name: 'Key' })
    expect(within(key).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Drive', 'Interview', 'Job deadline', 'Offer deadline'])
  })

  it('caps the dots at three and counts the rest', () => {
    const many = Array.from({ length: 5 }, (_, i) => ({ type: 'INTERVIEW', title: `I${i}`, start: local(2026, 11, 18, 9 + i) }))
    render(<Harness list={many} />)
    const c = cell(11, 18, 5)
    expect(c).toHaveTextContent('+2')
    expect(c.querySelectorAll('.rounded-full.h-1\\.5')).toHaveLength(3)
  })

  it('marks the selected day and lets the user pick another', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    expect(cell(11, 12, 1)).toHaveAttribute('aria-selected', 'true')
    await user.click(cell(11, 5, 3))
    expect(screen.getByTestId('sel')).toHaveTextContent('2026-11-05')
    expect(cell(11, 5, 3)).toHaveAttribute('aria-selected', 'true')
    expect(cell(11, 12, 1)).toHaveAttribute('aria-selected', 'false')
  })

  it('navigates between months', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    expect(screen.getByRole('heading', { name: /December 2026/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Previous month' }))
    await user.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(screen.getByRole('heading', { name: /October 2026/ })).toBeInTheDocument()
  })

  it('"Today" returns to the current month and selects today', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 3, 12))
    const user = userEvent.setup({ advanceTimers: () => {} })
    render(<Harness initial={new Date(2027, 2, 1)} />)
    expect(screen.getByRole('heading', { name: /March 2027/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Today' }))
    expect(screen.getByRole('heading', { name: /November 2026/ })).toBeInTheDocument()
    expect(screen.getByTestId('sel')).toHaveTextContent('2026-11-03')
  })

  it('renders an empty month without errors', () => {
    render(<Harness list={[]} />)
    expect(screen.getAllByRole('gridcell')).toHaveLength(42)
    expect(screen.getAllByRole('gridcell').every((c) => /, 0 events$/.test(c.getAttribute('aria-label')))).toBe(true)
  })
})

describe('eventType', () => {
  it('falls back gracefully for an unknown type', () => {
    expect(eventType('DRIVE').label).toBe('Drive')
    expect(eventType('SOMETHING_NEW').label).toBe('Event')
  })
})
