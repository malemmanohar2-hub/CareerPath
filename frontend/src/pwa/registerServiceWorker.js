export const SW_URL = '/sw.js'

/**
 * Registers the service worker (public/sw.js) so the app is installable and shows an offline page.
 * Only in production builds and only where service workers exist: in development a worker would cache old code and confuse hot reload.
 * Returns the registration promise, or null when nothing was registered. A failed registration is logged, never thrown.
 */
export function registerServiceWorker({ prod = import.meta.env.PROD, nav = globalThis.navigator, win = globalThis.window } = {}) {
  if (!prod || !nav || !('serviceWorker' in nav) || !win) return null

  const register = () => nav.serviceWorker.register(SW_URL, { scope: '/' }).catch((e) => {
    console.warn('CampusHire: could not register the service worker', e)
    return null
  })

  // Wait for the page to finish loading so registering never competes with the first render.
  if (win.document?.readyState === 'complete') return register()
  return new Promise((resolve) => win.addEventListener('load', () => resolve(register()), { once: true }))
}
