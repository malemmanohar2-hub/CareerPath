import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Confetti, { CONFETTI_MS } from './Confetti'
import ScoreRing from './ScoreRing'

describe('Confetti', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('renders hidden-from-assistive-tech pieces that never block clicks, then reports it is done', () => {
    const onDone = vi.fn()
    const { container } = render(<Confetti onDone={onDone} pieces={20} />)
    const layer = container.querySelector('[data-confetti]')
    expect(layer).toHaveAttribute('aria-hidden', 'true')
    expect(layer.className).toContain('pointer-events-none')
    expect(layer.children).toHaveLength(20)
    act(() => { vi.advanceTimersByTime(CONFETTI_MS - 10) })
    expect(onDone).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(20) })
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('draws nothing for people who prefer reduced motion, but still finishes', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const onDone = vi.fn()
    const { container } = render(<Confetti onDone={onDone} />)
    expect(container.querySelector('[data-confetti]')).toBeNull()
    act(() => { vi.advanceTimersByTime(5) })
    expect(onDone).toHaveBeenCalled()
  })
})

describe('ScoreRing', () => {
  it('exposes the rounded value as a progressbar and clamps out-of-range numbers', () => {
    const { getByRole, rerender } = render(<ScoreRing value={69.6} label="Practice score" caption="score" />)
    expect(getByRole('progressbar', { name: 'Practice score' })).toHaveAttribute('aria-valuenow', '70')
    rerender(<ScoreRing value={140} label="Practice score" />)
    expect(getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
    rerender(<ScoreRing value={-3} label="Practice score" />)
    expect(getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
  })
})
