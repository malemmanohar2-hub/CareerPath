import { Link } from 'react-router-dom'
import { Mic2, Target } from 'lucide-react'
import Button from '../Button'
import { breakdownRows, ordinal, periodLabel, pointsLabel, scopeLabel } from '../../utils/leaderboard'

/** Shown to someone who has not joined: where they could stand, and the one button that joins. Nothing about them is shown to anyone. */
export function JoinCard({ onJoin, busy }) {
  return (
    <section className="card flex flex-wrap items-center gap-4 p-5 sm:p-6" aria-labelledby="lb-join-h">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-100 to-violet-50 text-sky-600"><Target className="h-6 w-6" aria-hidden /></span>
      <div className="min-w-[14rem] flex-1">
        <h2 id="lb-join-h" className="text-base font-semibold">Join to see where you stand</h2>
        <p className="mt-0.5 text-sm text-slate-500">Your rank and a breakdown of your points appear here once you join. Joining is optional and you can leave at any time.</p>
      </div>
      <Button onClick={onJoin} loading={busy}>Join the leaderboard</Button>
    </section>
  )
}

/** The signed-in student's own standing and what their points are made of. Only rendered once they opted in. */
export default function YourRank({ you, scope, period }) {
  const rows = breakdownRows(you.breakdown, period)
  const max = Math.max(1, ...rows.map((r) => r.points))
  return (
    <section className="card p-5 sm:p-6" aria-labelledby="lb-you-h">
      <h2 id="lb-you-h" className="text-base font-semibold">Your standing</h2>
      <p className="text-xs text-slate-500">{scopeLabel(scope)} · {periodLabel(period)}</p>
      <div className="mt-3 flex flex-wrap items-end gap-x-8 gap-y-4">
        {you.rank != null ? (
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Your rank</p>
            <p className="text-4xl font-extrabold leading-tight tabular-nums text-navy-900">{ordinal(you.rank)}<span className="ml-2 text-base font-semibold text-slate-500">of {you.outOf}</span></p>
          </div>
        ) : (
          <div className="min-w-[14rem] flex-1">
            <p className="font-semibold text-navy-900">No points here yet</p>
            <p className="mt-0.5 text-sm text-slate-500">Finish a mock interview or an employer exam and you will appear on the board.</p>
            <Link to="/student/mock-interview" className="btn btn-secondary mt-3 !py-1.5"><Mic2 className="h-4 w-4" aria-hidden />Start a mock interview</Link>
          </div>
        )}
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Your points</p>
          <p className="text-4xl font-extrabold leading-tight tabular-nums text-navy-900">{you.points}</p>
        </div>
      </div>
      <ul className="mt-5 space-y-3" aria-label="Where your points come from">
        {rows.map((r) => (
          <li key={r.key}>
            <div className="mb-1 flex justify-between text-sm"><span className="font-medium text-slate-700">{r.label}</span><span className="font-semibold tabular-nums text-navy-900">{pointsLabel(r.points)}</span></div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden>
              <div className="h-full rounded-full bg-sky-500" style={{ width: `${(r.points / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
