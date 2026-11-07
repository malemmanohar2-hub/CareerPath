import { Link } from 'react-router-dom'
import { Brain, Check, Flame, Plus, TrendingUp } from 'lucide-react'
import { CardSkeleton } from './Skeleton'
import useAsync from '../hooks/useAsync'
import { studentJobService } from '../services/jobService'
import { demandRows, gapRows, jobsLabel, practiceLink } from '../utils/jobMatch'

/**
 * Dashboard widget: which skills open jobs ask for most (bars), which of those the student already has,
 * and the gaps worth closing. An extra, so it shows a skeleton while loading and nothing at all if it fails or there is nothing to show.
 */
export default function SkillsInDemand() {
  const { data, loading, error } = useAsync(() => studentJobService.skillInsights())
  if (loading) return <CardSkeleton lines={5} />
  const rows = demandRows(data)
  if (error || rows.length === 0) return null
  const gaps = gapRows(data)
  const have = rows.filter((r) => r.have).length

  return (
    <section className="card p-5 sm:p-6" aria-labelledby="demand-h">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="demand-h" className="flex items-center gap-2 text-base font-semibold"><TrendingUp className="h-4 w-4 text-sky-500" aria-hidden /> Skills in demand</h2>
        <p className="text-xs text-slate-500">{data.openJobs ?? 0} open {Number(data.openJobs) === 1 ? 'job' : 'jobs'} &middot; you have {have} of the top {rows.length}</p>
      </div>
      <p className="mt-0.5 text-sm text-slate-500">What companies ask for most right now, across jobs you can still apply to.</p>

      <ul className="mt-4 space-y-3" aria-label="Most wanted skills">
        {rows.map((r) => (
          <li key={r.skill}>
            <div className="mb-1 flex items-center justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-1.5 font-medium text-slate-700">
                <span className="truncate">{r.skill}</span>
                {r.have && <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700"><Check className="h-3 w-3" aria-hidden /> You have this</span>}
              </span>
              <span className="shrink-0 text-xs text-slate-500">{jobsLabel(r.jobs)}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="meter" aria-label={`${r.skill}: ${jobsLabel(r.jobs)}`} aria-valuemin={0} aria-valuemax={Math.max(...rows.map((x) => x.jobs))} aria-valuenow={r.jobs}>
              <div className={`h-full rounded-full transition-all duration-700 ${r.have ? 'bg-emerald-500' : 'bg-sky-500'}`} style={{ width: `${r.pct}%` }} />
            </div>
          </li>
        ))}
      </ul>

      {gaps.length > 0 && (
        <div className="mt-6 rounded-xl bg-amber-50 p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-navy-900"><Flame className="h-4 w-4 text-amber-500" aria-hidden /> Skill gaps to close</h3>
          <ul className="mt-3 divide-y divide-amber-100" aria-label="Skill gaps">
            {gaps.map((g) => (
              <li key={g.skill} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 py-2 first:pt-0 last:pb-0">
                <span className="text-sm text-slate-700"><span className="font-semibold text-navy-900">{g.skill}</span> <span className="text-xs text-slate-500">&middot; {jobsLabel(g.jobs)}</span></span>
                <span className="flex gap-3 text-xs font-semibold">
                  <Link to={practiceLink([g.topic])} aria-label={`Practise ${g.topic} for ${g.skill}`} className="inline-flex items-center gap-1 text-sky-600 hover:underline"><Brain className="h-3.5 w-3.5" aria-hidden /> Practise</Link>
                  <Link to="/student/skills" aria-label={`Add ${g.skill} to your skills`} className="inline-flex items-center gap-1 text-sky-600 hover:underline"><Plus className="h-3.5 w-3.5" aria-hidden /> Add</Link>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
