import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ALERTS_KEY, enableHint, getPreference, isEnabled, isSupported, maybeNotify, permission, requestPermission, setAlertsEnabled, setPreference,
} from './desktopAlerts'

const memory = () => {
  const data = {}
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v) }, removeItem: (k) => { delete data[k] } }
}

/** A fake Notification class that records what was shown. */
function installFake({ perm = 'default', ask = 'granted', callbackStyle = false, throwOnCreate = false } = {}) {
  const shown = []
  class FakeNotification {
    static permission = perm
    static requestPermission = vi.fn((cb) => {
      FakeNotification.permission = ask
      if (callbackStyle) { cb(ask); return undefined }
      return Promise.resolve(ask)
    })
    constructor(title, options) {
      if (throwOnCreate) throw new TypeError('Illegal constructor')
      this.title = title
      this.options = options
      this.close = vi.fn()
      shown.push(this)
    }
  }
  vi.stubGlobal('Notification', FakeNotification)
  return { shown, FakeNotification }
}
const hide = (hidden) => Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })

beforeEach(() => { localStorage.clear(); hide(true) })
afterEach(() => { vi.unstubAllGlobals(); delete document.hidden; vi.restoreAllMocks() })

describe('support and preference', () => {
  it('reports unsupported when there is no Notification API', () => {
    vi.stubGlobal('Notification', undefined)
    expect(isSupported()).toBe(false)
    expect(permission()).toBe('unsupported')
    expect(isEnabled()).toBe(false)
  })

  it('reads the permission of the browser', () => {
    installFake({ perm: 'denied' })
    expect(isSupported()).toBe(true)
    expect(permission()).toBe('denied')
  })

  it('stores the preference in localStorage and tolerates blocked storage', () => {
    const store = memory()
    expect(getPreference(store)).toBe(false)
    expect(setPreference(true, store)).toBe(true)
    expect(store.data[ALERTS_KEY]).toBe('1')
    expect(getPreference(store)).toBe(true)
    expect(setPreference(false, store)).toBe(true)
    expect(getPreference(store)).toBe(false)
    const blocked = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') }, removeItem: () => { throw new Error('blocked') } }
    expect(getPreference(blocked)).toBe(false)
    expect(setPreference(true, blocked)).toBe(false)
  })

  it('is enabled only with the preference AND permission', () => {
    installFake({ perm: 'granted' })
    expect(isEnabled()).toBe(false)
    setPreference(true)
    expect(isEnabled()).toBe(true)
    vi.stubGlobal('Notification', Object.assign(function N() {}, { permission: 'denied' }))
    expect(isEnabled()).toBe(false)
  })
})

describe('requestPermission / setAlertsEnabled', () => {
  it('asks the browser and returns its answer (promise style)', async () => {
    const { FakeNotification } = installFake({ ask: 'granted' })
    expect(await requestPermission()).toBe('granted')
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1)
  })

  it('also works with the old callback style', async () => {
    installFake({ ask: 'denied', callbackStyle: true })
    expect(await requestPermission()).toBe('denied')
  })

  it('does not ask again once the answer is final', async () => {
    const { FakeNotification } = installFake({ perm: 'denied' })
    expect(await requestPermission()).toBe('denied')
    expect(FakeNotification.requestPermission).not.toHaveBeenCalled()
  })

  it('never throws when the request itself fails', async () => {
    const { FakeNotification } = installFake()
    FakeNotification.requestPermission = () => Promise.reject(new Error('boom'))
    expect(await requestPermission()).toBe('default')
  })

  it('turning on: asks, and saves the choice only when granted', async () => {
    installFake({ ask: 'granted' })
    expect(await setAlertsEnabled(true)).toMatchObject({ ok: true, permission: 'granted' })
    expect(getPreference()).toBe(true)
  })

  it('turning on rolls back with a reason when denied, dismissed or unsupported', async () => {
    installFake({ ask: 'denied' })
    expect(await setAlertsEnabled(true)).toMatchObject({ ok: false, reason: 'denied' })
    expect(getPreference()).toBe(false)
    installFake({ ask: 'default' })
    expect(await setAlertsEnabled(true)).toMatchObject({ ok: false, reason: 'dismissed' })
    vi.stubGlobal('Notification', undefined)
    expect(await setAlertsEnabled(true)).toMatchObject({ ok: false, reason: 'unsupported' })
    expect(getPreference()).toBe(false)
  })

  it('reports when the choice cannot be remembered', async () => {
    installFake({ ask: 'granted' })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    expect(await setAlertsEnabled(true)).toMatchObject({ ok: false, reason: 'storage' })
  })

  it('turning off always works and forgets the choice', async () => {
    installFake({ perm: 'granted' })
    setPreference(true)
    expect(await setAlertsEnabled(false)).toMatchObject({ ok: true })
    expect(getPreference()).toBe(false)
  })

  it('has a helpful hint for each failure', () => {
    for (const r of ['unsupported', 'denied', 'dismissed', 'storage', undefined]) expect(enableHint(r).length).toBeGreaterThan(20)
    expect(enableHint('denied')).toMatch(/site settings/)
  })
})

