import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import useResetOnChange from './useResetOnChange'

const toValues = (r) => ({ name: r.name })

describe('useResetOnChange', () => {
  it('does not reset on mount, because the form already starts with these values', () => {
    const reset = vi.fn()
    renderHook(() => useResetOnChange({ name: 'a' }, reset, toValues))
    expect(reset).not.toHaveBeenCalled()
  })

  it('does not reset when the same record is passed again', () => {
    const reset = vi.fn()
    const record = { name: 'a' }
    const { rerender } = renderHook(({ r }) => useResetOnChange(r, reset, toValues), { initialProps: { r: record } })
    rerender({ r: record })
    expect(reset).not.toHaveBeenCalled()
  })

  it('resets with the converted values when a different record arrives', () => {
    const reset = vi.fn()
    const { rerender } = renderHook(({ r }) => useResetOnChange(r, reset, toValues), { initialProps: { r: { name: 'a' } } })
    rerender({ r: { name: 'b' } })
    expect(reset).toHaveBeenCalledTimes(1)
    expect(reset).toHaveBeenCalledWith({ name: 'b' })
  })

  it('ignores an empty record', () => {
    const reset = vi.fn()
    const { rerender } = renderHook(({ r }) => useResetOnChange(r, reset, toValues), { initialProps: { r: { name: 'a' } } })
    rerender({ r: null })
    expect(reset).not.toHaveBeenCalled()
  })
})
