import { Eye, EyeOff, Lock } from 'lucide-react'
import Switch from '../Switch'

/**
 * The opt-in switch and, in plain words, exactly what others will see. Off by default. Joining is a choice the student makes here and
 * undoes here, at any time; leaving takes effect at once.
 */
export default function PrivacyPanel({ optedIn, busy, onChange, error }) {
  return (
    <section className="card relative overflow-hidden p-5 sm:p-6" aria-labelledby="lb-privacy-h">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-72">
          <h2 id="lb-privacy-h" className="flex items-center gap-2 text-base font-semibold"><Lock className="h-4 w-4 text-sky-600" aria-hidden />Your privacy</h2>
          <p id="lb-switch-desc" className="mt-1 text-sm text-slate-600">
            {optedIn
              ? 'You are on the leaderboard. Other students at your college can see the details below. You can leave at any time and you disappear at once.'
              : 'You are not on the leaderboard. Nobody sees you unless you switch this on, and you can still look at the board.'}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span id="lb-switch-label" className="text-sm font-semibold text-navy-900">Show me on the leaderboard</span>
          <Switch id="lb-optin" checked={optedIn} onChange={onChange} disabled={busy} labelledBy="lb-switch-label" describedBy="lb-switch-desc" />
        </div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
          <p className="flex items-center gap-2 text-sm font-semibold text-navy-900"><Eye className="h-4 w-4 text-emerald-600" aria-hidden />Others will see</p>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-sm text-slate-600">
            <li>Your first name and the first letter of your last name, like <strong>Ananya I.</strong></li>
            <li>Your department</li>
            <li>Your points and badges</li>
          </ul>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
          <p className="flex items-center gap-2 text-sm font-semibold text-navy-900"><EyeOff className="h-4 w-4 text-slate-500" aria-hidden />Never shown</p>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-sm text-slate-600">
            <li>Your email, phone number or roll number</li>
            <li>Your full last name</li>
            <li>Your answers or anything you wrote</li>
          </ul>
        </div>
      </div>
      {error && <p role="alert" className="field-error mt-3">{error}</p>}
    </section>
  )
}
