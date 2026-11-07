import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Brain, CheckCircle2, ChevronRight, Rocket } from 'lucide-react'
import ScoreRing from './ScoreRing'
import { computeReadiness } from '../utils/readiness'

/** "Placement readiness": a 0-100 score from the profile the dashboard already loaded, and the next best steps to raise it. */
export function ReadinessCard({ profile, activity }) {
  const { score, level, steps } = useMemo(() => computeReadiness(profile, activity), [profile, activity])
  const next = steps.slice(0, 4)
  return (
    <section className="card relative h-full overflow-hidden p-6" aria-labelledby="readiness-h">
      <div className="pointer-events-none absolute -left-16 -top-16 h-48 w-48 rounded-full bg-emerald-100/70 blur-3xl" aria-hidden />
      <div className="relative flex flex-wrap items-center gap-6">
        <ScoreRing value={score} unit="" caption="of 100" label="Placement readiness" size={132} stroke={11} />
        <div className="min-w-[12rem] flex-1">
          <h2 id="readiness-h" className="flex items-center gap-2 text-base font-semibold"><Rocket className="h-4 w-4 text-sky-500" aria-hidden /> Placement readiness</h2>
          <p className="mt-0.5 text-sm font-semibold text-sky-700">{level}</p>
          <p className="mt-1 text-sm text-slate-500">Built from your profile, resume, skills, projects, applications and practice. Every step below raises it.</p>
        </div>
      </div>

      {next.length === 0 ? (
        <p className="relative mt-5 flex items-center gap-2 text-sm font-medium text-emerald-700"><CheckCircle2 className="h-5 w-5" aria-hidden /> You have done everything on the list. Keep applying and practising!</p>
      ) : (
        <>
          <h3 className="relative mt-5 text-sm font-semibold text-slate-700">Next best steps</h3>
          <ul className="relative mt-2 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-100 bg-white/80">
            {next.map((s) => (
              <li key={s.key}>
                <Link to={s.to} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm text-slate-700 transition-colors hover:bg-sky-50">
                  <span className="min-w-0 flex-1">{s.label}</span>
                  <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">+{Math.round(s.gain)}</span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

/** Call to action for aptitude practice, sized to sit beside the readiness card. */
export function PracticeCta() {
  return (
    <section className="relative flex h-full flex-col overflow-hidden rounded-2xl bg-brand-gradient p-6 text-white shadow-lift" aria-labelledby="practice-cta-h">
      <div className="pointer-events-none absolute -bottom-12 -right-10 h-44 w-44 rounded-full bg-accent-500/40 blur-2xl" aria-hidden />
      <span className="relative flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 text-sky-200"><Brain className="h-6 w-6" aria-hidden /></span>
      <h2 id="practice-cta-h" className="relative mt-4 text-base font-semibold !text-white">Practice aptitude</h2>
      <p className="relative mt-1 flex-1 text-sm text-navy-100">Quant, logical, verbal and coding questions with instant explanations. Pick your topics and level, and track your best score.</p>
      <Link to="/student/practice" className="relative mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-navy-900 shadow-sm transition-all hover:shadow-glow">
        Start practising <ArrowRight className="h-4 w-4" aria-hidden />
      </Link>
    </section>
  )
}
