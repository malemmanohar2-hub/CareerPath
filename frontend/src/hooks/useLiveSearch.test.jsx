import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import useLiveSearch from './useLiveSearch'

const deferred = () => { let resolve; let reject; const promise = new Promise((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

const source = (key, search) => ({ key, label: key, search })

describe('useLiveSearch', () => {
  it('does nothing below two characters or while disabled', () => {
    const search = vi.fn().mockResolvedValue([])
    const sources = [source('jobs', search)]
    const { result, rerender } = renderHook(({ q, enabled }) => useLiveSearch(sources, q, { enabled }), { initialProps: { q: 'a', enabled: true } })
    act(() => { vi.advanceTimersByTime(1000) })
    expect(search).not.toHaveBeenCalled()
    expect(result.current.active).toBe(false)
    rerender({ q: 'abc', enabled: false })
    act(() => { vi.advanceTimersByTime(1000) })
    expect(search).not.toHaveBeenCalled()
  })

  it('debounces by 250 ms, shows loading, then the results', async () => {
    const search = vi.fn().mockResolvedValue([{ id: '1', label: 'Backend' }])
    const sources = [source('jobs', search)]
    const { result } = renderHook(() => useLiveSearch(sources, 'back'))
    expect(result.current.groups[0].status).toBe('loading')
    act(() => { vi.advanceTimersByTime(249) })
    expect(search).not.toHaveBeenCalled()
    await act(async () => { vi.advanceTimersByTime(1) })
    expect(search).toHaveBeenCalledWith('back', expect.any(AbortSignal))
    expect(result.current.groups[0]).toMatchObject({ status: 'done', items: [{ id: '1', label: 'Backend' }] })
  })

  it('collapses fast typing into one request for the final text', async () => {
    const search = vi.fn().mockResolvedValue([])
    const sources = [source('jobs', search)]
    const { rerender } = renderHook(({ q }) => useLiveSearch(sources, q), { initialProps: { q: 'ba' } })
    act(() => { vi.advanceTimersByTime(100) })
    rerender({ q: 'bac' })
    act(() => { vi.advanceTimersByTime(100) })
    rerender({ q: 'back' })
    await act(async () => { vi.advanceTimersByTime(300) })
    expect(search).toHaveBeenCalledTimes(1)
    expect(search.mock.calls[0][0]).toBe('back')
  })

  it('aborts the stale request and ignores its late answer', async () => {
    const first = deferred()
    const second = deferred()
    const signals = []
    const search = vi.fn((q, signal) => { signals.push(signal); return q === 'ab' ? first.promise : second.promise })
    const sources = [source('jobs', search)]
    const { result, rerender } = renderHook(({ q }) => useLiveSearch(sources, q), { initialProps: { q: 'ab' } })
    await act(async () => { vi.advanceTimersByTime(250) })
    rerender({ q: 'abc' })
    expect(signals[0].aborted).toBe(true)
    await act(async () => { vi.advanceTimersByTime(250) })
    await act(async () => { second.resolve([{ id: 'new', label: 'New' }]) })
    await act(async () => { first.resolve([{ id: 'old', label: 'Old' }]) })
    expect(result.current.groups[0].items).toEqual([{ id: 'new', label: 'New' }])
  })

  it('marks only the failing source as an error', async () => {
    const sources = [source('jobs', vi.fn().mockRejectedValue(new Error('boom'))), source('companies', vi.fn().mockResolvedValue([{ id: 'c', label: 'Acme' }]))]
    const { result } = renderHook(() => useLiveSearch(sources, 'ac'))
    await act(async () => { vi.advanceTimersByTime(250) })
    expect(result.current.groups.map((g) => g.status)).toEqual(['error', 'done'])
    expect(result.current.groups[1].items).toHaveLength(1)
  })

  it('aborts when it unmounts', async () => {
    let signal
    const sources = [source('jobs', (q, s) => { signal = s; return new Promise(() => {}) })]
    const { unmount } = renderHook(() => useLiveSearch(sources, 'ab'))
    await act(async () => { vi.advanceTimersByTime(250) })
    unmount()
    expect(signal.aborted).toBe(true)
  })
})
