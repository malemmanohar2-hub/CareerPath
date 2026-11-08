import { Link } from 'react-router-dom'
import { ArrowRight, Trophy } from 'lucide-react'

/** Small dashboard card that points to the leaderboard. It loads nothing and shows nothing about anyone: joining is the student's choice on the page. */
export default function LeaderboardCta() {
  return (
    <section className="card relative flex flex-wrap items-center gap-4 overflow-hidden p-5 sm:p-6" aria-labelledby="lb-cta-h">
      <div className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-sky-100/70 blur-2xl" aria-hidden />
      <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-100 to-sky-50 text-amber-600"><Trophy className="h-6 w-6" aria-hidden /></span>
      <div className="relative min-w-[14rem] flex-1">
        <h2 id="lb-cta-h" className="text-base font-semibold">Leaderboard</h2>
        <p className="mt-0.5 text-sm text-slate-500">See who is leading at your college. Joining is optional and off by default; you choose what others see.</p>
      </div>
      <Link to="/student/leaderboard" className="btn btn-secondary relative">
        Open the leaderboard <ArrowRight className="h-4 w-4" aria-hidden />
      </Link>
    </section>
  )
}
