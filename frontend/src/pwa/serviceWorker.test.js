import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

const SOURCE = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8') // vitest runs from the frontend folder
const ORIGIN = 'https://campus.test'

/** Runs public/sw.js against a fake worker scope: a Map-backed CacheStorage, a scripted network and recorded handlers. */
function boot({ online = true, status = 200 } = {}) {
  const handlers = {}
  const store = new Map() // cache name -> Map(url -> Response)
  const keyOf = (req) => (typeof req === 'string' ? new URL(req, ORIGIN).href : req.url)
  const caches = {
    open: async (name) => {
      if (!store.has(name)) store.set(name, new Map())
      const m = store.get(name)
      return {
        addAll: async (urls) => { for (const u of urls) m.set(keyOf(u), new Response(`precached ${u}`)) },
        match: async (req) => m.get(keyOf(req))?.clone(),
        put: async (req, res) => { m.set(keyOf(req), res) },
      }
    },
    keys: async () => [...store.keys()],
    delete: async (name) => store.delete(name),
  }
  const network = { online, status, requested: [] }
  const fetchFn = async (req) => {
    network.requested.push(req.url)
    if (!network.online) throw new TypeError('Failed to fetch')
    const res = new Response(`network ${req.url}`, { status: network.status })
    Object.defineProperty(res, 'type', { value: 'basic' })
    return res
  }
  const scope = {
    addEventListener: (type, fn) => { handlers[type] = fn },
    skipWaiting: vi.fn(() => Promise.resolve()),
    clients: { claim: vi.fn(() => Promise.resolve()) },
    location: { origin: ORIGIN },
  }
  new Function('self', 'caches', 'fetch', 'Response', 'URL', SOURCE)(scope, caches, fetchFn, Response, URL)

  const lifecycle = async (type) => {
    let pending
    await handlers[type]({ waitUntil: (p) => { pending = p } })
    await pending
  }
  /** Fires a fetch event. `handled` says whether the worker answered the request itself. */
  const request = async (path, { method = 'GET', mode = 'cors', origin = ORIGIN } = {}) => {
    const respondWith = vi.fn()
    handlers.fetch({ request: { url: `${origin}${path}`, method, mode }, respondWith })
    if (respondWith.mock.calls.length === 0) return { handled: false }
    const res = await respondWith.mock.calls[0][0]
    return { handled: true, status: res.status, text: await res.clone().text() }
  }
  return { handlers, store, network, scope, lifecycle, request }
}
const cached = (store) => [...store.values()].flatMap((m) => [...m.keys()])

describe('install and activate', () => {
  it('precaches the shell (/ and /offline.html) in a versioned cache and activates immediately', async () => {
    const sw = boot()
    await sw.lifecycle('install')
    const names = [...sw.store.keys()]
    expect(names).toHaveLength(1)
    expect(names[0]).toMatch(/^campushire-shell-v\d+$/)
    expect(cached(sw.store)).toEqual(expect.arrayContaining([`${ORIGIN}/`, `${ORIGIN}/offline.html`]))
    expect(sw.scope.skipWaiting).toHaveBeenCalled()
  })

  it('on activate deletes old caches of this app, keeps the current ones and other apps caches, and claims open tabs', async () => {
    const sw = boot()
    await sw.lifecycle('install')
    const current = [...sw.store.keys()][0]
    await sw.request('/assets/app-123.js') // creates the current asset cache
    sw.store.set('campushire-shell-v0', new Map())
    sw.store.set('campushire-assets-v0', new Map())
    sw.store.set('someone-elses-cache', new Map())
    await sw.lifecycle('activate')
    expect([...sw.store.keys()].sort()).toEqual([current, current.replace('shell', 'assets'), 'someone-elses-cache'].sort())
    expect(sw.scope.clients.claim).toHaveBeenCalled()
  })
})

