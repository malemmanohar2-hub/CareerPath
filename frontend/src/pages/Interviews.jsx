import { useMemo, useState } from 'react'
import { CalendarCheck, CalendarClock, CalendarDays, CheckCircle2, RefreshCw } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import StatCard from '../components/StatCard'
import InterviewCalendar from '../components/InterviewCalendar'
import InterviewCard from '../components/InterviewCard'
import InterviewFormModal from '../components/InterviewFormModal'
import FeedbackModal from '../components/FeedbackModal'
import ReasonDialog from '../components/ReasonDialog'
import LoadState from '../components/LoadState'
import EmptyState from '../components/EmptyState'
import Button from '../components/Button'
import CalendarDownloadButton from '../components/CalendarDownloadButton'
import { ConfirmDialog } from '../components/Modal'
import useAsync from '../hooks/useAsync'
import useDocumentTitle from '../hooks/useDocumentTitle'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { interviewService } from '../services/interviewService'
import { parseApiError } from '../services/api'
import { dayKey, formatDayLong, groupByDay } from '../utils/calendar'

const LIVE = ['SCHEDULED', 'RESCHEDULED', 'RESCHEDULE_REQUESTED']
const COPY = {
  STUDENT: { title: 'Interview schedule', subtitle: 'Your upcoming interviews, with links and instructions.', audience: 'student' },
  RECRUITER: { title: 'Interview management', subtitle: 'Schedule, reschedule and review interviews. New interviews are scheduled from the Applications page.', audience: 'recruiter' },
  ADMIN: { title: 'Interview management', subtitle: 'All interviews across companies (read-only).', audience: 'admin' },
}

