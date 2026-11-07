import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import useAssistant from './useAssistant'
import { historyKey, MAX_KEPT, MAX_SENT } from '../utils/assistant'

/** A stand-in for assistantService: every chat() call waits until the test finishes it. */
function fake() {
  const calls = []
  const service = {
    status: vi.fn(async () => ({ mode: 'AI', model: 'm', dailyLimit: 100, usedToday: 4 })),
    chat: vi.fn((payload, h) => new Promise((resolve) => { calls.push({ payload, h, finish: resolve }) })),
  }
  const last = () => calls[calls.length - 1]
  return { service, calls, last }
}

const setup = (over = {}) => {
  const f = fake()
  const hook = renderHook((props) => useAssistant({ userId: 7, page: 'resume', service: f.service, ...props }), { initialProps: over })
  return { ...f, hook, get: () => hook.result.current }
}
const saved = (userId = 7) => JSON.parse(localStorage.getItem(historyKey(userId)) || 'null')?.messages
const seed = (n, userId = 7) => {
  const list = Array.from({ length: n }, (_, i) => ({ id: `s${i}`, role: i % 2 === 0 ? 'user' : 'assistant', content: `message ${i}` }))
  localStorage.setItem(historyKey(userId), JSON.stringify({ v: 1, messages: list }))
  return list
}

beforeEach(() => localStorage.clear())

