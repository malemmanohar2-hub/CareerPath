import { useEffect, useRef } from 'react'

const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), summary, [tabindex]:not([tabindex="-1"])'

export const focusablesIn = (root) => (root ? [...root.querySelectorAll(FOCUSABLE)].filter((el) => !el.closest('[hidden], [inert]')) : [])

/**
 * Keeps keyboard focus inside a dialog while it is `active`: focus moves in when it opens (to `initialFocus()`, else the first
 * control, else the dialog itself), Tab and Shift+Tab wrap around, Escape calls `onEscape`, and when it closes focus goes back to
 * whatever had it before (or `returnTo()` when that element is gone).
 */
export default function useFocusTrap(ref, active, { onEscape, initialFocus, returnTo } = {}) {
  const handlers = useRef({ onEscape, initialFocus, returnTo })
  handlers.current = { onEscape, initialFocus, returnTo }

  useEffect(() => {
    if (!active) return undefined
    const before = document.activeElement
    const root = ref.current
    const first = handlers.current.initialFocus?.() || focusablesIn(root)[0] || root
    first?.focus?.()

    const onKey = (e) => {
      const box = ref.current
      if (!box) return
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return
        e.preventDefault()
        handlers.current.onEscape?.()
        return
      }
      if (e.key !== 'Tab') return
      const items = focusablesIn(box)
      if (!items.length) { e.preventDefault(); box.focus(); return }
      const head = items[0]
      const tail = items[items.length - 1]
      const at = document.activeElement
      if (!box.contains(at)) { e.preventDefault(); head.focus() }
      else if (e.shiftKey && (at === head || at === box)) { e.preventDefault(); tail.focus() }
      else if (!e.shiftKey && at === tail) { e.preventDefault(); head.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      const back = before && before.isConnected && before !== document.body ? before : handlers.current.returnTo?.()
      back?.focus?.()
    }
  }, [active, ref])
}
