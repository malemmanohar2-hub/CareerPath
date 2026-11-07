import { CalendarDays } from 'lucide-react'
import { greetingFor, longDate } from '../utils/greeting'

/**
 * The hero at the top of each dashboard: a time-aware greeting, today's date and one role-specific line, over a slowly moving
 * gradient with soft decorative shapes. It is the page's h1. Pass `title` to replace the greeting as the heading
 * (the greeting then moves to the small line above it). `actions` sits on the right.
 */
export default function WelcomeBanner({ name, title, subtitle, actions, now = new Date() }) {
  const greeting = greetingFor(now)
  const heading = title || (name ? `${greeting}, ${name}` : greeting)
  return (
    <section aria-label="Welcome" className="relative mb-7 overflow-hidden rounded-3xl p-6 text-white shadow-lift sm:p-8">
      <div className="absolute inset-0 animate-gradient-shift bg-[length:220%_220%]" aria-hidden
        style={{ backgroundImage: 'linear-gradient(120deg, #14223d 0%, #1d3055 30%, #1b75c4 62%, #5b4bd8 100%)' }} />
      <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 animate-drift rounded-full bg-sky-400/30 blur-3xl motion-reduce:animate-none" aria-hidden />
      <div className="pointer-events-none absolute -bottom-20 left-1/3 h-52 w-52 animate-drift rounded-full bg-accent-500/30 blur-3xl [animation-delay:-4s] motion-reduce:animate-none" aria-hidden />
      <svg className="pointer-events-none absolute right-6 top-6 hidden h-24 w-24 text-white/15 sm:block" viewBox="0 0 96 96" fill="none" aria-hidden>
        <circle cx="48" cy="48" r="46" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="48" cy="48" r="30" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 6" />
        <circle cx="48" cy="48" r="8" fill="currentColor" />
      </svg>
      <div className="pointer-events-none absolute bottom-5 right-24 hidden h-10 w-10 rotate-12 rounded-xl border border-white/20 sm:block" aria-hidden />

      <div className="relative flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-200">
            <CalendarDays className="h-4 w-4" aria-hidden /> {title ? `${greeting} · ` : ''}{longDate(now)}
          </p>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight !text-white sm:text-3xl">{heading}</h1>
          {subtitle && <p className="mt-1.5 max-w-2xl text-sm text-navy-100">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </section>
  )
}
