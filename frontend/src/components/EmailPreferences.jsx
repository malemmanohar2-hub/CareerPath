import { useRef, useState } from 'react'
import { BellRing, CheckCircle2, Mail, MonitorSmartphone } from 'lucide-react'
import Switch from './Switch'
import useAsync from '../hooks/useAsync'
import { notificationService } from '../services/notificationService'
import { parseApiError } from '../services/api'
import { enableHint, getPreference, permission, setAlertsEnabled } from '../utils/desktopAlerts'

const OPTIONAL = [
  { key: 'jobAlerts', title: 'New job alerts', text: 'Get an email the moment a job you are eligible for is published.' },
  { key: 'deadlineReminders', title: 'Deadline reminders', text: 'One reminder, 24 hours before a job you saved closes, if you have not applied yet.' },
]

const ALWAYS_ON = ['Application updates', 'Online exams', 'Interviews', 'Offers']

function Switches() {
  const { data, loading, error } = useAsync(notificationService.getPreferences)
  const [override, setOverride] = useState(null) // what is shown while a save is in flight, or after one
  const [busy, setBusy] = useState(false)
  const [hint, setHint] = useState(null) // { tone: 'ok' | 'error', text }
  const hintTimer = useRef(null)

  const prefs = override || data
  const toggle = async (key, value) => {
    if (!prefs || busy) return
    const before = { jobAlerts: !!prefs.jobAlerts, deadlineReminders: !!prefs.deadlineReminders }
    const next = { ...before, [key]: value }
    setOverride(next) // optimistic
    setBusy(true)
    setHint(null)
    clearTimeout(hintTimer.current)
    try {
      const saved = await notificationService.updatePreferences(next)
      setOverride({ jobAlerts: !!(saved?.jobAlerts ?? next.jobAlerts), deadlineReminders: !!(saved?.deadlineReminders ?? next.deadlineReminders) })
      setHint({ tone: 'ok', text: 'Saved. Your email preferences are up to date.' })
      hintTimer.current = setTimeout(() => setHint(null), 4000)
    } catch (e) {
      setOverride(before) // roll back
      setHint({ tone: 'error', text: `Could not save that change: ${parseApiError(e).message}` })
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <p role="status" className="mt-4 text-sm text-slate-500">Loading your preferences...</p>
  if (error || !prefs) return <p role="alert" className="mt-4 text-sm text-red-600">We could not load your email preferences. {error}</p>

  return (
    <>
      <ul className="mt-4 divide-y divide-slate-100">
        {OPTIONAL.map(({ key, title, text }) => (
          <li key={key} className="flex items-center justify-between gap-4 py-3.5 first:pt-0">
            <div className="min-w-0">
              <p id={`pref-${key}`} className="text-sm font-semibold text-navy-900">{title}</p>
              <p id={`pref-${key}-d`} className="mt-0.5 text-xs text-slate-500">{text}</p>
            </div>
            <Switch checked={!!prefs[key]} disabled={busy} labelledBy={`pref-${key}`} describedBy={`pref-${key}-d`} onChange={(v) => toggle(key, v)} />
          </li>
        ))}
      </ul>
      <p role={hint?.tone === 'error' ? 'alert' : 'status'} className={`mt-1 min-h-[1.25rem] text-xs ${hint?.tone === 'error' ? 'text-red-600' : 'text-emerald-700'}`}>
        {hint && (hint.tone === 'ok' ? <span className="inline-flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> {hint.text}</span> : hint.text)}
      </p>
    </>
  )
}

/**
 * Opt-in desktop alerts (all roles). Turning it on asks the browser for permission and goes back to off, with a hint, if that is
 * denied, dismissed or unsupported. The choice is remembered in this browser only.
 */
function DesktopAlerts() {
  const [on, setOn] = useState(() => getPreference() && permission() === 'granted')
  const [busy, setBusy] = useState(false)
  const [hint, setHint] = useState(null)

  const change = async (next) => {
    if (busy) return
    setBusy(true)
    setHint(null)
    setOn(next) // optimistic; rolled back below if the browser says no
    try {
      const result = await setAlertsEnabled(next)
      if (!result.ok) { setOn(false); setHint(enableHint(result.reason)) }
    } catch {
      setOn(false)
      setHint(enableHint())
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-4 border-t border-slate-100 pt-4">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p id="pref-desktop" className="flex items-center gap-2 text-sm font-semibold text-navy-900"><MonitorSmartphone className="h-4 w-4 text-sky-500" aria-hidden /> Show desktop alerts when CampusHire is in the background</p>
          <p id="pref-desktop-d" className="mt-0.5 text-xs text-slate-500">A pop-up from your browser when something new arrives while you are in another tab or window. Only on this device and browser.</p>
        </div>
        <Switch checked={on} disabled={busy} labelledBy="pref-desktop" describedBy="pref-desktop-d" onChange={change} />
      </div>
      <p role={hint ? "alert" : undefined} className="mt-1 min-h-[1.25rem] text-xs text-red-600">{hint}</p>
    </div>
  )
}

/** "Email notifications" card on Account settings. Only students have optional emails; everyone sees what is always sent. */
export default function EmailPreferences({ role }) {
  return (
    <section className="card p-6 lg:col-span-5" aria-labelledby="mail-pref-h">
      <h2 id="mail-pref-h" className="flex items-center gap-2 text-base font-semibold"><Mail className="h-4 w-4 text-sky-500" aria-hidden /> Email notifications</h2>
      <p className="mt-1 text-sm text-slate-500">Choose which optional emails you get. In-app notifications always arrive instantly.</p>
      {role === 'STUDENT' && <Switches />}
      <DesktopAlerts />
      <div className="mt-4 rounded-xl bg-slate-50 p-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-navy-900"><BellRing className="h-4 w-4 text-sky-500" aria-hidden /> Always emailed</p>
        <p className="mt-1 text-xs text-slate-600">Application updates, exams, interviews and offers are always emailed, because they usually need action from you.</p>
        <ul className="mt-2 flex flex-wrap gap-2" aria-label="Emails that are always sent">
          {ALWAYS_ON.map((t) => <li key={t} className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200">{t}</li>)}
        </ul>
      </div>
    </section>
  )
}
