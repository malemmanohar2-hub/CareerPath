import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import MockInterviewCta from './MockInterviewCta'
import Sparkline from './Sparkline'
import ScoreRing from '../ScoreRing'

describe('MockInterviewCta', () => {
  it('links the dashboard to the coach', () => {
    render(<MemoryRouter><MockInterviewCta /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: 'Mock interview coach' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Start a mock interview/ })).toHaveAttribute('href', '/student/mock-interview')
  })
})

describe('Sparkline', () => {
  it('is an image with a text alternative listing the scores', () => {
    render(<Sparkline scores={[50, 62, 71]} />)
    const img = screen.getByRole('img', { name: /50, 62, 71/ })
    expect(img.querySelectorAll('polyline')).toHaveLength(1)
    expect(img.querySelectorAll('circle')).toHaveLength(3)
  })

  it('draws a single score as a dot and nothing for no scores', () => {
    const { container, rerender } = render(<Sparkline scores={[64]} />)
    expect(container.querySelectorAll('polyline')).toHaveLength(0)
    expect(screen.getByRole('img', { name: /scoring 64 out of 100/ })).toBeInTheDocument()
    rerender(<Sparkline scores={[]} />)
    expect(container.querySelector('svg')).toBeNull()
  })
})

describe('ScoreRing with a different scale', () => {
  it('shows a score out of ten and reports it that way to assistive technology', () => {
    render(<ScoreRing value={7} max={10} unit="/10" label="Answer score" />)
    const ring = screen.getByRole('progressbar', { name: 'Answer score' })
    expect(ring).toHaveAttribute('aria-valuenow', '7')
    expect(ring).toHaveAttribute('aria-valuemax', '10')
    expect(ring).toHaveTextContent('7/10')
  })

  it('still defaults to a percentage', () => {
    render(<ScoreRing value={68} label="Overall" />)
    const ring = screen.getByRole('progressbar', { name: 'Overall' })
    expect(ring).toHaveAttribute('aria-valuenow', '68')
    expect(ring).toHaveAttribute('aria-valuemax', '100')
    expect(ring).toHaveTextContent('68%')
  })
})
