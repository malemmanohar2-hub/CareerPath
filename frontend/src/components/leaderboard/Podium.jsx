import { Crown, Medal } from 'lucide-react'
import Avatar from '../Avatar'
import { badgeInfo, pointsLabel } from '../../utils/leaderboard'

const STYLE = {
  gold: { card: 'border-amber-300 bg-amber-50', icon: 'text-amber-600', base: 'bg-amber-200 text-amber-900', height: 'h-20 sm:h-24' },
  silver: { card: 'border-slate-300 bg-slate-50', icon: 'text-slate-500', base: 'bg-slate-200 text-slate-700', height: 'h-14 sm:h-16' },
  bronze: { card: 'border-orange-300 bg-orange-50', icon: 'text-orange-700', base: 'bg-orange-200 text-orange-900', height: 'h-10 sm:h-12' },
}

/** Small "You" tag. Text, not just colour. */
export function YouTag() {
  return <span className="ml-1.5 inline-block rounded-full bg-sky-600 px-1.5 py-px align-middle text-[10px] font-bold uppercase tracking-wide text-white">You</span>
}

/** Badge chips with the full wording available to everyone (title and screen readers). */
export function BadgeChips({ badges }) {
  if (!badges?.length) return null
  return (
    <ul className="flex flex-wrap gap-1" aria-label="Badges">
      {badges.map((b) => {
        const info = badgeInfo(b)
        return <li key={b} title={info.description || undefined} className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-800">{info.label}</li>
      })}
    </ul>
  )
}

function Winner({ row }) {
  return (
    <div className={`flex flex-col items-center text-center ${row.isYou ? 'rounded-xl ring-2 ring-sky-400' : ''} px-1 py-1`}>
      <Avatar name={row.displayName} size="md" rounded="full" />
      <p className="mt-1.5 max-w-full break-words text-sm font-semibold text-navy-900">{row.displayName}{row.isYou && <YouTag />}</p>
      <p className="max-w-full break-words text-[11px] text-slate-500">{row.department}</p>
      <p className="mt-0.5 text-sm font-extrabold tabular-nums text-navy-900">{pointsLabel(row.points)}</p>
      <div className="mt-1 flex justify-center"><BadgeChips badges={row.badges} /></div>
    </div>
  )
}

/**
 * The top three. Gold in the middle, silver left, bronze right. Each place has an icon AND words ("1st place, gold"), so no one has to tell the
 * colours apart. A tie puts several students on one place. `podium` comes from splitTop().
 */
export default function Podium({ podium }) {
  if (!podium.length) return null
  return (
    <section aria-label="Podium: top three" className="card p-4 sm:p-6">
      <ol className="grid items-end gap-2 sm:gap-4" style={{ gridTemplateColumns: `repeat(${podium.length}, minmax(0, 1fr))` }}>
        {podium.map((m) => {
          const s = STYLE[m.key]
          const Icon = m.key === 'gold' ? Crown : Medal
          return (
            <li key={m.key} aria-label={`${m.place} place, ${m.label.toLowerCase()}`} className="min-w-0">
              <div className={`rounded-t-2xl border border-b-0 px-1.5 pb-3 pt-3 ${s.card}`}>
                <p className={`flex flex-wrap items-center justify-center gap-x-1.5 text-xs font-bold uppercase tracking-wide ${s.icon}`}>
                  <Icon className="h-4 w-4" aria-hidden />{m.place} · {m.label}
                </p>
                <ul className="mt-2 space-y-2">
                  {m.rows.map((r) => <li key={`${r.displayName}-${r.department}-${r.points}-${r.isYou}`}><Winner row={r} /></li>)}
                </ul>
              </div>
              <div className={`flex items-center justify-center rounded-b-lg text-2xl font-black tabular-nums ${s.base} ${s.height}`} aria-hidden>{m.rank}</div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

/** Ranks 4 and below. The signed-in student's row is highlighted and marked "You". */
export function RankedList({ rows }) {
  if (!rows.length) return null
  return (
    <ol className="card divide-y divide-slate-100 overflow-hidden" aria-label="Ranked students">
      {rows.map((r, i) => (
        <li key={`${r.rank}-${i}`} className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 ${r.isYou ? 'bg-sky-50 ring-1 ring-inset ring-sky-200' : ''}`}
          aria-current={r.isYou ? 'true' : undefined}>
          <span className="w-8 shrink-0 text-center text-sm font-bold tabular-nums text-slate-500" aria-label={`Rank ${r.rank}`}>{r.rank}</span>
          <Avatar name={r.displayName} size="sm" rounded="full" />
          <div className="min-w-0 flex-1 basis-40">
            <p className="truncate text-sm font-semibold text-navy-900">{r.displayName}{r.isYou && <YouTag />}</p>
            <p className="truncate text-xs text-slate-500">{r.department}</p>
          </div>
          <BadgeChips badges={r.badges} />
          <p className="ml-auto text-sm font-extrabold tabular-nums text-navy-900">{pointsLabel(r.points)}</p>
        </li>
      ))}
    </ol>
  )
}
