import { Banknote, Briefcase, Building2, CalendarClock, CheckCircle2, FileText, GraduationCap, Percent, Trophy, TrendingUp } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import LoadState from '../../components/LoadState'
import StatCard from '../../components/StatCard'
import DataTable from '../../components/DataTable'
import EmptyState from '../../components/EmptyState'
import { CHART_COLORS, DonutChart, HorizontalBarChart, TrendChart } from '../../components/Charts'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { analyticsService } from '../../services/phase9Service'
import { APPLICATION_STATUS, OFFER_STATUS, lookup } from '../../utils/status'

const TONE_COLOR = { success: CHART_COLORS.green, info: CHART_COLORS.blue, danger: CHART_COLORS.red, warning: CHART_COLORS.amber, neutral: CHART_COLORS.slate }

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const list = (v) => (Array.isArray(v) ? v : [])
/** 66.666 -> "66.7", 50 -> "50" */
const trim = (v, digits = 1) => String(+num(v).toFixed(digits))
export const percent = (v) => `${trim(v)}%`
/** 8.5 -> "8.5 LPA" (lakh rupees per annum) */
export const lpa = (v) => `${trim(v, 2)} LPA`

/** "2026-11" -> "Nov 2026" (always read in UTC so the month never slips). */
export function monthName(ym) {
  const [y, m] = String(ym).split('-').map(Number)
  if (!y || !m) return String(ym)
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' })
}

const statusData = (rows, map) => list(rows).filter((r) => num(r.value) > 0).map((r) => {
  const s = lookup(map, r.name)
  return { name: s.label, value: num(r.value), color: TONE_COLOR[s.tone] || CHART_COLORS.slate }
})
const summarise = (rows) => rows.map((r) => `${r.name} ${r.value}`).join(', ')

