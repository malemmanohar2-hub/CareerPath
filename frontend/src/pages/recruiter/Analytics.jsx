import { Link } from 'react-router-dom'
import { BarChart3, Briefcase, CalendarClock, Handshake, IndianRupee, ListChecks, Percent, UserCheck, Users } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatCard from '../../components/StatCard'
import LoadState from '../../components/LoadState'
import DataTable from '../../components/DataTable'
import EmptyState from '../../components/EmptyState'
import Badge from '../../components/Badge'
import { CHART_COLORS, SimpleBarChart } from '../../components/Charts'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { analyticsService } from '../../services/phase9Service'
import { JOB_STATUS, OFFER_STATUS, lookup } from '../../utils/status'
import { formatPackage } from '../../utils/dates'

/** "12.5%" for a percentage from the server; "-" when there is nothing to divide. */
export const pct = (v) => (v == null || Number.isNaN(Number(v)) ? '-' : `${Math.round(Number(v) * 10) / 10}%`)

/** Share of the previous step that reached this one, as text. Never NaN or Infinity: an empty previous step has no rate. */
export function conversion(previous, count) {
  if (!previous) return null
  return `${Math.round((count / previous) * 100)}%`
}

const STEP_COLORS = [CHART_COLORS.blue, CHART_COLORS.violet, CHART_COLORS.amber, CHART_COLORS.green, CHART_COLORS.navy]
const OFFER_COLORS = { success: CHART_COLORS.green, info: CHART_COLORS.blue, warning: CHART_COLORS.amber, neutral: CHART_COLORS.slate, danger: CHART_COLORS.red }

function Funnel({ steps }) {
  const widest = Math.max(1, ...steps.map((s) => s.count))
  return (
    <ol className="mt-4 space-y-3" aria-label="Hiring funnel">
      {steps.map((s, i) => {
        const rate = i === 0 ? null : conversion(steps[i - 1].count, s.count)
        const width = s.count > 0 ? Math.max(2, Math.round((s.count / widest) * 100)) : 0
        return (
          <li key={s.label}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
              <span className="font-medium text-navy-900">{s.label}</span>
              <span className="text-slate-600">
                <strong className="text-navy-900">{s.count}</strong>
                {i > 0 && <span className="ml-2 text-xs text-slate-500">{rate ? `${rate} of ${steps[i - 1].label}` : `no ${steps[i - 1].label.toLowerCase()} yet`}</span>}
              </span>
            </div>
            <div className="mt-1 h-3 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
              <div className="h-full rounded-full" style={{ width: `${width}%`, backgroundColor: STEP_COLORS[i % STEP_COLORS.length] }} />
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/** The same numbers as a chart, as text for screen readers. */
function ChartFacts({ data }) {
  return <ul className="sr-only">{data.map((d) => <li key={d.name}>{d.name}: {d.value}</li>)}</ul>
}

const weekLabel = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '')
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(iso)
  return Number.isNaN(d.getTime()) ? String(iso ?? '') : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

export default function RecruiterAnalytics() {
  useDocumentTitle('Hiring analytics')
  const { data: a, loading, error, reload } = useAsync(analyticsService.recruiter)

  const columns = [
    { key: 'title', header: 'Job', render: (j) => <span className="font-medium text-navy-900">{j.title}</span> },
    { key: 'status', header: 'Status', render: (j) => { const s = lookup(JOB_STATUS, j.status); return <Badge tone={s.tone}>{s.label}</Badge> } },
    { key: 'applications', header: 'Applications', className: 'tabular-nums' },
    { key: 'shortlisted', header: 'Shortlisted', className: 'tabular-nums' },
    { key: 'selected', header: 'Selected', className: 'tabular-nums' },
    { key: 'hires', header: 'Hires', className: 'tabular-nums' },
  ]

  return (
    <>
      <PageHeader title="Hiring analytics" subtitle="How your company's applicants move from applying to joining." />
      <LoadState loading={loading} error={error} onRetry={reload}>
        {a && (a.applications === 0 ? (
          <EmptyState icon={BarChart3} title="No applications yet"
            description="Once students apply to your jobs, your funnel, offers and weekly activity will appear here."
            action={<Link to="/recruiter/jobs" className="btn btn-primary">Manage jobs</Link>} />
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard to="/recruiter/applications" icon={Users} tone="blue" label="Applications" value={a.applications} />
              <StatCard to="/recruiter/shortlisted" icon={ListChecks} tone="violet" label="Shortlisted" value={a.shortlisted} hint={`${pct(a.shortlistRate)} shortlist rate`} />
              <StatCard to="/recruiter/interviews" icon={CalendarClock} tone="amber" label="Interviews upcoming" value={a.interviewsUpcoming} hint={`${a.interviewsDone} completed`} />
              <StatCard to="/recruiter/offers" icon={Handshake} tone="navy" label="Open offers" value={a.offersOpen} hint="Waiting for an answer" />
              <StatCard to="/recruiter/applications" icon={UserCheck} tone="green" label="Hires" value={a.hires} />
              <StatCard to="/recruiter/offers" icon={Percent} tone="green" label="Offer acceptance" value={pct(a.offerAcceptRate)} hint={`${a.offersAccepted} accepted`} />
              <StatCard to="/recruiter/offers" icon={IndianRupee} tone="rose" label="Average package"
                value={a.packages?.count ? formatPackage(a.packages.average) : '-'}
                hint={a.packages?.count ? `Median ${formatPackage(a.packages.median)} · highest ${formatPackage(a.packages.highest)}` : 'No accepted offers yet'} />
            </div>

            <section className="card p-6" aria-labelledby="funnel-h">
              <h2 id="funnel-h" className="flex items-center gap-2 text-base font-semibold"><BarChart3 className="h-4 w-4 text-sky-500" aria-hidden="true" /> Hiring funnel</h2>
              <p className="mt-0.5 text-sm text-slate-500">Each step shows how much of the step before it carried on.</p>
              <Funnel steps={a.funnel || []} />
            </section>

            <section aria-labelledby="jobs-h">
              <h2 id="jobs-h" className="mb-3 flex items-center gap-2 text-base font-semibold"><Briefcase className="h-4 w-4 text-slate-400" aria-hidden="true" /> By job</h2>
              <DataTable columns={columns} rows={a.byJob} rowKey="jobId" empty={<p className="card p-5 text-sm text-slate-500">No jobs yet.</p>} />
            </section>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <section className="card p-6" aria-labelledby="offers-h">
                <h2 id="offers-h" className="text-base font-semibold">Offers by status</h2>
                {(() => {
                  const data = (a.offersByStatus || []).map((o) => { const s = lookup(OFFER_STATUS, o.name); return { name: s.label, value: o.value, color: OFFER_COLORS[s.tone] } })
                  return <><SimpleBarChart ariaLabel="Offers by status" data={data} /><ChartFacts data={data} /></>
                })()}
              </section>
              <section className="card p-6" aria-labelledby="weekly-h">
                <h2 id="weekly-h" className="text-base font-semibold">Applications per week</h2>
                <p className="mt-0.5 text-sm text-slate-500">Weeks start on Monday; the last eight weeks.</p>
                {(() => {
                  const data = (a.weekly || []).map((w) => ({ name: weekLabel(w.name), value: w.value, color: CHART_COLORS.blue }))
                  return <><SimpleBarChart ariaLabel="Applications per week" data={data} /><ChartFacts data={data} /></>
                })()}
              </section>
            </div>
          </div>
        ))}
      </LoadState>
    </>
  )
}
