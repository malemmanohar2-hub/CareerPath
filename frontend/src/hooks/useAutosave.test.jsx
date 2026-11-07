import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import useAutosave, { AUTOSAVE_MS } from './useAutosave'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

const setup = (save = vi.fn().mockResolvedValue({ saved: true })) => {
  let text = 'a'
  const hook = renderHook(({ rev }) => useAutosave({ rev, getPayload: () => text, save }), { initialProps: { rev: 0 } })
  return { hook, save, edit: (t, rev) => { text = t; hook.rerender({ rev }) }, state: () => hook.result.current }
}
const tick = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

describe('useAutosave', () => {
  it('does nothing until something is edited', async () => {
    const { save, state } = setup()
    await tick(5000)
    expect(save).not.toHaveBeenCalled()
    expect(state().status).toBe('idle')
  })

  it('waits 1.2 s after the last edit, then saves the latest content once', async () => {
    const { save, edit, state } = setup()
    edit('b', 1)
    expect(state().status).toBe('dirty')
    await tick(AUTOSAVE_MS - 200)
    edit('bc', 2) // typing again restarts the wait
    await tick(AUTOSAVE_MS - 200)
    expect(save).not.toHaveBeenCalled()
    await tick(300)
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith('bc')
    expect(state().status).toBe('saved')
    expect(state().savedAt).toBeInstanceOf(Date)
  })

  it('shows "saving" while the request runs', async () => {
    let finish
    const { edit, state } = setup(vi.fn(() => new Promise((r) => { finish = r })))
    edit('b', 1)
    await tick(AUTOSAVE_MS)
    expect(state().status).toBe('saving')
    await act(async () => { finish({}) })
    expect(state().status).toBe('saved')
  })

  it('reports a failure and retries on demand', async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({})
    const { edit, state } = setup(save)
    edit('b', 1)
    await tick(AUTOSAVE_MS)
    expect(state().status).toBe('error')
    expect(state().dirty).toBe(true)
    let ok
    await act(async () => { ok = await state().retry() })
    expect(ok).toBe(true)
    expect(save).toHaveBeenCalledTimes(2)
    expect(state().status).toBe('saved')
  })

  it('flush() saves at once and resolves true; with nothing to save it does not call the server', async () => {
    const { edit, state, save } = setup()
    let ok
    await act(async () => { ok = await state().flush() })
    expect(ok).toBe(true)
    expect(save).not.toHaveBeenCalled()
    edit('b', 1)
    await act(async () => { ok = await state().flush() })
    expect(ok).toBe(true)
    expect(save).toHaveBeenCalledTimes(1)
    await tick(AUTOSAVE_MS * 2)
    expect(save).toHaveBeenCalledTimes(1) // the pending timer did not save a second time
  })

  it('flush() resolves false when saving fails', async () => {
    const { edit, state } = setup(vi.fn().mockRejectedValue(new Error('x')))
    edit('b', 1)
    let ok
    await act(async () => { ok = await state().flush() })
    expect(ok).toBe(false)
  })

  it('never overlaps saves: an edit during a save is saved right after it', async () => {
    const finishes = []
    const save = vi.fn(() => new Promise((r) => finishes.push(r)))
    const { edit, state } = setup(save)
    edit('b', 1)
    await tick(AUTOSAVE_MS)
    expect(save).toHaveBeenCalledTimes(1)
    edit('bb', 2)
    await tick(AUTOSAVE_MS * 2)
    expect(save).toHaveBeenCalledTimes(1) // still waiting for the first
    await act(async () => { finishes[0]({}) })
    await tick(10)
    expect(save).toHaveBeenCalledTimes(2)
    expect(save).toHaveBeenLastCalledWith('bb')
    await act(async () => { finishes[1]({}) })
    expect(state().status).toBe('saved')
  })

  it('sends a last save when unmounted with unsaved edits, but not otherwise', async () => {
    const a = setup()
    a.edit('b', 1)
    a.hook.unmount()
    expect(a.save).toHaveBeenCalledWith('b')

    const b = setup()
    b.edit('c', 1)
    await tick(AUTOSAVE_MS)
    b.save.mockClear()
    b.hook.unmount()
    expect(b.save).not.toHaveBeenCalled()
  })

  it('does nothing while disabled', async () => {
    const save = vi.fn().mockResolvedValue({})
    const { rerender } = renderHook(({ rev }) => useAutosave({ rev, getPayload: () => 'x', save, enabled: false }), { initialProps: { rev: 0 } })
    rerender({ rev: 1 })
    await tick(5000)
    expect(save).not.toHaveBeenCalled()
  })
})
