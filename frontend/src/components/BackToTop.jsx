import { useEffect, useState } from 'react'
import { ArrowUp } from 'lucide-react'
import { useAssistantPanel } from './assistant/AssistantProvider'

export const SHOW_AFTER_PX = 600

/**
 * Floating "back to top" button, shown once the page has been scrolled about 600 px. On student pages the assistant
 * launcher sits bottom right, so this one rides above it (and steps aside while the assistant panel is open).
 */
export default function BackToTop() {
  const [visible, setVisible] = useState(false)
  const assistant = useAssistantPanel()

  useEffect(() => {
    let frame = 0
    const update = () => { frame = 0; setVisible(window.scrollY > SHOW_AFTER_PX) }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update) }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { window.removeEventListener('scroll', onScroll); if (frame) cancelAnimationFrame(frame) }
  }, [])

  if (!visible || assistant.isOpen) return null

  const goTop = () => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
    document.getElementById('main')?.focus({ preventScroll: true }) // keep keyboard users in the page instead of dropping to <body>
  }

  // Students get the assistant launcher (56 px round, bottom-4 / sm:bottom-6): sit a comfortable gap above it.
  const lift = assistant.enabled ? 'bottom-[5.25rem] sm:bottom-[6.25rem]' : 'bottom-4 sm:bottom-6'
  return (
    <button type="button" onClick={goTop} aria-label="Back to top" title="Back to top" data-back-to-top
      className={`no-print fixed right-4 z-[34] flex h-11 w-11 animate-fade-in items-center justify-center rounded-full border border-slate-200 bg-white text-navy-700 shadow-lift transition hover:-translate-y-0.5 hover:border-sky-300 hover:text-sky-600 active:scale-95 sm:right-6 ${lift}`}>
      <ArrowUp className="h-5 w-5" aria-hidden />
    </button>
  )
}
