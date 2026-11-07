import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import usePagedQuery from './usePagedQuery'

const deferred = () => {
  let resolve
  const promise = new Promise((r) => { resolve = r })
  return { promise, resolve }
}

describe('usePagedQuery', () => {
  it('loads data and exposes loading state', async () => {
    const { result } = renderHook(() => usePagedQuery(async (p) => ({ echo: p.q }), { q: 'a' }))
    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.data).toEqual({ echo: 'a' })
  })

  it('ignores a slow response for an older query', async () => {
    const calls = {}
    const fetcher = (p) => { calls[p.q] = deferred(); return calls[p.q].promise }
    const { result, rerender } = renderHook(({ q }) => usePagedQuery(fetcher, { q }), { initialProps: { q: 'old' } })
    rerender({ q: 'new' })
    await waitFor(() => expect(calls.new).toBeDefined())
    await act(async () => { calls.new.resolve({ items: ['new result'] }) })
    await act(async () => { calls.old.resolve({ items: ['stale result'] }) }) // arrives late
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.data).toEqual({ items: ['new result'] })
  })

  it('reports errors with a readable message', async () => {
    const { result } = renderHook(() => usePagedQuery(async () => { throw Object.assign(new Error('x'), { response: { status: 500, data: { message: 'Boom' } } }) }, {}))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toBe('Boom')
  })

  it('refetches when the params change by value, not by identity', async () => {
    let count = 0
    const fetcher = async () => { count += 1; return {} }
    const { rerender } = renderHook(({ p }) => usePagedQuery(fetcher, p), { initialProps: { p: { q: 'a' } } })
    await waitFor(() => expect(count).toBe(1))
    rerender({ p: { q: 'a' } }) // new object, same value
    await new Promise((r) => setTimeout(r, 30))
    expect(count).toBe(1)
    rerender({ p: { q: 'b' } })
    await waitFor(() => expect(count).toBe(2))
  })
})
