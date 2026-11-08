import { BadgeCheck, CheckCircle2, Send, ShieldAlert, UserCheck } from 'lucide-react'
import Avatar from '../Avatar'
import Badge from '../Badge'
import Button from '../Button'
import ScoreRing from '../ScoreRing'
import { isInvitable, previewSkills, verdictMeta } from '../../utils/bestFit'

const MATCHED_SHOWN = 6
const MISSING_SHOWN = 4

function Chips({ skills, limit, tone, label }) {
  const { shown, more } = previewSkills(skills, limit)
  if (!shown.length) return null
  const chip = tone === 'match' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
  return (
    <div className="min-w-0">
      <p className="mb-1 text-xs font-semibold text-slate-500">{label}</p>
      <ul className="flex flex-wrap gap-1.5" aria-label={label}>
        {shown.map((s) => <li key={s} className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${chip}`}>{s}</li>)}
        {more > 0 && <li className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">+{more} more</li>}
      </ul>
    </div>
  )
}

/** One ranked student. Shows what a company may see (the same facts as candidate search) plus the fit score; never contact details. */
export default function BestFitCard({ item, rank, onView, onInvite }) {
  const verdict = verdictMeta(item.verdict)
  const canInvite = isInvitable(item)
  return (
    <article className="card p-4 sm:p-5" aria-label={item.name}>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-60 items-start gap-3">
          <span className="mt-2 w-6 shrink-0 text-center text-sm font-bold tabular-nums text-slate-500" aria-label={`Rank ${rank}`}>#{rank}</span>
          <Avatar name={item.name} size="md" rounded="full" />
          <div className="min-w-0">
            <h3 className="truncate text-base font-semibold text-navy-900">{item.name}</h3>
            <p className="text-xs text-slate-500">
              {item.department}{item.graduationYear ? ` · Class of ${item.graduationYear}` : ''} · CGPA {item.cgpa ?? '-'}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {!item.eligible && <Badge tone="warning"><ShieldAlert className="mr-1 h-3 w-3" aria-hidden />Not eligible</Badge>}
              {item.alreadyApplied && <Badge tone="info"><UserCheck className="mr-1 h-3 w-3" aria-hidden />Already applied</Badge>}
              {item.alreadyInvited && <Badge tone="success"><CheckCircle2 className="mr-1 h-3 w-3" aria-hidden />Invited</Badge>}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <ScoreRing value={item.score} size={60} stroke={6} unit="" textClass="text-lg" label={`Fit score for ${item.name}`} />
          <div>
            <Badge tone={verdict.tone}>{verdict.label}</Badge>
            <p className="mt-1 text-xs text-slate-500">Score {item.score} of 100</p>
          </div>
        </div>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Chips skills={item.matchedSkills} limit={MATCHED_SHOWN} tone="match" label="Matched skills" />
        <Chips skills={item.missingSkills} limit={MISSING_SHOWN} tone="missing" label="Missing skills" />
      </div>
      {!item.matchedSkills?.length && !item.missingSkills?.length && (
        <p className="mt-3 text-xs text-slate-500">This job lists no specific skills, so the score reflects eligibility only.</p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => onView(item)} aria-label={`View profile of ${item.name}`}>View profile</Button>
        {canInvite ? (
          <Button className="!px-3 !py-1.5" onClick={() => onInvite(item)} aria-label={`Invite ${item.name} to apply`}><Send className="h-4 w-4" aria-hidden />Invite</Button>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-1 text-sm font-medium text-slate-500">
            <BadgeCheck className="h-4 w-4" aria-hidden />{item.alreadyInvited ? 'Invitation sent' : 'Applied already'}
          </span>
        )}
      </div>
    </article>
  )
}
