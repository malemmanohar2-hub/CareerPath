import { useEffect, useMemo, useRef } from 'react'
import { prefersReducedMotion } from '../hooks/useCountUp'

const COLORS = ['#38a4f5', '#6d5ef0', '#10b981', '#f59e0b', '#f43f5e', '#7cc4fb']
export const CONFETTI_MS = 1600

/**
 * A short burst of confetti: pure CSS animation on a handful of spans, no library. Mount it to fire it;
 * it calls `onDone` after about 1.5 s so the parent can unmount it. Hidden from assistive tech, never blocks clicks,
 * and skipped completely for people who prefer reduced motion.
 */
export default function Confetti({ onDone, pieces = 56 }) {
  const reduced = prefersReducedMotion()
  const done = useRef(onDone)
  done.current = onDone

  const bits = useMemo(() => Array.from({ length: pieces }, (_, i) => {
    const angle = (Math.PI * (i + Math.random())) / pieces // fan out over the upper half
    const power = 28 + Math.random() * 38
    return {
      key: i,
      color: COLORS[i % COLORS.length],
      left: 50 + (Math.random() - 0.5) * 20,
      cx: Math.round(Math.cos(angle) * power * -9 + (Math.random() - 0.5) * 60),
      cy: Math.round(40 + Math.random() * 55),
      rot: Math.round((Math.random() - 0.5) * 1080),
      delay: Math.round(Math.random() * 180),
      w: 6 + Math.round(Math.random() * 6),
      h: 8 + Math.round(Math.random() * 8),
      round: i % 3 === 0,
    }
  }), [pieces])

  useEffect(() => {
    const t = setTimeout(() => done.current?.(), reduced ? 0 : CONFETTI_MS)
    return () => clearTimeout(t)
  }, [reduced])

  if (reduced) return null
  return (
    <div data-confetti aria-hidden="true" className="pointer-events-none fixed inset-0 z-[96] overflow-hidden">
      {bits.map((b) => (
        <span key={b.key} className="absolute top-[38%] block"
          style={{
            left: `${b.left}%`, width: b.w, height: b.h, background: b.color, borderRadius: b.round ? '9999px' : '2px',
            '--cx': `${b.cx}px`, '--cy': `${b.cy}vh`, '--cr': `${b.rot}deg`,
            animation: `confetti-fall ${CONFETTI_MS - b.delay}ms cubic-bezier(0.22, 0.8, 0.36, 1) ${b.delay}ms both`,
          }} />
      ))}
    </div>
  )
}
