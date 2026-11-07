import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import Avatar from './Avatar'
import ProgressRing from './ProgressRing'
import StatCard from './StatCard'
import { DonutChart, SimpleBarChart } from './Charts'
import { CardSkeleton, TableSkeleton } from './Skeleton'

describe('Avatar', () => {
  it('shows up to two initials, upper-cased', () => {
    const { container } = render(<Avatar name="asha rao kumar" />)
    expect(container).toHaveTextContent('AR')
  })
  it('falls back for empty names', () => {
    const { container } = render(<Avatar name="   " />)
    expect(container).toHaveTextContent('?')
  })
  it('gives the same name the same colours every time', () => {
    const a = render(<Avatar name="Globex" />).container.firstChild.style.backgroundImage
    const b = render(<Avatar name="Globex" />).container.firstChild.style.backgroundImage
    expect(a).toBe(b)
  })
  it('is hidden from assistive tech (decorative)', () => {
    const { container } = render(<Avatar name="Acme" />)
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true')
  })
})

describe('ProgressRing', () => {
  it('exposes the value as a progressbar', () => {
    render(<ProgressRing value={55} label="Profile" />)
    expect(screen.getByRole('progressbar', { name: 'Profile' })).toHaveAttribute('aria-valuenow', '55')
    expect(screen.getByText('55')).toBeInTheDocument()
  })
  it('clamps values outside 0-100', () => {
    const { rerender } = render(<ProgressRing value={400} />)
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
    rerender(<ProgressRing value={-3} />)
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
  })
})

describe('StatCard', () => {
  it('shows label, value and hint', () => {
    render(<StatCard label="Applications" value={12} hint="this week" />)
    expect(screen.getByText('Applications')).toBeInTheDocument()
    expect(screen.getByText('12')).toBeInTheDocument()
    expect(screen.getByText('this week')).toBeInTheDocument()
  })
})

describe('Charts', () => {
  it('donut shows an empty state when every value is zero', () => {
    render(<DonutChart ariaLabel="Companies" data={[{ name: 'A', value: 0, color: '#000' }]} />)
    expect(screen.getByText('No data yet')).toBeInTheDocument()
  })
  it('bar chart shows an empty state when every value is zero', () => {
    render(<SimpleBarChart ariaLabel="Stages" data={[{ name: 'A', value: 0 }, { name: 'B', value: 0 }]} />)
    expect(screen.getByText('No data yet')).toBeInTheDocument()
  })
  it('charts with data are labelled for screen readers', () => {
    render(<SimpleBarChart ariaLabel="Applications by stage" data={[{ name: 'A', value: 3 }]} />)
    expect(screen.getByRole('img', { name: 'Applications by stage' })).toBeInTheDocument()
  })
})

describe('Skeletons', () => {
  it('are hidden from assistive tech', () => {
    const { container } = render(<><CardSkeleton /><TableSkeleton rows={2} /></>)
    container.querySelectorAll('.skeleton').forEach((el) => expect(el).toHaveAttribute('aria-hidden', 'true'))
    expect(container.querySelectorAll('.skeleton').length).toBeGreaterThan(5)
  })
})
