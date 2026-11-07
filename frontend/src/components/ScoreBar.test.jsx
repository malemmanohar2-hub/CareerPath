import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ScoreBar, { scoreTone } from './ScoreBar'

describe('scoreTone', () => {
  it.each([[100, 'bg-emerald-500'], [75, 'bg-emerald-500'], [74, 'bg-amber-500'], [50, 'bg-amber-500'], [49, 'bg-red-500'], [0, 'bg-red-500'], [null, 'bg-slate-300'], [undefined, 'bg-slate-300']])
  ('%s uses %s', (score, bar) => expect(scoreTone(score).bar).toBe(bar))
})

describe('ScoreBar', () => {
  it('is an accessible meter with the number shown', () => {
    render(<ScoreBar score={82} label="Skills score" />)
    const meter = screen.getByRole('meter', { name: 'Skills score' })
    expect(meter).toHaveAttribute('aria-valuenow', '82')
    expect(meter).toHaveAttribute('aria-valuetext', '82 out of 100')
    expect(screen.getByText('82')).toBeInTheDocument()
  })

  it('says "Not scored" rather than showing an empty bar', () => {
    render(<ScoreBar score={null} label="Assessment" />)
    expect(screen.getByRole('meter', { name: 'Assessment' })).toHaveAttribute('aria-valuetext', 'Not scored')
    expect(screen.getByText('Not scored')).toBeInTheDocument()
  })

  it('shows a dash when compact and not scored', () => {
    render(<ScoreBar score={null} compact />)
    expect(screen.getByText('–')).toBeInTheDocument()
  })

  it('clamps nonsense values into the bar', () => {
    const { container } = render(<ScoreBar score={150} />)
    expect(container.querySelector('[style]').style.width).toBe('100%')
  })
})
