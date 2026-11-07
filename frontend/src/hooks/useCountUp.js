import { useEffect, useRef, useState } from 'react'

/** True when the user asked the system for less motion. jsdom has no matchMedia, which counts as "no preference". */
export function prefersReducedMotion() {
  try {
    return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

/** Animations are skipped under test (a figure must be readable the instant it renders) and for reduced-motion users. */
export const motionAllowed = () => import.meta.env.MODE !== 'test' && !prefersReducedMotion()

const ease = (t) => 1 - (1 - t) ** 3 // ease-out cubic

/**
 * Counts from 0 (or the previous value) up to `target`. Returns the number to show right now.
 * With `enabled: false` (or no motion allowed) it is simply `target`. `enabled: true` forces the animation (used by tests).
 */
export default function useCountUp(target, { duration = 900, enabled } = {}) {
  const allowed = enabled ?? motionAllowed()
  const numeric = typeof target === 'number' && Number.isFinite(target)
  const [shown, setShown] = useState(allowed && numeric ? 0 : target)
  const from = useRef(allowed && numeric ? 0 : target)

  useEffect(() => {
    if (!numeric || !allowed) { from.current = target; return undefined }
    const start = Date.now()
    const origin = from.current
    const step = () => {
      const t = Math.min(1, (Date.now() - start) / duration)
      const value = origin + (target - origin) * ease(t)
      from.current = value
      setShown(t >= 1 ? target : value)
      if (t < 1) timer = setTimeout(step, 16)
    }
    let timer = setTimeout(step, 16)
    return () => clearTimeout(timer)
  }, [target, numeric, allowed, duration])

  return numeric && allowed ? shown : target
}
