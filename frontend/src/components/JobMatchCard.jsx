import { Link } from 'react-router-dom'
import { Brain, Check, CircleCheck, Plus, Sparkles, Target } from 'lucide-react'
import Badge from './Badge'
import ScoreRing from './ScoreRing'
import { CardSkeleton } from './Skeleton'
import { normalizeMatch, practiceLink, verdictMeta } from '../utils/jobMatch'

function Chips({ label, children }) {
  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</h3>
      <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={label}>{children}</ul>
    </div>
  )
}

const chip = 'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium'

/**
 * "Your match" for one job (GET /students/jobs/{id}/match). Pass the raw answer as `match`, or `loading` while it is on its way.
 * It renders nothing at all when there is no answer, so a failed request never leaves a hole or an error on the page.
 */
export default function JobMatchCard({ match: raw, loading = false }) {
  if (loading) return <div role="status" aria-label="Checking your match"><CardSkeleton lines={4} /></div>
  const match = normalizeMatch(raw)
  if (!match) return null
  const verdict = verdictMeta(match.verdict, match.score)

  return (
    <section className="card animate-pop-in p-5" aria-labelledby="match-h">
      <div className="flex items-center justify-between gap-3">
        <h2 id="match-h" className="flex items-center gap-2 text-base font-semibold"><Target className="h-4 w-4 text-sky-500" aria-hidden /> Your match</h2>
        <Badge tone={verdict.tone}>{verdict.label}</Badge>
      </div>

      <div className="mt-4 flex items-center gap-4">
        <ScoreRing value={match.score} size={104} stroke={10} label="Match score" caption="match" />
        <p className="min-w-0 flex-1 text-sm font-medium text-slate-700">{match.headline || 'Here is how your skills compare with this job.'}</p>
      </div>

      <div className="mt-5 space-y-4">
        {match.matched.length > 0 && (
          <Chips label="Skills you have">
            {match.matched.map((s) => <li key={s} className={`${chip} bg-emerald-100 text-emerald-700`}><Check className="h-3 w-3" aria-hidden /> {s}</li>)}
          </Chips>
        )}
        {match.missing.length > 0 && (
          <Chips label="Required skills to add">
            {match.missing.map((s) => (
              <li key={s}>
                <Link to="/student/skills" aria-label={`Add ${s} to your skills`} className={`${chip} bg-amber-100 text-amber-800 transition-colors hover:bg-amber-200`}>
                  <Plus className="h-3 w-3" aria-hidden /> {s}
                </Link>
              </li>
            ))}
          </Chips>
        )}
        {match.bonus.length > 0 && (
          <Chips label="Bonus skills you have">
            {match.bonus.map((s) => <li key={s} className={`${chip} bg-sky-100 text-sky-700`}><Sparkles className="h-3 w-3" aria-hidden /> {s}</li>)}
          </Chips>
        )}
      </div>

      {match.tips.length > 0 && (
        <div className="mt-5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">How to improve</h3>
          <ul className="mt-2 space-y-2" aria-label="Tips">
            {match.tips.map((t) => (
              <li key={t} className="flex items-start gap-2 text-sm text-slate-700"><CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden /> <span>{t}</span></li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-5 flex flex-wrap gap-2">
        <Link to={practiceLink(match.practiceTopics)} className="btn btn-primary !py-2"><Brain className="h-4 w-4" aria-hidden /> Practice for this job</Link>
        <Link to="/student/skills" className="btn btn-secondary !py-2"><Plus className="h-4 w-4" aria-hidden /> Add skills</Link>
      </div>
    </section>
  )
}