describe('maybeNotify', () => {
  const n = { id: 42, title: 'Interview scheduled', message: 'Tomorrow 10:00', link: '/student/interviews' }
  const ready = () => { const fake = installFake({ perm: 'granted' }); setPreference(true); return fake }

  it('shows an OS notification with title, body, tag and icon when enabled, granted and the tab is hidden', () => {
    const { shown } = ready()
    const result = maybeNotify(n)
    expect(result).toBe(shown[0])
    expect(shown).toHaveLength(1)
    expect(shown[0].title).toBe('Interview scheduled')
    expect(shown[0].options).toEqual({ body: 'Tomorrow 10:00', tag: '42', icon: '/icons/icon-192.png' })
  })

  it('stays silent while the tab is visible', () => {
    const { shown } = ready()
    hide(false)
    expect(maybeNotify(n)).toBeNull()
    expect(shown).toHaveLength(0)
  })

  it('stays silent when the preference is off, permission is not granted, or there is no API', () => {
    const { shown } = installFake({ perm: 'granted' })
    expect(maybeNotify(n)).toBeNull() // preference off
    setPreference(true)
    installFake({ perm: 'default' })
    expect(maybeNotify(n)).toBeNull()
    installFake({ perm: 'denied' })
    expect(maybeNotify(n)).toBeNull()
    vi.stubGlobal('Notification', undefined)
    expect(maybeNotify(n)).toBeNull()
    expect(shown).toHaveLength(0)
    expect(maybeNotify(null)).toBeNull()
  })

  it('on click: focuses the window, navigates to the link and closes the notification', () => {
    const { shown } = ready()
    const navigate = vi.fn()
    const focus = vi.spyOn(window, 'focus').mockImplementation(() => {})
    maybeNotify(n, { navigate })
    shown[0].onclick()
    expect(focus).toHaveBeenCalled()
    expect(navigate).toHaveBeenCalledWith('/student/interviews')
    expect(shown[0].close).toHaveBeenCalled()
  })

  it('click without a link only focuses and closes', () => {
    const { shown } = ready()
    const navigate = vi.fn()
    vi.spyOn(window, 'focus').mockImplementation(() => {})
    maybeNotify({ id: 1, title: 'Hi' }, { navigate })
    shown[0].onclick()
    expect(navigate).not.toHaveBeenCalled()
    expect(shown[0].close).toHaveBeenCalled()
  })

  it('falls back to a plain title and no tag when the notification has none', () => {
    const { shown } = ready()
    maybeNotify({})
    expect(shown[0].title).toBe('CampusHire')
    expect(shown[0].options.tag).toBeUndefined()
  })

  it('does not throw when the browser refuses to construct a Notification', () => {
    installFake({ perm: 'granted', throwOnCreate: true })
    setPreference(true)
    expect(maybeNotify(n)).toBeNull()
  })
})