function Section({ id, title, description, children, className = '' }) {
  return (
    <section aria-labelledby={id} className={`card p-5 ${className}`}>
      <h2 id={id} className="text-base font-semibold">{title}</h2>
      {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

const Quiet = ({ children }) => <p className="py-10 text-center text-sm text-slate-500">{children}</p>

function RateBar({ rate }) {
  const width = Math.min(100, Math.max(0, num(rate)))
  return (
    <div className="flex items-center gap-3">
      <div className="h-2 w-24 shrink-0 overflow-hidden rounded-full bg-slate-100" aria-hidden>
        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${width}%` }} />
      </div>
      <span className="font-semibold tabular-nums">{percent(rate)}</span>
    </div>
  )
}

/** Placement office: the headline numbers, how each department and company is doing, and where applications stand. */
export default function Analytics() {
  useDocumentTitle('Placement analytics')
  const { data, loading, error, reload } = useAsync(analyticsService.admin)

  return (
    <>
      <PageHeader title="Placement analytics" subtitle="How placements are going across the college: who is placed, which companies are hiring, and where applications stand." />
      <LoadState loading={loading} error={error} onRetry={reload}>
        {data && <AnalyticsBody d={data} />}
      </LoadState>
    </>
  )
}

function AnalyticsBody({ d }) {
  const pk = d.packages || {}
  const hasPackages = num(pk.count) > 0
  const departments = list(d.byDepartment)
  const companies = [...list(d.byCompany)].sort((a, b) => num(b.hires) - num(a.hires) || num(b.applications) - num(a.applications)).slice(0, 10)
  const appStatus = statusData(d.applicationsByStatus, APPLICATION_STATUS)
  const offerStatus = statusData(d.offersByStatus, OFFER_STATUS)
  const trend = list(d.trend).map((t) => ({ label: monthName(t.month), applications: num(t.applications), placements: num(t.placements) }))
  const skills = list(d.topSkills).filter((s) => num(s.value) > 0).slice(0, 10).map((s) => ({ name: s.name, value: num(s.value), color: CHART_COLORS.violet }))

  const departmentColumns = [
    { key: 'department', header: 'Department', render: (r) => <span className="font-medium text-navy-900">{r.department}</span> },
    { key: 'students', header: 'Verified students', render: (r) => num(r.students) },
    { key: 'placed', header: 'Placed', render: (r) => num(r.placed) },
    { key: 'rate', header: 'Placement rate', render: (r) => <RateBar rate={r.placementRate} /> },
  ]
  const companyColumns = [
    { key: 'company', header: 'Company', render: (r) => <span className="font-medium text-navy-900">{r.company}</span> },
    { key: 'jobs', header: 'Jobs', render: (r) => num(r.jobs) },
    { key: 'applications', header: 'Applications', render: (r) => num(r.applications) },
    { key: 'offers', header: 'Offers', render: (r) => num(r.offers) },
    { key: 'hires', header: 'Hires', render: (r) => num(r.hires) },
    { key: 'avg', header: 'Average package', render: (r) => (num(r.hires) > 0 && num(r.avgPackageLpa) > 0 ? lpa(r.avgPackageLpa) : 'None yet') },
  ]

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard to="/admin/students" icon={Percent} tone="green" label="Placement rate" value={percent(d.placementRate)} hint="Placed students ÷ verified students" />
        <StatCard to="/admin/students" icon={GraduationCap} tone="blue" label="Students placed" value={num(d.placedStudents)} hint={`of ${num(d.verifiedStudents)} verified, ${num(d.students)} registered`} />
        <StatCard to="/admin/offers" icon={CheckCircle2} tone="green" label="Offers accepted" value={num(d.offersAccepted)} hint={`of ${num(d.offersTotal)} offers made`} />
        <StatCard to="/admin/jobs" icon={Briefcase} tone="violet" label="Jobs published" value={num(d.jobsPublished)} />
        <StatCard to="/admin/applications" icon={FileText} tone="navy" label="Applications" value={num(d.applications)} />
        <StatCard to="/admin/interviews" icon={CalendarClock} tone="amber" label="Upcoming interviews" value={num(d.interviewsUpcoming)} />
        <StatCard to="/admin/companies" icon={Building2} tone="blue" label="Approved companies" value={num(d.companiesApproved)} />
        {hasPackages ? (
          <StatCard to="/admin/offers" icon={Banknote} tone="green" label="Average package" value={lpa(pk.average)} hint={`across ${num(pk.count)} accepted ${num(pk.count) === 1 ? 'offer' : 'offers'}`} />
        ) : (
          <div className="card flex flex-col justify-center p-5 sm:col-span-2 lg:col-span-1">
            <p className="text-sm font-medium text-slate-500">Package</p>
            <p className="mt-3 text-lg font-bold text-navy-900">No accepted offers yet</p>
            <p className="mt-1 text-xs text-slate-500">Average, median, highest and lowest appear once a student accepts an offer.</p>
          </div>
        )}
        {hasPackages && (
          <>
            <StatCard to="/admin/offers" icon={TrendingUp} tone="blue" label="Median package" value={lpa(pk.median)} hint="Half of the packages are above this" />
            <StatCard to="/admin/offers" icon={Trophy} tone="amber" label="Highest package" value={lpa(pk.highest)} hint={`Lowest: ${lpa(pk.lowest)}`} />
          </>
        )}
      </div>
      <p className="text-xs text-slate-500">Placement rate = placed students ÷ verified students. Students who have not been verified by the placement office are not counted. Package figures come from accepted offers only.</p>

      <Section id="an-trend" title="Last 6 months" description="Applications received and students placed, month by month.">
        {trend.length === 0 ? <Quiet>No activity in the last six months.</Quiet> : (
          <TrendChart data={trend} ariaLabel={`Applications and placements per month. ${trend.map((t) => `${t.label}: ${t.applications} applications, ${t.placements} placements`).join('; ')}`} />
        )}
      </Section>

      <Section id="an-dept" title="By department" description="Verified students, how many are placed, and the placement rate.">
        <DataTable columns={departmentColumns} rows={departments} rowKey="department"
          empty={<EmptyState title="No departments yet" description="Departments appear once students have verified profiles." />} />
      </Section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Section id="an-apps" title="Applications by status" description="Where every application currently stands.">
          {appStatus.length === 0 ? <Quiet>No applications yet.</Quiet> : (
            <HorizontalBarChart data={appStatus} labelWidth={140} ariaLabel={`Applications by status: ${summarise(appStatus)}`} />
          )}
        </Section>
        <Section id="an-offers" title="Offers by status" description="Offers published by companies and how students answered.">
          {offerStatus.length === 0 ? <Quiet>No offers yet.</Quiet> : (
            <DonutChart data={offerStatus} ariaLabel={`Offers by status: ${summarise(offerStatus)}`} />
          )}
        </Section>
      </div>

      <Section id="an-companies" title="Top companies" description="Ranked by hires, then applications.">
        <DataTable columns={companyColumns} rows={companies} rowKey="company"
          empty={<EmptyState title="No company activity yet" description="Companies appear here once they publish jobs and receive applications." />} />
      </Section>

      <Section id="an-skills" title="In-demand skills" description="Skills most often asked for in published jobs.">
        {skills.length === 0 ? <Quiet>No skills data yet.</Quiet> : (
          <HorizontalBarChart data={skills} labelWidth={120} ariaLabel={`In-demand skills: ${summarise(skills)}`} />
        )}
      </Section>
    </div>
  )
}
