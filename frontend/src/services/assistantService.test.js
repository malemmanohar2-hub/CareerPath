import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ refresh: vi.fn(), get: vi.fn() }))
vi.mock('./api', () => ({ default: { get: h.get }, refreshSession: h.refresh }))

import { assistantService, CHAT_URL, MESSAGES, xsrfToken } from './assistantService'

const enc = new TextEncoder()
const sse = (...frames) => frames.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('')
const streamRes = (text, status = 200) => new Response(new ReadableStream({
  start(c) {
    // two awkward chunks: cut in the middle of a frame
    const bytes = enc.encode(text)
    const mid = Math.floor(bytes.length / 2)
    c.enqueue(bytes.slice(0, mid)); c.enqueue(bytes.slice(mid)); c.close()
  },
}), { status, headers: { 'Content-Type': 'text/event-stream' } })
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const payload = { messages: [{ role: 'user', content: 'hi' }], page: 'dashboard', includeProfile: true }
const handlers = () => ({ onMeta: vi.fn(), onDelta: vi.fn(), onDone: vi.fn(), onError: vi.fn() })

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn())
  h.refresh.mockReset(); h.get.mockReset()
  document.cookie = 'XSRF-TOKEN=tok%2B123; path=/'
})
afterEach(() => {
  vi.unstubAllGlobals()
  document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'
})

describe('assistantService.status', () => {
  it('reads the status endpoint', async () => {
    h.get.mockResolvedValue({ data: { mode: 'AI', model: 'm', dailyLimit: 100, usedToday: 4 } })
    expect(await assistantService.status()).toEqual({ mode: 'AI', model: 'm', dailyLimit: 100, usedToday: 4 })
    expect(h.get).toHaveBeenCalledWith('/students/assistant/status')
  })
})

