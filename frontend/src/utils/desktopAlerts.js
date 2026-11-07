/**
 * Desktop alerts: an opt-in OS notification for a live notification, shown only while the CampusHire tab is in the background.
 * Everything here is defensive: no Notification API, blocked storage or a throwing constructor just means "no alert".
 */

export const ALERTS_KEY = 'campushire.desktopAlerts'
export const ALERT_ICON = '/icons/icon-192.png'

const notificationApi = () => {
  try { return typeof globalThis.Notification === 'function' ? globalThis.Notification : null } catch { return null }
}
const browserStorage = () => {
  try { return globalThis.localStorage || null } catch { return null }
}

/** Does this browser have the Notification API at all? */
export const isSupported = () => notificationApi() !== null

/** 'granted' | 'denied' | 'default', or 'unsupported'. */
export function permission() {
  const N = notificationApi()
  return N ? N.permission : 'unsupported'
}

/** Has the person switched desktop alerts on? Off when nothing was saved or storage is blocked. */
export function getPreference(storage = browserStorage()) {
  try { return storage?.getItem(ALERTS_KEY) === '1' } catch { return false }
}

/** Remembers the choice. Returns false when it could not be saved (private mode, quota). */
export function setPreference(on, storage = browserStorage()) {
  try {
    if (on) storage?.setItem(ALERTS_KEY, '1')
    else storage?.removeItem(ALERTS_KEY)
    return true
  } catch {
    return false
  }
}

/** Alerts are really on only when the person asked for them and the browser allows them. */
export const isEnabled = () => isSupported() && getPreference() && permission() === 'granted'

/**
 * Asks the browser for permission (it shows its own prompt only when the answer is still 'default').
 * Works with both the promise form and the old callback form. Never throws.
 */
export async function requestPermission() {
  const N = notificationApi()
  if (!N) return 'unsupported'
  if (N.permission === 'granted' || N.permission === 'denied') return N.permission
  try {
    const result = await new Promise((resolve, reject) => {
      const maybe = N.requestPermission(resolve)
      if (maybe && typeof maybe.then === 'function') maybe.then(resolve, reject)
    })
    return result || N.permission
  } catch {
    return N.permission || 'default'
  }
}

/**
 * Turns alerts on or off. Turning on asks for permission and only saves the choice when it is granted.
 * Resolves { ok, permission, reason } where reason is 'unsupported' | 'denied' | 'dismissed' | 'storage' when ok is false.
 */
export async function setAlertsEnabled(on) {
  if (!on) {
    setPreference(false)
    return { ok: true, permission: permission() }
  }
  if (!isSupported()) return { ok: false, permission: 'unsupported', reason: 'unsupported' }
  const result = await requestPermission()
  if (result !== 'granted') return { ok: false, permission: result, reason: result === 'denied' ? 'denied' : 'dismissed' }
  if (!setPreference(true)) return { ok: false, permission: result, reason: 'storage' }
  return { ok: true, permission: result }
}

/** The friendly sentence to show when turning alerts on did not work. */
export function enableHint(reason) {
  switch (reason) {
    case 'unsupported': return 'This browser cannot show desktop alerts. Try a recent version of Chrome, Edge, Firefox or Safari.'
    case 'denied': return 'Desktop alerts are blocked for this site. Allow notifications in your browser\'s site settings (the lock icon beside the address), then try again.'
    case 'dismissed': return 'You did not allow notifications. Switch this on again and choose Allow when your browser asks.'
    case 'storage': return 'Your browser would not let us remember this choice. Check that site data is not blocked, then try again.'
    default: return 'Desktop alerts could not be turned on.'
  }
}

/**
 * Shows an OS notification for a live notification `{ id, title, message, link }` when alerts are on, allowed,
 * and the tab is hidden (a visible tab already shows the in-app toast). Clicking it focuses the window, opens the link and closes it.
 * `navigate(link)` is supplied by the router. Returns the Notification, or null when nothing was shown.
 */
export function maybeNotify(notification, { navigate } = {}) {
  const N = notificationApi()
  if (!N || !notification) return null
  if (!getPreference() || N.permission !== 'granted') return null
  if (typeof document === 'undefined' || !document.hidden) return null
  try {
    const title = String(notification.title || 'CampusHire')
    const shown = new N(title, {
      body: notification.message ? String(notification.message) : undefined,
      tag: notification.id != null ? String(notification.id) : undefined,
      icon: ALERT_ICON,
    })
    shown.onclick = () => {
      try { globalThis.focus?.() } catch { /* some browsers refuse; the click still opens the link */ }
      if (notification.link && typeof navigate === 'function') navigate(notification.link)
      try { shown.close() } catch { /* already closed */ }
    }
    return shown
  } catch {
    return null // for example Chrome on Android only allows notifications from a service worker
  }
}
