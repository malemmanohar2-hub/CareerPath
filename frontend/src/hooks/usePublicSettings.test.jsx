import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import usePublicSettings, { resetPublicSettings } from './usePublicSettings'

const h = vi.hoisted(() => ({ calls: 0, fail: false, value: { banner: 'Hello', institutionName: 'Demo College' } }))
vi.mock('../services/phase9Service', () => ({
  settingsService: { publicSettings: async () => { h.calls += 1; if (h.fail) throw new Error('offline'); return h.value } },
}))

describe('usePublicSettings', () => {
  beforeEach(() => { resetPublicSettings(); h.calls = 0; h.fail = false })

  it('loads the settings and reports loading until they arrive', async () => {
    const { result } = renderHook(() => usePublicSettings())
    expect(result.current).toEqual({ settings: null, loading: true })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.settings).toEqual(h.value)
  })

  it('makes a single request however many components use it, now or later', async () => {
    const a = renderHook(() => usePublicSettings())
    const b = renderHook(() => usePublicSettings())
    await waitFor(() => expect(a.result.current.loading).toBe(false))
    await waitFor(() => expect(b.result.current.loading).toBe(false))
    const c = renderHook(() => usePublicSettings())
    expect(c.result.current).toEqual({ settings: h.value, loading: false }) // served from the cache, synchronously
    expect(h.calls).toBe(1)
  })

  it('tolerates a failing request: no settings, no throw, and the next mount may retry', async () => {
    h.fail = true
    const first = renderHook(() => usePublicSettings())
    await waitFor(() => expect(first.result.current.loading).toBe(false))
    expect(first.result.current.settings).toBeNull()

    h.fail = false
    const second = renderHook(() => usePublicSettings())
    await waitFor(() => expect(second.result.current.settings).toEqual(h.value))
    expect(h.calls).toBe(2)
  })
})
