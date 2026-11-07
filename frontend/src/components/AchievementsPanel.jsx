import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { CalendarCheck, Compass, Crown, Flame, Lock, Medal, Rocket, Target, Zap } from 'lucide-react'
import { achievementSummary } from '../utils/achievements'
import { formatDate } from '../utils/files'

const ICONS = { rocket: Rocket, medal: Medal, target: Target, crown: Crown, compass: Compass, flame: Flame, zap: Zap, check: CalendarCheck }
const TONES = {
  first: 'from-sky-100 to-sky-50 text-sky-600',
  five: 'from-violet-100 to-violet-50 text-violet-600',
  score80: 'from-emerald-100 to-emerald-50 text-emerald-600',
  perfect: 'from-amber-100 to-amber-50 text-amber-600',
  alltopics: 'from-rose-100 to-rose-50 text-rose-600',
  streak3: 'from-amber-100 to-amber-50 text-amber-600',
  streak7: 'from-violet-100 to-violet-50 text-violet-600',
}
const LOCKED = 'bg-slate-100 text-slate-400'

export const days = (n) => `${n} ${n === 1 ? 'day' : 'days'}`

/** One line about the streak that says what to do next, so the number is never just a number. */
export function streakMessage({ current, practicedToday, best }) {
  if (current === 0) return best > 0 ? 'Your streak ended. Practise today to start a new one.' : 'Practise today to start your streak.'
  if (practicedToday) return current >= 7 ? 'A full week and counting. Superb.' : 'Done for today. Come back tomorrow to keep it going.'
  return 'Practise today to keep your streak alive.'
}

function StreakFlame({ current, size = 'lg' }) {
  const lit = current > 0
  return (
    <span className={`relative flex shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${size === 'lg' ? 'h-14 w-14' : 'h-9 w-9 rounded-xl'} ${lit ? 'from-amber-100 to-amber-50 text-amber-500' : LOCKED}`}>
      <Flame className={size === 'lg' ? 'h-7 w-7' : 'h-5 w-5'} aria-hidden fill={lit ? 'currentColor' : 'none'} />
    </span>
  )
}

function BadgeTile({ badge }) {
  const Icon = ICONS[badge.icon] || Medal
  return (
    <li
      aria-label={badge.earned ? `${badge.title}, earned ${formatDate(badge.earnedAt)}` : `${badge.title}, locked. ${badge.hint}`}
      className={`flex items-start gap-3 rounded-xl border p-3 ${badge.earned ? 'border-slate-200 bg-white' : 'border-dashed border-slate-200 bg-slate-50'}`}
    >
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${badge.earned ? `bg-gradient-to-br ${TONES[badge.id] || TONES.first}` : LOCKED}`}>
        {badge.earned ? <Icon className="h-5 w-5" aria-hidden /> : <Lock className="h-4 w-4" aria-hidden />}
      </span>
      <div className="min-w-0">
        <p className={`text-sm font-semibold ${badge.earned ? 'text-navy-900' : 'text-slate-500'}`}>{badge.title}</p>
        <p className="mt-0.5 text-xs text-slate-500">{badge.earned ? `Earned ${formatDate(badge.earnedAt)}` : badge.hint}</p>
      </div>
    </li>
  )
}

/**
 * Practice streak and badges. `sessions` come from utils/achievements.loadSessions().
 * `compact` is the one-line strip for the dashboard; the full version is a flame, the streak numbers and the badge grid.
 */
export default function AchievementsPanel({ sessions, compact = false, now }) {
  const summary = useMemo(() => achievementSummary(sessions, now), [sessions, now])
  const { streak, badges, earnedCount, total } = summary

  if (compact) {
    return (
      <Link to="/student/practice" aria-label={`Practice streak ${days(streak.current)}, ${earnedCount} of ${total} badges earned. Open practice.`}
        className="card card-hover flex flex-wrap items-center gap-x-5 gap-y-3 p-4">
        <span className="flex items-center gap-3">
          <StreakFlame current={streak.current} size="sm" />
          <span>
            <span className="block text-sm font-semibold text-navy-900">{streak.current > 0 ? `${days(streak.current)} streak` : 'No streak yet'}</span>
            <span className="block text-xs text-slate-500">{streakMessage(streak)}</span>
          </span>
        </span>
        <span className="ml-auto flex items-center gap-2" aria-hidden>
          {badges.map((b) => {
            const Icon = ICONS[b.icon] || Medal
            return (
              <span key={b.id} title={b.earned ? b.title : `${b.title} (locked)`}
                className={`flex h-8 w-8 items-center justify-center rounded-lg ${b.earned ? `bg-gradient-to-br ${TONES[b.id] || TONES.first}` : LOCKED}`}>
                {b.earned ? <Icon className="h-4 w-4" /> : <Lock className="h-3.5 w-3.5" />}
              </span>
            )
          })}
          <span className="ml-1 text-xs font-semibold text-slate-600">{earnedCount}/{total}</span>
        </span>
      </Link>
    )
  }

  return (
    <section className="card p-5 sm:p-6" aria-labelledby="ach-h">
      <div className="flex flex-wrap items-center gap-4">
        <StreakFlame current={streak.current} />
        <div className="min-w-0 flex-1">
          <h2 id="ach-h" className="text-base font-semibold">Streak and badges</h2>
          <p className="mt-0.5 text-sm text-slate-500">{streakMessage(streak)}</p>
        </div>
        <dl className="flex gap-6 text-center">
          <div><dt className="text-xs text-slate-500">Current streak</dt><dd className="text-2xl font-extrabold tabular-nums text-navy-900">{days(streak.current)}</dd></div>
          <div><dt className="text-xs text-slate-500">Best streak</dt><dd className="text-2xl font-extrabold tabular-nums text-navy-900">{days(streak.best)}</dd></div>
        </dl>
      </div>
      <p className="mt-5 text-xs font-semibold uppercase tracking-wide text-slate-500">Badges &middot; {earnedCount} of {total} earned</p>
      <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Badges">
        {badges.map((b) => <BadgeTile key={b.id} badge={b} />)}
      </ul>
    </section>
  )
}
