import { Sparkles } from 'lucide-react'
import { useAssistantPanel } from './AssistantProvider'

/**
 * The round floating button, bottom right. Only students get one (the provider is disabled for every other role), and it
 * lives inside DashboardLayout, so the exam runner and the video call, which are full screen, never show it.
 * It pulses twice when the page first loads, then stays still.
 */
export default function AssistantLauncher() {
  const { enabled, isOpen, toggle } = useAssistantPanel()
  if (!enabled) return null
  return (
    <button
      type="button" data-assistant-launcher onClick={toggle}
      aria-label="Ask the assistant" aria-haspopup="dialog" aria-expanded={isOpen}
      title="Ask the assistant (Ctrl+/ or Alt+A)"
      className={`no-print group fixed bottom-4 right-4 z-[35] h-14 w-14 items-center justify-center rounded-full bg-brand-gradient text-white shadow-lift transition-transform hover:scale-105 hover:shadow-glow active:scale-95 sm:bottom-6 sm:right-6 ${isOpen ? 'hidden' : 'flex'}`}
    >
      <span className="pointer-events-none absolute inset-0 rounded-full bg-sky-400/60 motion-reduce:hidden [animation:ping_1.4s_cubic-bezier(0,0,0.2,1)_2_both]" aria-hidden />
      <Sparkles className="relative h-6 w-6 text-sky-200 transition-transform group-hover:rotate-12" aria-hidden />
      <span className="pointer-events-none absolute right-16 hidden whitespace-nowrap rounded-lg bg-navy-900 px-2.5 py-1.5 text-xs font-semibold text-white opacity-0 shadow-lift transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 sm:block" aria-hidden>
        Ask the assistant
      </span>
    </button>
  )
}
