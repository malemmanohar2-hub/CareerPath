import { describe, expect, it, vi } from 'vitest'
import { SW_URL, registerServiceWorker } from './registerServiceWorker'

const fakeNav = (register = vi.fn().mockResolvedValue({ scope: '/' })) => ({ serviceWorker: { register } })
const loaded = { document: { readyState: 'complete' }, addEventListener: vi.fn() }

describe('registerServiceWorker', () => {
  it('registers /sw.js with scope / in a production build when the browser supports it', async () => {
    const nav = fakeNav()
    const result = registerServiceWorker({ prod: true, nav, win: loaded })
    expect(await result).toEqual({ scope: '/' })
    expect(nav.serviceWorker.register).toHaveBeenCalledWith(SW_URL, { scope: '/' })
    expect(SW_URL).toBe('/sw.js')
  })

  it('does nothing outside production (development and tests)', () => {
    const nav = fakeNav()
    expect(registerServiceWorker({ prod: false, nav, win: loaded })).toBeNull()
    expect(nav.serviceWorker.register).not.toHaveBeenCalled()
  })

  it('does nothing when the browser has no service worker support', () => {
    expect(registerServiceWorker({ prod: true, nav: {}, win: loaded })).toBeNull()
    expect(registerServiceWorker({ prod: true, nav: undefined, win: loaded })).toBeNull()
    expect(registerServiceWorker({ prod: true, nav: fakeNav(), win: null })).toBeNull()
  })

  it('is off by default under vitest, because import.meta.env.PROD is false there', () => {
    expect(import.meta.env.PROD).toBe(false)
    const register = vi.fn()
    Object.defineProperty(globalThis.navigator, 'serviceWorker', { configurable: true, value: { register } })
    try {
      expect(registerServiceWorker()).toBeNull()
      expect(register).not.toHaveBeenCalled()
    } finally {
      delete globalThis.navigator.serviceWorker
    }
  })

  it('waits for the load event when the page is still loading', async () => {
    const nav = fakeNav()
    const handlers = {}
    const win = { document: { readyState: 'loading' }, addEventListener: (type, fn) => { handlers[type] = fn } }
    const pending = registerServiceWorker({ prod: true, nav, win })
    expect(nav.serviceWorker.register).not.toHaveBeenCalled()
    handlers.load()
    expect(await pending).toEqual({ scope: '/' })
    expect(nav.serviceWorker.register).toHaveBeenCalledTimes(1)
  })

  it('logs and resolves null when registration fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const nav = fakeNav(vi.fn().mockRejectedValue(new Error('SecurityError')))
    expect(await registerServiceWorker({ prod: true, nav, win: loaded })).toBeNull()
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })
})
