import { Link } from 'react-router-dom'
import { Briefcase, CalendarCheck, CheckCircle2, ShieldCheck, Sparkles } from 'lucide-react'
import Logo from '../components/Logo'
import { ThemeToggle } from '../components/ThemeToggle'
import SiteBanner from '../components/SiteBanner'

const POINTS = [
  { icon: Briefcase, title: 'Jobs matched to you', text: 'Eligibility is checked on the server, with the reason for every rule.' },
  { icon: CalendarCheck, title: 'Every step tracked', text: 'From application to offer, with automatic email updates.' },
  { icon: ShieldCheck, title: 'Verified and private', text: 'Companies are approved by the placement office; resumes stay private.' },
]

/** The conceptual hiring pipeline: purely decorative, no numbers. */
function Pipeline() {
  const steps = ['Applied', 'Shortlisted', 'Interview', 'Selected']
  return (
    <div className="glass animate-float rounded-2xl p-4" aria-hidden>
      <div className="flex items-center gap-2">
        {steps.map((s, i) => (
          <div key={s} className="flex flex-1 items-center gap-2">
            <div className="flex flex-1 flex-col items-center gap-1.5">
              <span className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold ${i < 3 ? 'bg-sky-400 text-navy-950' : 'bg-white text-navy-900'}`}>
                {i < 3 ? <CheckCircle2 className="h-4 w-4" /> : <Sparkles className="h-3.5 w-3.5" />}
              </span>
              <span className="text-[11px] font-medium text-navy-100">{s}</span>
            </div>
            {i < steps.length - 1 && <span className="mb-5 h-px flex-1 bg-white/25" />}
          </div>
        ))}
      </div>
    </div>
  )
}

export default function AuthLayout({ title, subtitle, children, wide = false }) {
  return (
    <>
    <SiteBanner />
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-brand-gradient p-10 text-white lg:flex">
        {/* decorative background */}
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-sky-400/25 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-accent-500/25 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute inset-0 opacity-[0.07]" aria-hidden
          style={{ backgroundImage: 'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)', backgroundSize: '44px 44px' }} />

        <Link to="/login" aria-label="CampusHire home" className="relative"><Logo light /></Link>

        <div className="relative">
          <span className="glass inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium text-sky-100"><Sparkles className="h-3.5 w-3.5" aria-hidden /> Smart campus recruitment</span>
          <h2 className="mt-5 max-w-md text-4xl font-extrabold leading-[1.1] !text-white">
            Campus placements, <span className="text-gradient">managed end to end.</span>
          </h2>
          <p className="mt-4 max-w-md text-navy-200">Students, recruiters and placement officers on a single, secure platform.</p>

          <ul className="mt-8 space-y-3">
            {POINTS.map(({ icon: Icon, title: t, text }) => (
              <li key={t} className="glass flex items-start gap-3.5 rounded-2xl p-3.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15"><Icon className="h-5 w-5 text-sky-200" aria-hidden /></span>
                <div><p className="text-sm font-semibold text-white">{t}</p><p className="mt-0.5 text-xs leading-relaxed text-navy-200">{text}</p></div>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative space-y-5">
          <Pipeline />
          <p className="text-xs text-navy-300">&copy; {new Date().getFullYear()} CampusHire</p>
        </div>
      </aside>

      <main className="relative flex items-center justify-center px-4 py-10 sm:px-8">
        <ThemeToggle className="absolute right-4 top-4 sm:right-6 sm:top-5" />
        <div className={`page-enter w-full ${wide ? 'max-w-2xl' : 'max-w-md'}`}>
          <div className="mb-8 lg:hidden"><Logo /></div>
          <h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-2 text-sm text-slate-500">{subtitle}</p>}
          <div className="mt-7">{children}</div>
        </div>
      </main>
    </div>
    </>
  )
}
