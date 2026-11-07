import { ArrowRight, MessageCircleQuestion, Sparkles } from 'lucide-react'
import { HERO_QUESTIONS } from '../../utils/assistant'
import { useAssistantPanel } from './AssistantProvider'

/**
 * "Ask CampusHire Assistant": the dashboard's invitation to the chatbot. Each sample question opens the panel and sends it.
 * Outside a student session (no assistant) it renders nothing.
 */
export default function AssistantHeroCard() {
  const { enabled, open } = useAssistantPanel()
  if (!enabled) return null
  return (
    <section aria-labelledby="assistant-hero-h" className="relative mb-6 overflow-hidden rounded-3xl p-6 text-white shadow-lift sm:p-7">
      <div className="absolute inset-0" aria-hidden style={{ backgroundImage: 'linear-gradient(125deg, #0c1527 0%, #14223d 28%, #1b75c4 78%, #38a4f5 120%)' }} />
      <div className="pointer-events-none absolute -right-12 -top-14 h-56 w-56 rounded-full bg-sky-400/30 blur-3xl" aria-hidden />
      <div className="pointer-events-none absolute -bottom-16 left-10 h-48 w-48 rounded-full bg-accent-500/30 blur-3xl" aria-hidden />
      <div className="relative grid grid-cols-1 gap-6 lg:grid-cols-[1.1fr_1fr] lg:items-center">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-sky-100">
            <Sparkles className="h-3.5 w-3.5" aria-hidden /> New
          </span>
          <h2 id="assistant-hero-h" className="mt-3 text-2xl font-extrabold tracking-tight !text-white">Ask CampusHire Assistant</h2>
          <p className="mt-1.5 max-w-md text-sm text-navy-100">
            Stuck on a quant problem, a coding concept or an interview answer? Get a clear, step-by-step explanation any time.
          </p>
          <button type="button" onClick={() => open()}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-navy-900 shadow-sm transition-all hover:shadow-glow">
            Open the assistant <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
          <p className="mt-2 text-xs text-navy-200">Shortcut: <kbd className="!border-white/25 !bg-white/10 !text-navy-100">Ctrl</kbd> + <kbd className="!border-white/25 !bg-white/10 !text-navy-100">/</kbd></p>
        </div>
        <div>
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-sky-200">
            <MessageCircleQuestion className="h-3.5 w-3.5" aria-hidden /> Try one of these
          </p>
          <ul className="space-y-2" aria-label="Sample questions">
            {HERO_QUESTIONS.map((q) => (
              <li key={q}>
                <button type="button" onClick={() => open(q)}
                  className="group flex w-full items-center justify-between gap-3 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2.5 text-left text-sm font-medium text-white backdrop-blur-sm transition-colors hover:bg-white/20">
                  <span>{q}</span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-sky-200 transition-transform group-hover:translate-x-0.5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
