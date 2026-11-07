import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Brain, CheckCircle2, Play, Sparkles, Trophy } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import LoadState from '../../components/LoadState'
import Alert from '../../components/Alert'
import Button from '../../components/Button'
import EmptyState from '../../components/EmptyState'
import PracticeRunner from '../../components/PracticeRunner'
import PracticeResults from '../../components/PracticeResults'
import AchievementsPanel from '../../components/AchievementsPanel'
import Confetti from '../../components/Confetti'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { practiceService } from '../../services/practiceService'
import { parseApiError } from '../../services/api'
import { CELEBRATE_AT, COUNTS, DIFFICULTIES, bestScore, historyEntry, loadHistory, matchTopics, saveSession, topicsLabel } from '../../utils/practice'
import { claimNewBadges, loadSessions, mergeSessions, recordSession, seedShown } from '../../utils/achievements'

const DIFFICULTY_KEY = { ANY: 'total', MEDIUM: 'medium', HARD: 'hard' }
const dateLabel = (iso) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

/** A group of mutually exclusive choices rendered as chips or a segmented control. */
function Choice({ label, options, value, onChange, segmented = false }) {
  return (
    <div role="radiogroup" aria-label={label} className={segmented ? 'inline-flex gap-1 rounded-xl bg-slate-100 p-1' : 'flex flex-wrap gap-2'}>
      {options.map((o) => {
        const on = value === o.value
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.value)}
            className={segmented
              ? `rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors ${on ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500 hover:text-navy-800'}`
              : `min-w-[3.25rem] rounded-xl border px-4 py-2 text-sm font-semibold transition-colors ${on ? 'border-sky-500 bg-sky-50 text-sky-700 ring-2 ring-sky-200' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'}`}>
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

function Progress({ history }) {
  const best = bestScore(history)
  return (
    <section className="card p-5 sm:p-6" aria-labelledby="progress-h">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="progress-h" className="flex items-center gap-2 text-base font-semibold"><Trophy className="h-4 w-4 text-amber-500" aria-hidden /> Your progress</h2>
        {best != null && <p className="text-sm text-slate-600">Best score <span className="font-bold text-navy-900">{best}%</span></p>}
      </div>
      {history.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">Your last 10 practice sessions will show up here, so you can watch your score climb.</p>
      ) : (
        <ol className="mt-4 flex gap-3 overflow-x-auto pb-1" aria-label="Recent sessions">
          {history.map((h, i) => (
            <li key={`${h.at}-${i}`} className="w-36 shrink-0 rounded-xl border border-slate-200 bg-white p-3">
              <p className="text-xs text-slate-500">{dateLabel(h.at)}</p>
              <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-navy-900">{h.percent}%</p>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden>
                <div className={`h-full rounded-full ${h.percent >= 80 ? 'bg-emerald-500' : h.percent >= 50 ? 'bg-sky-500' : 'bg-amber-500'}`} style={{ width: `${h.percent}%` }} />
              </div>
              <p className="mt-1.5 truncate text-xs text-slate-500" title={h.topics.join(', ')}>{topicsLabel(h.topics, 1)}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function Setup({ topics, defaults, history, sessions, onStart }) {
  const [selected, setSelected] = useState(() => new Set(defaults.topics))
  const [count, setCount] = useState(defaults.count)
  const [difficulty, setDifficulty] = useState(defaults.difficulty)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const toggle = (name) => setSelected((prev) => { const next = new Set(prev); if (next.has(name)) next.delete(name); else next.add(name); return next })
  const field = DIFFICULTY_KEY[difficulty]
  const pool = topics.filter((t) => selected.size === 0 || selected.has(t.topic)).reduce((sum, t) => sum + (Number(t[field]) || 0), 0)

  const start = async () => {
    setBusy(true)
    setError(null)
    const chosen = [...selected]
    try {
      const session = await practiceService.startSession({ topics: chosen, count, difficulty })
      if (!session?.questions?.length) { setError('No questions matched those choices. Try other topics or a different difficulty.'); return }
      onStart(session.questions, chosen, { topics: chosen, count, difficulty })
    } catch (e) {
      setError(parseApiError(e).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <Progress history={history} />
      <AchievementsPanel sessions={sessions} />

      <section className="card p-5 sm:p-6" aria-labelledby="topics-h">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="topics-h" className="text-base font-semibold">1. Pick topics</h2>
          <p className="text-xs text-slate-500">{selected.size === 0 ? 'Nothing picked: you will get a mix of every topic.' : `${selected.size} selected`}</p>
        </div>
        <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {topics.map((t) => {
            const on = selected.has(t.topic)
            return (
              <li key={t.topic}>
                <button type="button" aria-pressed={on} onClick={() => toggle(t.topic)}
                  className={`card-hover flex h-full w-full flex-col rounded-2xl border p-4 text-left ${on ? 'border-sky-500 bg-sky-50 ring-2 ring-sky-200' : 'border-slate-200 bg-white'}`}>
                  <span className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold text-navy-900">{t.topic}</span>
                    <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${on ? 'border-sky-500 bg-sky-500 text-white' : 'border-slate-300'}`} aria-hidden>
                      {on && <CheckCircle2 className="h-3.5 w-3.5" />}
                    </span>
                  </span>
                  <span className="mt-2 text-xs text-slate-500">{t.total} questions</span>
                  <span className="mt-auto flex gap-1.5 pt-3 text-[11px] font-semibold">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{t.medium} medium</span>
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800">{t.hard} hard</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="card p-5 sm:p-6" aria-labelledby="count-h">
          <h2 id="count-h" className="text-base font-semibold">2. How many questions?</h2>
          <div className="mt-4"><Choice label="Number of questions" options={COUNTS.map((n) => ({ value: n, label: String(n) }))} value={count} onChange={setCount} /></div>
        </section>
        <section className="card p-5 sm:p-6" aria-labelledby="diff-h">
          <h2 id="diff-h" className="text-base font-semibold">3. Difficulty</h2>
          <div className="mt-4"><Choice segmented label="Difficulty" options={DIFFICULTIES} value={difficulty} onChange={setDifficulty} /></div>
        </section>
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {pool > 0 && pool < count && <Alert tone="info">Only {pool} {pool === 1 ? 'question matches' : 'questions match'} these choices, so the session will be shorter than {count}.</Alert>}
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={start} loading={busy} className="!px-6 !py-3"><Play className="h-4 w-4" aria-hidden /> Start practice</Button>
        <p className="text-sm text-slate-500">Untimed. Your answers are checked when you finish, and nothing is stored on the server.</p>
      </div>
    </div>
  )
}

/** Aptitude practice: set up a session, answer one question per screen, then review everything. */
export default function Practice() {
  useDocumentTitle('Aptitude practice')
  const topicsState = useAsync(practiceService.topics)
  const [phase, setPhase] = useState('setup') // setup | running | results
  const [questions, setQuestions] = useState([])
  const [result, setResult] = useState(null)
  const [elapsed, setElapsed] = useState(null)
  const [sessionTopics, setSessionTopics] = useState([])
  const [defaults, setDefaults] = useState({ topics: [], count: 10, difficulty: 'ANY' })
  const [setupKey, setSetupKey] = useState(0)
  const [history, setHistory] = useState(() => loadHistory())
  const [sessions, setSessions] = useState(() => loadSessions())
  const [unlocked, setUnlocked] = useState([]) // badges earned by the session that just finished
  const [burst, setBurst] = useState(false)
  // `?topics=A,B` (from a job's "Practice for this job" button) pre-selects topics once; after the first session the student's own choice wins
  const [params] = useSearchParams()
  const [queryUsed, setQueryUsed] = useState(false)

  // Whatever was earned before this feature existed counts as already seen, so only new badges are celebrated.
  useEffect(() => { seedShown(loadSessions()) }, [])

  const top = useRef(null)
  const toTop = () => top.current?.scrollIntoView?.({ block: 'start' }) // jsdom has no scrollIntoView, hence the optional call

  const topics = useMemo(() => (Array.isArray(topicsState.data) ? topicsState.data : []), [topicsState.data])
  const setupDefaults = useMemo(
    () => (queryUsed ? defaults : { ...defaults, topics: matchTopics(params.get('topics'), topics) }),
    [queryUsed, defaults, params, topics],
  )

  const onStart = (qs, chosen, settings) => {
    setQuestions(qs)
    setSessionTopics(chosen)
    setDefaults(settings)
    setQueryUsed(true)
    setUnlocked([])
    setPhase('running')
    toTop()
  }
  const onResult = (r, ms) => {
    setResult(r)
    setElapsed(ms)
    const entry = historyEntry(r, sessionTopics.length ? sessionTopics : [...new Set((r.byTopic || []).map((t) => t.topic))])
    setHistory(saveSession(entry))
    recordSession(entry) // the long log behind streaks and badges
    const all = mergeSessions(loadSessions(), [entry]) // merged again, so the session counts even when storage is blocked
    setSessions(all)
    const fresh = claimNewBadges(all)
    setUnlocked(fresh)
    setBurst(fresh.length > 0 && Number(r.percent) < CELEBRATE_AT) // the results page already throws confetti for a high score
    setPhase('results')
    toTop()
  }
  const backToSetup = (nextTopics) => {
    if (nextTopics) setDefaults((d) => ({ ...d, topics: nextTopics }))
    setQueryUsed(true)
    setSetupKey((k) => k + 1)
    setPhase('setup')
    toTop()
  }

  return (
    <>
      <div ref={top} className="scroll-mt-20" />
      <PageHeader title="Aptitude practice"
        subtitle="Sharpen quantitative, logical, verbal and coding aptitude with the same question bank recruiters build exams from. Unlimited tries, instant explanations." />
      {phase === 'setup' && (
        <LoadState loading={topicsState.loading} error={topicsState.error} onRetry={topicsState.reload}>
          {topics.length === 0
            ? <EmptyState icon={Brain} title="No practice questions yet" description="The question bank is empty right now. Please check back soon." />
            : <Setup key={setupKey} topics={topics} defaults={setupDefaults} history={history} sessions={sessions} onStart={onStart} />}
        </LoadState>
      )}
      {phase === 'running' && <PracticeRunner questions={questions} onResult={onResult} onQuit={() => backToSetup()} />}
      {phase === 'results' && result && (
        <>
          {unlocked.length > 0 && (
            <div role="status" className="card mb-6 flex animate-pop-in flex-wrap items-center gap-3 border-amber-200 bg-amber-50 p-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-600"><Sparkles className="h-5 w-5" aria-hidden /></span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-navy-900">{unlocked.length === 1 ? 'New badge unlocked' : `${unlocked.length} new badges unlocked`}</p>
                <p className="text-sm text-slate-600">{unlocked.map((b) => b.title).join(', ')}</p>
              </div>
            </div>
          )}
          <PracticeResults result={result} elapsedMs={elapsed} onAgain={() => backToSetup()} onRetryWeak={(weak) => backToSetup(weak)} />
          {burst && <Confetti onDone={() => setBurst(false)} />}
        </>
      )}
    </>
  )
}
