import { CheckCircle2, CircleHelp, XCircle } from 'lucide-react'
import Badge from './Badge'
import { ELIGIBILITY, lookup } from '../utils/status'

const ICON = {
  PASS: { icon: CheckCircle2, cls: 'text-emerald-600', label: 'Met' },
  FAIL: { icon: XCircle, cls: 'text-red-600', label: 'Not met' },
  UNKNOWN: { icon: CircleHelp, cls: 'text-amber-600', label: 'Not verified' },
}

/** Shows the SERVER's eligibility verdict and the reason for every rule. Nothing is calculated here. */
export default function EligibilityPanel({ eligibility }) {
  const verdict = lookup(ELIGIBILITY, eligibility.status)
  return (
    <section className="card p-6" aria-labelledby="elig-h">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="elig-h" className="text-base font-semibold">Your eligibility</h2>
        <Badge tone={verdict.tone}>{verdict.label}</Badge>
      </div>
      <ul className="mt-4 space-y-3">
        {eligibility.checks.map((c) => {
          const { icon: Icon, cls, label } = ICON[c.state] || ICON.UNKNOWN
          return (
            <li key={c.code} className="flex items-start gap-3 text-sm">
              <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${cls}`} aria-hidden />
              <div>
                <p className="font-medium text-navy-900">{c.label} <span className="sr-only">({label})</span></p>
                <p className="text-slate-600">{c.detail}</p>
              </div>
            </li>
          )
        })}
      </ul>
      <p className="mt-5 border-t border-slate-100 pt-4 text-xs text-slate-500">
        Skill match: <strong className="text-navy-800">{eligibility.skillMatchPercent}%</strong> (advisory only; required skills decide eligibility).
        {eligibility.missingPreferredSkills.length > 0 && ` Nice to have: ${eligibility.missingPreferredSkills.join(', ')}.`}
      </p>
    </section>
  )
}