describe('useAssistant', () => {
  it('streams deltas into ONE assistant message and finishes cleanly', async () => {
    const { get, last } = setup()
    await act(async () => { get().send('  What is the STAR method?  ') })
    expect(get().streaming).toBe(true)
    expect(get().messages.map((m) => m.role)).toEqual(['user', 'assistant'])
    expect(get().messages[1]).toMatchObject({ content: '', streaming: true })
    expect(last().payload).toEqual({ messages: [{ role: 'user', content: 'What is the STAR method?' }], page: 'resume', includeProfile: true })

    act(() => { last().h.onMeta({ mode: 'AI', model: 'm' }); last().h.onDelta('Situation, ') })
    act(() => { last().h.onDelta('Task, '); last().h.onDelta('Action, Result.') })
    expect(get().messages).toHaveLength(2)
    expect(get().messages[1].content).toBe('Situation, Task, Action, Result.')
    expect(get().mode).toBe('AI')

    await act(async () => { last().h.onDone({ stopReason: 'end_turn', mode: 'AI' }); last().finish() })
    expect(get().streaming).toBe(false)
    expect(get().messages[1]).toMatchObject({ content: 'Situation, Task, Action, Result.', streaming: false, stopReason: 'end_turn' })
    expect(get().canRetry).toBe(false)
  })

  it('refuses a second question while one is streaming', async () => {
    const { get, service } = setup()
    await act(async () => { get().send('one') })
    let accepted
    await act(async () => { accepted = get().send('two') })
    expect(accepted).toBe(false)
    expect(service.chat).toHaveBeenCalledTimes(1)
  })

  it('stop() aborts the request and keeps the partial text', async () => {
    const { get, last } = setup()
    await act(async () => { get().send('Explain recursion') })
    const { signal } = last().h
    act(() => { last().h.onDelta('Recursion is when') })
    await act(async () => { get().stop(); last().finish() })
    expect(signal.aborted).toBe(true)
    expect(get().streaming).toBe(false)
    expect(get().messages[1]).toMatchObject({ content: 'Recursion is when', streaming: false, stopped: true })
    // late fragments from the cancelled request are ignored
    act(() => { last().h.onDelta(' more') })
    expect(get().messages[1].content).toBe('Recursion is when')
    expect(saved().map((m) => m.role)).toEqual(['user', 'assistant'])
  })

  it('stop() before any text leaves no empty answer behind', async () => {
    const { get, last } = setup()
    await act(async () => { get().send('hello') })
    await act(async () => { get().stop(); last().finish() })
    expect(get().messages.map((m) => m.role)).toEqual(['user'])
    expect(get().streaming).toBe(false)
  })

  it('shows an error, keeps the partial text, and retry() asks the same question again', async () => {
    const { get, last, calls } = setup()
    await act(async () => { get().send('Why is the sky blue?') })
    act(() => { last().h.onDelta('Because of') })
    await act(async () => { last().h.onError('The AI provider is unreachable.'); last().finish() })
    expect(get().messages[1]).toMatchObject({ content: 'Because of', error: 'The AI provider is unreachable.', streaming: false })
    expect(get().canRetry).toBe(true)
    expect(saved().map((m) => m.role)).toEqual(['user']) // the failed turn is not remembered

    await act(async () => { get().retry() })
    expect(calls).toHaveLength(2)
    expect(calls[1].payload.messages).toEqual([{ role: 'user', content: 'Why is the sky blue?' }])
    expect(get().messages).toHaveLength(2) // the failed answer was replaced, not stacked
    expect(get().messages[1]).toMatchObject({ content: '', streaming: true })
    act(() => { calls[1].h.onDelta('Rayleigh scattering.') })
    await act(async () => { calls[1].h.onDone({ stopReason: 'end_turn' }); calls[1].finish() })
    expect(get().messages[1]).toMatchObject({ content: 'Rayleigh scattering.', streaming: false })
    expect(get().messages[1].error).toBeUndefined()
    expect(get().canRetry).toBe(false)
  })

  it('passes a rate-limit message through as the error', async () => {
    const { get, last } = setup()
    await act(async () => { get().send('hi') })
    await act(async () => { last().h.onError('Too many messages. Try again in 34 seconds.'); last().finish() })
    expect(get().messages[1].error).toBe('Too many messages. Try again in 34 seconds.')
  })

  it('does not get stuck when the request ends without done or error', async () => {
    const { get, last } = setup()
    await act(async () => { get().send('hi') })
    await act(async () => { last().finish() })
    expect(get().streaming).toBe(false)
    expect(get().messages[1].streaming).toBe(false)
  })

  it('validates what was typed: empty and over-long messages are not sent', async () => {
    const { get, service } = setup()
    let ok
    await act(async () => { ok = get().send('   \n  ') })
    expect(ok).toBe(false)
    expect(get().notice).toMatch(/Type a question/)
    await act(async () => { ok = get().send('x'.repeat(4001)) })
    expect(ok).toBe(false)
    expect(get().notice).toMatch(/at most 4,000/)
    expect(service.chat).not.toHaveBeenCalled()
    act(() => get().clearNotice())
    expect(get().notice).toBeNull()
  })

  it('strips control characters from what is sent', async () => {
    const { get, last } = setup()
    await act(async () => { get().send('hel\u0000lo\u0007 there\r\nline two') })
    expect(last().payload.messages[0].content).toBe('hello there\nline two')
  })

  it('remembers the conversation per user in localStorage and restores it', async () => {
    const a = setup()
    await act(async () => { a.get().send('Q1') })
    act(() => a.last().h.onDelta('A1'))
    await act(async () => { a.last().h.onDone({}); a.last().finish() })
    expect(saved()).toEqual([expect.objectContaining({ role: 'user', content: 'Q1' }), expect.objectContaining({ role: 'assistant', content: 'A1' })])
    a.hook.unmount()

    const again = setup()
    expect(again.get().messages.map((m) => m.content)).toEqual(['Q1', 'A1'])
    const other = setup({ userId: 8 })
    expect(other.get().messages).toEqual([])
  })

  it('switches conversation when another user signs in', async () => {
    seed(2, 7)
    localStorage.setItem(historyKey(9), JSON.stringify({ v: 1, messages: [{ id: 'x', role: 'user', content: 'nine' }] }))
    const { hook, get } = setup()
    expect(get().messages).toHaveLength(2)
    hook.rerender({ userId: 9 })
    expect(get().messages.map((m) => m.content)).toEqual(['nine'])
  })

  it('keeps at most 40 messages, starting with a student message', async () => {
    seed(MAX_KEPT + 11) // 51 stored
    const { get, last } = setup()
    expect(get().messages.length).toBeLessThanOrEqual(MAX_KEPT)
    expect(get().messages[0].role).toBe('user')
    // saving trims too
    await act(async () => { get().send('one more') })
    await act(async () => { last().h.onDelta('ok'); last().h.onDone({}); last().finish() })
    const stored = saved()
    expect(stored.length).toBeLessThanOrEqual(MAX_KEPT)
    expect(stored[0].role).toBe('user')
    expect(stored[stored.length - 1].content).toBe('ok')
  })

  it('survives corrupt or blocked storage', async () => {
    localStorage.setItem(historyKey(7), '{not json')
    const { get, last } = setup()
    expect(get().messages).toEqual([])
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    await act(async () => { get().send('hi') })
    await act(async () => { last().h.onDelta('yo'); last().h.onDone({}); last().finish() })
    expect(get().messages[1].content).toBe('yo')
    set.mockRestore()
  })

  it('sends only the last 20 messages, alternating, starting and ending with the student', async () => {
    seed(30) // user, assistant, user ... ending with an assistant reply
    const { get, last } = setup()
    await act(async () => { get().send('the new question') })
    const sent = last().payload.messages
    expect(sent.length).toBeLessThanOrEqual(MAX_SENT)
    expect(sent[0].role).toBe('user')
    expect(sent[sent.length - 1]).toEqual({ role: 'user', content: 'the new question' })
    sent.forEach((m, i) => { if (i) expect(m.role).not.toBe(sent[i - 1].role) })
  })

  it('keeps roles alternating after a failed turn (the unanswered question gives way to the newer one)', async () => {
    const { get, last, calls } = setup()
    await act(async () => { get().send('first question') })
    await act(async () => { last().h.onError('boom'); last().finish() })
    await act(async () => { get().send('second question') })
    expect(calls[1].payload.messages).toEqual([{ role: 'user', content: 'second question' }])
    expect(get().messages.map((m) => m.role)).toEqual(['user', 'user', 'assistant']) // shown as typed, sent as alternating
  })

  it('remembers the profile switch and sends it', async () => {
    const { get, last } = setup()
    expect(get().includeProfile).toBe(true)
    act(() => get().setIncludeProfile(false))
    expect(get().includeProfile).toBe(false)
    await act(async () => { get().send('hi') })
    expect(last().payload.includeProfile).toBe(false)
    const again = setup()
    expect(again.get().includeProfile).toBe(false)
  })

  it('reset() clears the conversation and the stored copy, and aborts a running answer', async () => {
    const { get, last } = setup()
    await act(async () => { get().send('hi') })
    const { signal } = last().h
    await act(async () => { last().h.onDone({}); last().finish() })
    await act(async () => { get().send('again') })
    act(() => get().reset())
    expect(get().messages).toEqual([])
    expect(get().streaming).toBe(false)
    expect(localStorage.getItem(historyKey(7))).toBeNull()
    expect(last().h.signal.aborted).toBe(true)
    expect(signal.aborted).toBe(false) // the earlier, finished request was never touched
  })

  it('reads the status and counts the answer against today\'s limit', async () => {
    const { get, last } = setup()
    await act(async () => { await get().refreshStatus() })
    expect(get().mode).toBe('AI')
    expect(get().usage).toEqual({ dailyLimit: 100, usedToday: 4 })
    await act(async () => { get().send('hi') })
    await act(async () => { last().h.onDone({ mode: 'BASIC' }); last().finish() })
    expect(get().usage.usedToday).toBe(5)
    expect(get().mode).toBe('BASIC')
  })

  it('leaves the mode unknown when the status call fails', async () => {
    const f = fake()
    f.service.status.mockRejectedValue(new Error('down'))
    const { result } = renderHook(() => useAssistant({ userId: 1, service: f.service }))
    await act(async () => { await result.current.refreshStatus() })
    expect(result.current.mode).toBeNull()
  })

  it('aborts a running answer when the component unmounts', async () => {
    const { get, last, hook } = setup()
    await act(async () => { get().send('hi') })
    hook.unmount()
    expect(last().h.signal.aborted).toBe(true)
  })
})
