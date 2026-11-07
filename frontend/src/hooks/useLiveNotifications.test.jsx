import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import useLiveNotifications, { backoffDelay } from './useLiveNotifications'

class FakeSource {
  static all = []
  constructor(url, opts) {
    this.url = url
    this.opts = opts
    this.listeners = {}
    this.closed = false
    FakeSource.all.push(this)
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn) }
  close() { this.closed = true }
  emit(type, data) { (this.listeners[type] || []).forEach((fn) => fn({ data: typeof data === 'string' ? data : JSON.stringify(data) })) }
  fail() { this.onerror?.(new Event('error')) }
}

describe('backoffDelay', () => {
  it('doubles from 1 s and stops at 30 s', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 10].map(backoffDelay)).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000])
  })
})

describe('useLiveNotifications', () => {
  beforeEach(() => { FakeSource.all = []; vi.useFakeTimers(); globalThis.EventSource = FakeSource })
  afterEach(() => { vi.useRealTimers(); delete globalThis.EventSource })

  it('opens one credentialed connection to the stream', () => {
    renderHook(() => useLiveNotifications())
    expect(FakeSource.all).toHaveLength(1)
    expect(FakeSource.all[0].url).toBe('/api/notifications/stream')
    expect(FakeSource.all[0].opts).toEqual({ withCredentials: true })
  })

  it('becomes connected with the unread count on `ready`', () => {
    const { result } = renderHook(() => useLiveNotifications())
    expect(result.current.connected).toBe(false)
    act(() => FakeSource.all[0].emit('ready', { unread: 3 }))
    expect(result.current).toMatchObject({ connected: true, unread: 3 })
  })

  it('exposes the latest notification and calls the listener', () => {
    const seen = vi.fn()
    const { result } = renderHook(() => useLiveNotifications({ onNotification: seen }))
    const n = { id: 12, type: 'EXAM_ASSIGNED', title: 'New exam', message: 'm', link: '/student/exams', read: false }
    act(() => FakeSource.all[0].emit('ready', { unread: 0 }))
    act(() => FakeSource.all[0].emit('notification', n))
    expect(result.current.latest).toEqual(n)
    expect(seen).toHaveBeenCalledWith(n)
  })

  it('follows `unread` pushes and ignores malformed data', () => {
    const { result } = renderHook(() => useLiveNotifications())
    act(() => FakeSource.all[0].emit('ready', { unread: 1 }))
    act(() => FakeSource.all[0].emit('unread', { count: 4 }))
    expect(result.current.unread).toBe(4)
    act(() => FakeSource.all[0].emit('unread', 'not json'))
    act(() => FakeSource.all[0].emit('notification', '{oops'))
    expect(result.current.unread).toBe(4)
    expect(result.current.latest).toBeNull()
  })

  it('setUnread lowers the count immediately but never below zero', () => {
    const { result } = renderHook(() => useLiveNotifications())
    act(() => FakeSource.all[0].emit('ready', { unread: 1 }))
    act(() => result.current.setUnread((c) => c - 1))
    expect(result.current.unread).toBe(0)
    act(() => result.current.setUnread((c) => c - 1))
    expect(result.current.unread).toBe(0)
  })

  it('reconnects with growing delays while polling is the fallback, and resets after a good connection', () => {
    const { result } = renderHook(() => useLiveNotifications())
    act(() => FakeSource.all[0].emit('ready', { unread: 0 }))
    act(() => FakeSource.all[0].fail())
    expect(result.current.connected).toBe(false)
    expect(FakeSource.all[0].closed).toBe(true)

    act(() => { vi.advanceTimersByTime(999) })
    expect(FakeSource.all).toHaveLength(1)
    act(() => { vi.advanceTimersByTime(1) })
    expect(FakeSource.all).toHaveLength(2)

    act(() => FakeSource.all[1].fail()) // never became ready: next wait is 2 s
    act(() => { vi.advanceTimersByTime(1999) })
    expect(FakeSource.all).toHaveLength(2)
    act(() => { vi.advanceTimersByTime(1) })
    expect(FakeSource.all).toHaveLength(3)

    act(() => FakeSource.all[2].emit('ready', { unread: 5 }))
    expect(result.current).toMatchObject({ connected: true, unread: 5 })
    act(() => FakeSource.all[2].fail())
    act(() => { vi.advanceTimersByTime(1000) }) // back to 1 s after a successful connection
    expect(FakeSource.all).toHaveLength(4)
  })

  it('closes the stream and stops reconnecting on unmount', () => {
    const { unmount } = renderHook(() => useLiveNotifications())
    act(() => FakeSource.all[0].fail())
    unmount()
    act(() => { vi.advanceTimersByTime(60000) })
    expect(FakeSource.all).toHaveLength(1)

    const second = renderHook(() => useLiveNotifications())
    const source = FakeSource.all[1]
    second.unmount()
    expect(source.closed).toBe(true)
  })

  it('does nothing while disabled (signed out)', () => {
    const { result, rerender } = renderHook(({ on }) => useLiveNotifications({ enabled: on }), { initialProps: { on: false } })
    expect(FakeSource.all).toHaveLength(0)
    rerender({ on: true })
    expect(FakeSource.all).toHaveLength(1)
    act(() => FakeSource.all[0].emit('ready', { unread: 2 }))
    expect(result.current.connected).toBe(true)
    rerender({ on: false })
    expect(FakeSource.all[0].closed).toBe(true)
    expect(result.current.connected).toBe(false)
  })

  it('stays quietly disconnected where EventSource does not exist', () => {
    delete globalThis.EventSource
    const { result } = renderHook(() => useLiveNotifications())
    expect(result.current).toMatchObject({ connected: false, unread: null, latest: null })
  })
})
