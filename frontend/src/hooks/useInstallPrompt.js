import { useCallback, useEffect, useSyncExternalStore } from 'react'

/*
 * "Install app": browsers fire `beforeinstallprompt` once, early, when the site is installable. It has to be caught as soon as the
 * app starts (main.jsx calls startInstallCapture) and kept until a menu item can use it, which is why this is a small module-level store.
 */
let deferred = null // the saved beforeinstallprompt event
let installed = false
let started = false
const listeners = new Set()
let snapshot = { canInstall: false, installed: false }

const publish = () => {
  snapshot = { canInstall: !!deferred && !installed, installed }
  listeners.forEach((l) => l())
}

/** Starts listening (once). Safe to call again; `target` is injectable for tests. */
export function startInstallCapture(target = globalThis.window) {
  if (started || !target?.addEventListener) return
  started = true
  target.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault() // keep the browser's own mini-infobar away; the menu item is the invitation
    deferred = e
    publish()
  })
  target.addEventListener('appinstalled', () => {
    deferred = null
    installed = true
    publish()
  })
  // Already running as an installed app: nothing to offer.
  try {
    if (target.matchMedia?.('(display-mode: standalone)').matches || target.navigator?.standalone) { installed = true; publish() }
  } catch { /* matchMedia can throw in odd embedded browsers */ }
}

/** Test helper: forget everything, as if the page had just loaded. */
export function resetInstallCapture() {
  deferred = null
  installed = false
  started = false
  snapshot = { canInstall: false, installed: false }
  listeners.clear()
}

const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l) }
const getSnapshot = () => snapshot

/**
 * `{ canInstall, installed, install }`. `canInstall` is true only while the browser is offering installation;
 * `install()` shows the browser's prompt and resolves with 'accepted' | 'dismissed' | 'unavailable'.
 */
export default function useInstallPrompt() {
  useEffect(() => { startInstallCapture() }, [])
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

  const install = useCallback(async () => {
    const event = deferred
    if (!event) return 'unavailable'
    deferred = null // the prompt can only be used once
    publish()
    try {
      await event.prompt()
      const choice = await event.userChoice
      return choice?.outcome === 'accepted' ? 'accepted' : 'dismissed'
    } catch {
      return 'dismissed'
    }
  }, [])

  return { ...state, install }
}
