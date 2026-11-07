import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import InterviewCalendar from './InterviewCalendar'

const at = (d, h = 10) => new Date(2026, 10, d, h, 0).toISOString()
const interviews = [
  { id: 1, status: 'SCHEDULED', scheduledStart: at(5) },
  { id: 2, status: 'COMPLETED', scheduledStart: at(5, 14) },
  { id: 3, status: 'CANCELLED', scheduledStart: at(12) },
]

function Harness({ list = interviews }) {
  const [month, setMonth] = useState(new Date(2026, 10, 1))
  const [selected, setSelected] = useState('2026-11-12')
  return (<><InterviewCalendar interviews={list} month={month} onMonthChange={setMonth} selected={selected} onSelect={setSelected} /><output data-testid="sel">{selected}</output></>)
}

describe('InterviewCalendar', () => {
  it('shows the month name and weekday headers', () => {
    render(<Harness />)
    expect(screen.getByRole('heading', { name: /November 2026/ })).toBeInTheDocument()
    expect(screen.getByText('Mon')).toBeInTheDocument()
    expect(screen.getByText('Sun')).toBeInTheDocument()
  })

  it('announces how many interviews each day has', () => {
    render(<Harness />)
    expect(screen.getByRole('gridcell', { name: /5 November, 2 interviews/ })).toBeInTheDocument()
    expect(screen.getByRole('gridcell', { name: /12 November, 1 interview$/ })).toBeInTheDocument()
    expect(screen.getByRole('gridcell', { name: /20 November, 0 interviews/ })).toBeInTheDocument()
  })

  it('marks the selected day and lets the user pick another', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    expect(screen.getByRole('gridcell', { name: /12 November/ })).toHaveAttribute('aria-selected', 'true')
    await user.click(screen.getByRole('gridcell', { name: /(?<!\d)5 November/ }))
    expect(screen.getByTestId('sel')).toHaveTextContent('2026-11-05')
    expect(screen.getByRole('gridcell', { name: /(?<!\d)5 November/ })).toHaveAttribute('aria-selected', 'true')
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

  it('"Today" jumps back to the current month and selects today', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Today' }))
    const now = new Date()
    const key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    expect(screen.getByTestId('sel')).toHaveTextContent(key)
  })

  it('renders an empty month without errors', () => {
    render(<Harness list={[]} />)
    expect(screen.getAllByRole('gridcell')).toHaveLength(42)
  })
})
