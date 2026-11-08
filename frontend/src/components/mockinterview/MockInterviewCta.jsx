import { Link } from 'react-router-dom'
import { ArrowRight, Mic2 } from 'lucide-react'

/** Dashboard card that invites the student to the Mock Interview Coach. */
export default function MockInterviewCta() {
  return (
    <section className="card relative flex flex-wrap items-center gap-4 overflow-hidden p-5 sm:p-6" aria-labelledby="mock-cta-h">
      <div className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-sky-100/70 blur-2xl" aria-hidden />
      <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-100 to-violet-50 text-sky-600"><Mic2 className="h-6 w-6" aria-hidden /></span>
      <div className="relative min-w-[14rem] flex-1">
        <h2 id="mock-cta-h" className="text-base font-semibold">Mock interview coach</h2>
        <p className="mt-0.5 text-sm text-slate-500">Practise HR, behavioural and technical questions and get instant, specific feedback on every answer.</p>
      </div>
      <Link to="/student/mock-interview" className="btn btn-primary relative">
        Start a mock interview <ArrowRight className="h-4 w-4" aria-hidden />
      </Link>
    </section>
  )
}