/** One page for all three roles: calendar + day list + upcoming list. Actions depend on the role. */
export default function Interviews() {
  const { user } = useAuth()
  const copy = COPY[user.role]
  useDocumentTitle(copy.title)
  const toast = useToast()
  const { data, loading, error, reload } = useAsync(interviewService.mine)
  const [month, setMonth] = useState(() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), 1) })
  const [selected, setSelected] = useState(() => dayKey(new Date()))
  const [editing, setEditing] = useState(null)
  const [feedbackFor, setFeedbackFor] = useState(null)
  const [cancelling, setCancelling] = useState(null)
  const [rescheduling, setRescheduling] = useState(null)
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState(null) // which summary card is open: 'upcoming' | 'today' | 'reschedules' | 'completed'

  const list = data || []
  const byDay = useMemo(() => groupByDay(list, (i) => i.scheduledStart), [list])
  const dayItems = byDay[selected] || []
  const now = new Date()
  const allUpcoming = list.filter((i) => LIVE.includes(i.status) && new Date(i.scheduledStart) > now)
  const upcoming = allUpcoming.slice(0, 6)
  const stats = {
    upcoming: allUpcoming.length,
    today: list.filter((i) => i.status !== 'CANCELLED' && dayKey(i.scheduledStart) === dayKey(now)).length,
    reschedules: list.filter((i) => i.status === 'RESCHEDULE_REQUESTED').length,
    completed: list.filter((i) => i.status === 'COMPLETED').length,
  }

  const groups = {
    upcoming: { title: 'All upcoming interviews', items: allUpcoming },
    today: { title: 'Today', items: list.filter((i) => i.status !== 'CANCELLED' && dayKey(i.scheduledStart) === dayKey(now)) },
    reschedules: { title: 'Reschedule requests', items: list.filter((i) => i.status === 'RESCHEDULE_REQUESTED') },
    completed: { title: 'Completed interviews', items: list.filter((i) => i.status === 'COMPLETED') },
  }
  const open = view && groups[view]
  const pick = (v) => setView((cur) => (cur === v ? null : v))

  const act = async (fn, ok) => {
    setBusy(true)
    try { await fn(); toast.success(ok); reload(); return true } catch (e) { toast.error(parseApiError(e).message); return false } finally { setBusy(false) }
  }
  const started = (i) => new Date(i.scheduledStart) <= new Date()

  const actionsFor = (i) => {
    if (user.role === 'STUDENT') {
      return (i.status === 'SCHEDULED' || i.status === 'RESCHEDULED') && !started(i)
        ? <Button variant="secondary" className="!py-1.5" onClick={() => setRescheduling(i)}>Request reschedule</Button> : null
    }
    if (user.role !== 'RECRUITER') return null
    return (
      <>
        {LIVE.includes(i.status) && <Button variant="secondary" className="!py-1.5" onClick={() => setEditing(i)}>{i.status === 'RESCHEDULE_REQUESTED' ? 'Reschedule' : 'Edit'}</Button>}
        {i.status !== 'CANCELLED' && started(i) && i.feedback.length === 0 && <Button className="!py-1.5" onClick={() => setFeedbackFor(i)}>Add feedback</Button>}
        {LIVE.includes(i.status) && started(i) && <Button variant="ghost" className="!py-1.5" onClick={() => act(() => interviewService.setStatus(i.id, 'NO_SHOW'), 'Marked as no-show.')}>No-show</Button>}
        {LIVE.includes(i.status) && <Button variant="ghost" className="!py-1.5 !text-red-600" onClick={() => setCancelling(i)}>Cancel</Button>}
      </>
    )
  }

  const card = (i) => <InterviewCard key={i.id} interview={i} audience={copy.audience} actions={actionsFor(i)} />

  return (
    <>
      <PageHeader title={copy.title} subtitle={copy.subtitle} actions={<CalendarDownloadButton />} />
      <LoadState loading={loading} error={error} onRetry={reload}>
        {list.length === 0 ? (
          <EmptyState icon={CalendarClock} title="No interviews yet"
            description={user.role === 'STUDENT' ? 'When a recruiter schedules an interview you will see it here and get a notification.' : 'Interviews appear here once they are scheduled.'} />
        ) : (
          <div className="space-y-6">
            <section aria-label="Interview summary" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard icon={CalendarClock} label="Upcoming" value={stats.upcoming} tone="blue" onClick={() => pick('upcoming')} active={view === 'upcoming'} />
              <StatCard icon={CalendarDays} label="Today" value={stats.today} tone="violet" onClick={() => pick('today')} active={view === 'today'} />
              <StatCard icon={RefreshCw} label="Reschedule requests" value={stats.reschedules} tone="amber" onClick={() => pick('reschedules')} active={view === 'reschedules'} />
              <StatCard icon={CheckCircle2} label="Completed" value={stats.completed} tone="green" onClick={() => pick('completed')} active={view === 'completed'} />
            </section>
            {open && (
              <section aria-labelledby="view-h">
                <h2 id="view-h" className="mb-3 text-base font-semibold">{open.title} <span className="font-normal text-slate-500">({open.items.length})</span></h2>
                {open.items.length === 0
                  ? <p className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-6 text-center text-sm text-slate-500">Nothing here right now. Click the card again to close this list.</p>
                  : <div className="grid grid-cols-1 gap-3 md:grid-cols-2">{open.items.map(card)}</div>}
              </section>
            )}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
              <div className="lg:col-span-3">
                <InterviewCalendar interviews={list} month={month} onMonthChange={setMonth} selected={selected} onSelect={setSelected} />
              </div>
              <section className="lg:col-span-2" aria-labelledby="day-h">
                <h2 id="day-h" className="mb-3 text-base font-semibold">{formatDayLong(selected)}</h2>
                {dayItems.length === 0
                  ? <p className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-6 text-center text-sm text-slate-500">No interviews on this day.</p>
                  : <div className="space-y-3">{dayItems.map(card)}</div>}
              </section>
            </div>

            {upcoming.length > 0 && (
              <section aria-labelledby="up-h">
                <h2 id="up-h" className="mb-3 text-base font-semibold">Upcoming</h2>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">{upcoming.map(card)}</div>
              </section>
            )}
          </div>
        )}
      </LoadState>

      <InterviewFormModal open={!!editing} interview={editing} onClose={() => setEditing(null)} onSaved={reload} />
      <FeedbackModal open={!!feedbackFor} interview={feedbackFor} onClose={() => setFeedbackFor(null)} onSaved={reload} />
      <ConfirmDialog open={!!cancelling} danger loading={busy} title="Cancel this interview?" confirmLabel="Cancel interview"
        message={cancelling ? `${cancelling.studentName} will be notified that the interview has been cancelled.` : ''}
        onConfirm={async () => { if (await act(() => interviewService.setStatus(cancelling.id, 'CANCELLED'), 'Interview cancelled.')) setCancelling(null) }}
        onClose={() => setCancelling(null)} />
      <ReasonDialog open={!!rescheduling} busy={busy} minLength={5} title="Request a reschedule" confirmLabel="Send request" label="Why do you need a different time?"
        message={rescheduling ? `${rescheduling.jobTitle} at ${rescheduling.companyName}. The recruiter will be notified.` : ''}
        onConfirm={async (reason) => { if (await act(() => interviewService.requestReschedule(rescheduling.id, reason), 'Request sent to the recruiter.')) setRescheduling(null) }}
        onClose={() => setRescheduling(null)} />
    </>
  )
}