describe('what it never touches', () => {
  it.each(['/api/auth/me', '/api/notifications/stream', '/api/students/resume/3/file', '/api', '/api/'])('GET %s goes straight to the network, unhandled', async (path) => {
    const sw = boot()
    await sw.lifecycle('install')
    expect((await sw.request(path)).handled).toBe(false)
    expect((await sw.request(path, { mode: 'navigate' })).handled).toBe(false)
  })

  it.each(['POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'])('%s requests are never handled, even for cached paths', async (method) => {
    const sw = boot()
    await sw.lifecycle('install')
    for (const path of ['/api/applications', '/assets/app-1.js', '/offline.html', '/']) {
      expect((await sw.request(path, { method })).handled, `${method} ${path}`).toBe(false)
    }
  })

  it('ignores other origins and ordinary files outside /assets', async () => {
    const sw = boot()
    await sw.lifecycle('install')
    expect((await sw.request('/assets/x.js', { origin: 'https://cdn.example.com' })).handled).toBe(false)
    expect((await sw.request('/favicon.svg')).handled).toBe(false)
    expect((await sw.request('/manifest.webmanifest')).handled).toBe(false)
  })

  it('never writes anything under /api into a cache, and never fetches it itself', async () => {
    const sw = boot()
    await sw.lifecycle('install')
    for (const path of ['/api/auth/me', '/assets/a.js', '/api/students/me', '/student/jobs']) {
      await sw.request(path)
      await sw.request(path, { mode: 'navigate' })
    }
    expect(cached(sw.store).filter((u) => u.includes('/api'))).toEqual([])
    expect(sw.network.requested.filter((u) => u.includes('/api'))).toEqual([])
  })
})

describe('assets: cache first', () => {
  it('fetches a hashed asset once, then serves it from the cache without the network', async () => {
    const sw = boot()
    await sw.lifecycle('install')
    const first = await sw.request('/assets/index-abc123.js')
    expect(first).toMatchObject({ handled: true, text: `network ${ORIGIN}/assets/index-abc123.js` })
    sw.network.online = false
    const second = await sw.request('/assets/index-abc123.js')
    expect(second).toMatchObject({ handled: true, text: `network ${ORIGIN}/assets/index-abc123.js` })
    expect(sw.network.requested).toHaveLength(1)
  })

  it('does not cache a failed asset response', async () => {
    const sw = boot({ status: 404 })
    await sw.lifecycle('install')
    await sw.request('/assets/missing.js')
    expect(cached(sw.store).some((u) => u.includes('/assets/missing.js'))).toBe(false)
  })
})

describe('navigations: network first, offline page as the fallback', () => {
  it('returns the network page when online (always the newest build)', async () => {
    const sw = boot()
    await sw.lifecycle('install')
    const res = await sw.request('/student/jobs', { mode: 'navigate' })
    expect(res).toMatchObject({ handled: true, text: `network ${ORIGIN}/student/jobs` })
  })

  it('returns /offline.html when the network is down', async () => {
    const sw = boot({ online: false })
    await sw.lifecycle('install')
    const res = await sw.request('/student/jobs', { mode: 'navigate' })
    expect(res).toMatchObject({ handled: true, text: 'precached /offline.html' })
  })

  it('serves the offline page script from the cache, so Retry works with no network', async () => {
    const sw = boot({ online: false })
    await sw.lifecycle('install')
    expect(await sw.request('/offline.js')).toMatchObject({ handled: true, text: 'precached /offline.js' })
  })

  it('falls back to a plain 503 if even the offline page is missing', async () => {
    const sw = boot({ online: false })
    const res = await sw.request('/x', { mode: 'navigate' })
    expect(res).toMatchObject({ handled: true, status: 503 })
  })
})

describe('the file itself', () => {
  it('has a versioned cache name and removes old caches', () => {
    expect(SOURCE).toMatch(/const VERSION = 'v\d+'/)
    expect(SOURCE).toContain('caches.delete')
    expect(SOURCE).toContain('skipWaiting')
    expect(SOURCE).toContain('clients.claim')
  })
})