describe('assistantService.chat', () => {
  it('posts with credentials and the XSRF header, and streams meta, deltas and done', async () => {
    fetch.mockResolvedValue(streamRes(sse(['meta', { mode: 'AI', model: 'x' }], ['delta', { text: 'Hel' }], ['delta', { text: 'lo' }], ['done', { stopReason: 'end_turn', mode: 'AI' }])))
    const hd = handlers()
    await assistantService.chat(payload, hd)
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe(CHAT_URL)
    expect(init).toMatchObject({ method: 'POST', credentials: 'include' })
    expect(init.headers['X-XSRF-TOKEN']).toBe('tok+123')
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(JSON.parse(init.body)).toEqual(payload)
    expect(hd.onMeta).toHaveBeenCalledWith({ mode: 'AI', model: 'x' })
    expect(hd.onDelta.mock.calls.map((c) => c[0])).toEqual(['Hel', 'lo'])
    expect(hd.onDone).toHaveBeenCalledWith({ stopReason: 'end_turn', mode: 'AI' })
    expect(hd.onError).not.toHaveBeenCalled()
  })

  it('reports an error event as the terminal error, after any partial text', async () => {
    fetch.mockResolvedValue(streamRes(sse(['meta', { mode: 'AI' }], ['delta', { text: 'Par' }], ['error', { message: 'The AI provider is unreachable.' }], ['delta', { text: 'ignored' }])))
    const hd = handlers()
    await assistantService.chat(payload, hd)
    expect(hd.onDelta).toHaveBeenCalledTimes(1)
    expect(hd.onError).toHaveBeenCalledWith('The AI provider is unreachable.')
    expect(hd.onDone).not.toHaveBeenCalled()
  })

  it('reports a stream that ends without done or error', async () => {
    fetch.mockResolvedValue(streamRes(sse(['meta', { mode: 'AI' }], ['delta', { text: 'Half' }])))
    const hd = handlers()
    await assistantService.chat(payload, hd)
    expect(hd.onError).toHaveBeenCalledWith(MESSAGES.interrupted)
  })

  it('passes a 429 rate-limit message from the ApiError through untouched', async () => {
    fetch.mockResolvedValue(json(429, { status: 429, message: 'Too many questions. Try again in 34 seconds.' }))
    const hd = handlers()
    await assistantService.chat(payload, hd)
    expect(hd.onError).toHaveBeenCalledWith('Too many questions. Try again in 34 seconds.')
  })

  it('shows the field message for a generic 400 and falls back per status without a body', async () => {
    fetch.mockResolvedValueOnce(json(400, { message: 'Validation failed', fieldErrors: [{ field: 'messages', message: 'At most 20 messages' }] }))
    let hd = handlers()
    await assistantService.chat(payload, hd)
    expect(hd.onError).toHaveBeenCalledWith('At most 20 messages')

    fetch.mockResolvedValueOnce(new Response('<html>', { status: 502 }))
    hd = handlers()
    await assistantService.chat(payload, hd)
    expect(hd.onError).toHaveBeenCalledWith(MESSAGES.server)

    fetch.mockResolvedValueOnce(new Response('', { status: 429 }))
    hd = handlers()
    await assistantService.chat(payload, hd)
    expect(hd.onError).toHaveBeenCalledWith(MESSAGES.rate)
  })

  it('refreshes the session once on a 401 and retries', async () => {
    h.refresh.mockResolvedValue(true)
    fetch.mockResolvedValueOnce(json(401, { message: 'Unauthorized' })).mockResolvedValueOnce(streamRes(sse(['done', { stopReason: 'basic', mode: 'BASIC' }])))
    const hd = handlers()
    await assistantService.chat(payload, hd)
    expect(h.refresh).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(hd.onDone).toHaveBeenCalled()
  })

  it('says the session expired when the refresh fails, without a second request', async () => {
    h.refresh.mockResolvedValue(false)
    fetch.mockResolvedValue(json(401, { message: 'Unauthorized' }))
    const hd = handlers()
    await assistantService.chat(payload, hd)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(hd.onError).toHaveBeenCalledWith(MESSAGES.expired)
  })

  it('does not loop when the retry is a 401 again', async () => {
    h.refresh.mockResolvedValue(true)
    fetch.mockResolvedValue(json(401, {}))
    const hd = handlers()
    await assistantService.chat(payload, hd)
    expect(h.refresh).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(hd.onError).toHaveBeenCalledWith(MESSAGES.expired)
  })

  it('reports a network failure, and an offline browser separately', async () => {
    fetch.mockRejectedValue(new TypeError('Failed to fetch'))
    let hd = handlers()
    await assistantService.chat(payload, hd)
    expect(hd.onError).toHaveBeenCalledWith(MESSAGES.network)

    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
    try {
      hd = handlers()
      await assistantService.chat(payload, hd)
      expect(hd.onError).toHaveBeenCalledWith(MESSAGES.offline)
    } finally {
      delete navigator.onLine
    }
  })

  it('stays silent when the caller aborts', async () => {
    const ctl = new AbortController()
    fetch.mockImplementation((_u, init) => new Promise((_res, rej) => {
      init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })))
    }))
    const hd = handlers()
    const run = assistantService.chat(payload, { ...hd, signal: ctl.signal })
    ctl.abort()
    await run
    expect(hd.onError).not.toHaveBeenCalled()
    expect(hd.onDone).not.toHaveBeenCalled()
  })

  it('works with a response that has no readable body', async () => {
    const res = { ok: true, status: 200, body: null, text: async () => sse(['delta', { text: 'x' }], ['done', { stopReason: 'basic' }]) }
    fetch.mockResolvedValue(res)
    const hd = handlers()
    await assistantService.chat(payload, hd)
    expect(hd.onDelta).toHaveBeenCalledWith('x')
    expect(hd.onDone).toHaveBeenCalled()
  })
})

describe('xsrfToken', () => {
  it('is empty without the cookie', () => {
    document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'
    expect(xsrfToken()).toBe('')
  })
})
