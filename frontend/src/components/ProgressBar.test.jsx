import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ProgressBar from './ProgressBar'

describe('ProgressBar', () => {
  it('exposes the value to assistive tech', () => {
    render(<ProgressBar value={45} label="Profile completion" />)
    const bar = screen.getByRole('progressbar', { name: 'Profile completion' })
    expect(bar).toHaveAttribute('aria-valuenow', '45')
    expect(screen.getByText('45%')).toBeInTheDocument()
  })
  it('clamps out-of-range values', () => {
    render(<ProgressBar value={250} label="Over" />)
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
  })
  it('clamps negatives to 0', () => {
    render(<ProgressBar value={-5} label="Under" />)
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
  })
})
