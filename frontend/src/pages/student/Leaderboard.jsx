import { useCallback, useEffect, useRef, useState } from 'react'
import { Info, Trophy, Users } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import Alert from '../../components/Alert'
import Button from '../../components/Button'
import EmptyState from '../../components/EmptyState'
import { CardSkeleton } from '../../components/Skeleton'
import Podium, { RankedList } from '../../components/leaderboard/Podium'
import PrivacyPanel from '../../components/leaderboard/PrivacyPanel'
import Segmented from '../../components/leaderboard/Segmented'
import YourRank, { JoinCard } from '../../components/leaderboard/YourRank'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { parseApiError } from '../../services/api'
import { leaderboardService } from '../../services/leaderboardService'
import { DEFAULT_PERIOD, DEFAULT_SCOPE, PERIODS, POINT_RULES, SCOPES, periodLabel, scopeLabel, splitTop } from '../../utils/leaderboard'

function HowPointsWork({ period }) {
  return (
    <details className="card p-5 sm:p-6">
      <summary className="flex cursor-pointer items-center gap-2 text-base font-semibold"><Info className="h-4 w-4 text-sky-600" aria-hidden />How points work</summary>
      <p className="mt-3 text-sm text-slate-600">Points come only from results the platform itself records, so they cannot be faked. Practice sessions are private and do not count.</p>
      <ul className="mt-3 space-y-2 text-sm text-slate-600">
        {POINT_RULES.map((r) => (
          <li key={r.key}><strong className="text-navy-900">{r.label}.</strong> {r.rule}{r.allTimeOnly && period === 'week' ? ' Not counted on the weekly board.' : ''}</li>
        ))}
        <li><strong className="text-navy-900">This week</strong> means the last 7 days.</li>
      </ul>
    </details>
  )
}

/**
 * The opt-in leaderboard. The top list is visible to every student; only students who switched "Show me on the leaderboard" on appear in it.
 * Off by default. Choosing scope or period refetches; joining or leaving refetches too, so the page always shows what others see.
 */
export default function Leaderboard() {
  useDocumentTitle('Leaderboard')
  const toast = useToast()
  const [scope, setScope] = useState(DEFAULT_SCOPE)
  const [period, setPeriod] = useState(DEFAULT_PERIOD)
  const [state, setState] = useState({ data: null, loading: true, error: null })
  const [saving, setSaving] = useState(false)
  const [switchError, setSwitchError] = useState(null)
  const [tick, setTick] = useState(0)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  useEffect(() => {
    let current = true
    setState((s) => ({ ...s, loading: true, error: null }))
    leaderboardService.get({ scope, period })
      .then((data) => { if (current && alive.current) setState({ data, loading: false, error: null }) })
      .catch((e) => { if (current && alive.current) setState((s) => ({ data: s.data, loading: false, error: parseApiError(e).message })) })
    return () => { current = false }
  }, [scope, period, tick])

  const reload = useCallback(() => setTick((t) => t + 1), [])

  const changeOptIn = async (next) => {
    setSaving(true)
    setSwitchError(null)
    try {
      await leaderboardService.setOptIn(next)
      setState((st) => (st.data ? { ...st, data: { ...st.data, optedIn: next, you: next ? st.data.you : null } } : st)) // show the new state now, the refetch fills in the rank
      toast.success(next ? 'You are on the leaderboard.' : 'You left the leaderboard.')
      reload()
    } catch (e) {
      const message = parseApiError(e).message
      setSwitchError(message)
      toast.error(message)
    } finally {
      if (alive.current) setSaving(false)
    }
  }

  const { data, loading, error } = state
  const optedIn = !!data?.optedIn
  const { podium, rest } = splitTop(data?.top)

  return (
    <>
      <PageHeader title="Leaderboard" subtitle="See who is leading at your college. Only students who chose to join are shown, by first name and last initial." />

      <div className="space-y-6">
        <PrivacyPanel optedIn={optedIn} busy={saving || (loading && !data)} onChange={changeOptIn} error={switchError} />

        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <Segmented label="Show students from" options={SCOPES} value={scope} onChange={setScope} />
          <Segmented label="Time period" options={PERIODS} value={period} onChange={setPeriod} />
        </div>

        {error && (
          <Alert tone="error" title="The leaderboard is not available right now">
            <p>{error}</p>
            <Button variant="secondary" className="mt-3 !py-1.5" onClick={reload}>Try again</Button>
          </Alert>
        )}

        {loading && !data && <div role="status" aria-label="Loading the leaderboard" className="space-y-4"><CardSkeleton lines={3} /><CardSkeleton lines={4} /></div>}

        {data && (
          <div aria-busy={loading || undefined} className="space-y-6">
            {!optedIn && <JoinCard onJoin={() => changeOptIn(true)} busy={saving} />}
            {optedIn && data.you && <YourRank you={data.you} scope={data.scope} period={data.period} />}
            {optedIn && !data.you && <CardSkeleton lines={3} />}

            {data.top.length === 0 ? (
              <EmptyState icon={Users} title={data.period === 'week' ? "No one is on this week's board yet" : 'No one is on the all-time board yet'}
                description={`${scopeLabel(data.scope)}: nobody has joined and earned points here so far. Joining is optional. Be the first to finish a mock interview or an exam.`} />
            ) : (
              <section aria-labelledby="lb-top-h" className="space-y-4">
                <h2 id="lb-top-h" className="flex items-center gap-2 text-base font-semibold"><Trophy className="h-4 w-4 text-amber-600" aria-hidden />Top students · {scopeLabel(data.scope)} · {periodLabel(data.period)}</h2>
                <Podium podium={podium} />
                <RankedList rows={rest} />
              </section>
            )}
          </div>
        )}

        <HowPointsWork period={period} />
      </div>
    </>
  )
}
