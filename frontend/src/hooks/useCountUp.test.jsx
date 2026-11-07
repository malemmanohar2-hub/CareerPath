import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import useCountUp, { motionAllowed, prefersReducedMotion } from './useCountUp'

describe('useCountUp', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('returns the number at once under test (no animation)', () => {
    expect(motionAllowed()).toBe(false)
    const { result } = renderHook(() => useCountUp(42))
    expect(result.current).toBe(42)
  })

  it('counts up from 0 to the target when animation is on, ending exactly on it', () => {
    const { result } = renderHook(() => useCountUp(100, { enabled: true, duration: 500 }))
    expect(result.current).toBe(0)
    act(() => { vi.advanceTimersByTime(250) })
    expect(result.current).toBeGreaterThan(0)
    expect(result.current).toBeLessThan(100)
    act(() => { vi.advanceTimersByTime(400) })
    expect(result.current).toBe(100)
  })

  it('continues from the current value when the target changes', () => {
    const { result, rerender } = renderHook(({ v }) => useCountUp(v, { enabled: true, duration: 300 }), { initialProps: { v: 10 } })
    act(() => { vi.advanceTimersByTime(400) })
    expect(result.current).toBe(10)
    rerender({ v: 20 })
    act(() => { vi.advanceTimersByTime(400) })
    expect(result.current).toBe(20)
  })

  it('passes non-numeric values straight through', () => {
    const { result } = renderHook(() => useCountUp('n/a', { enabled: true }))
    expect(result.current).toBe('n/a')
  })

  it('does not animate for people who prefer reduced motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    expect(prefersReducedMotion()).toBe(true)
    expect(motionAllowed()).toBe(false)
  })
})
