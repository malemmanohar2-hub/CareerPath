import { Link } from 'react-router-dom'
import { ArrowRight, Briefcase, CalendarClock, CheckCircle2, ChevronRight, Circle, ClipboardList, FileEdit, Handshake, ListChecks, Trophy, UserCheck, Users } from 'lucide-react'
import WelcomeBanner from '../../components/WelcomeBanner'
import Alert from '../../components/Alert'
import Badge from '../../components/Badge'
import Avatar from '../../components/Avatar'
import StatCard from '../../components/StatCard'
import LoadState from '../../components/LoadState'
import AnnouncementsPanel from '../../components/AnnouncementsPanel'
import UpcomingDrives from '../../components/UpcomingDrives'
import { CHART_COLORS, SimpleBarChart } from '../../components/Charts'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { recruiterService } from '../../services/recruiterService'
import { jobService } from '../../services/jobService'
import { analyticsService } from '../../services/phase9Service'
import { COMPANY_STATUS, lookup } from '../../utils/status'
import { firstName } from '../../utils/greeting'

const BANNER = {
  PENDING: ['warning', 'Company verification pending', 'The placement office is reviewing your company. You will be emailed the decision. Uploading verification documents speeds this up.'],
  APPROVED: ['success', 'Company approved', 'Your company is verified. You can now post jobs and manage them from the sidebar.'],
  REJECTED: ['error', 'Company verification rejected', 'Please read the reviewer note on the Company Profile page, fix the issues and resubmit.'],
  SUSPENDED: ['error', 'Company suspended', 'Your company has been suspended. Please contact the placement office.'],
}

/** Groups the 11 application statuses into the stages a recruiter thinks in. */
function funnel(by) {
  const n = (k) => by[k] || 0
  return [
    { name: 'Applied', value: n('APPLIED') + n('UNDER_REVIEW'), color: CHART_COLORS.blue },
    { name: 'Shortlisted', value: n('SHORTLISTED'), color: CHART_COLORS.violet },
    { name: 'Interviews', value: n('ASSESSMENT') + n('TECHNICAL_INTERVIEW') + n('HR_INTERVIEW'), color: CHART_COLORS.amber },
    { name: 'Selected', value: n('SELECTED') + n('OFFER_ACCEPTED'), color: CHART_COLORS.green },
    { name: 'Rejected', value: n('REJECTED'), color: CHART_COLORS.red },
  ]
}

export default function RecruiterDashboard() {
  useDocumentTitle('Recruiter dashboard')
  const { data, loading, error, reload } = useAsync(recruiterService.me)
  const summary = useAsync(jobService.summary)
  const analytics = useAsync(analyticsService.recruiter) // extras: if this fails the cards above still render
  const status = data ? lookup(COMPANY_STATUS, data.company.status) : null
  const banner = data ? BANNER[data.company.status] : null
  const s = summary.data
  const a = analytics.data

  return (
    <>
      <WelcomeBanner name={data ? firstName(data.fullName) : ''} subtitle="Your pipeline, interviews and offers in one place. Review new applicants first." />
      <LoadState loading={loading} error={error} onRetry={reload}>
        {data && (
          <div className="space-y-6">
            <Alert tone={banner[0]} title={banner[1]}>
              {banner[2]}
              {data.company.reviewRemarks && <p className="mt-1.5"><strong>Reviewer note:</strong> {data.company.reviewRemarks}</p>}
            </Alert>

            {s && (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <StatCard to="/recruiter/jobs" icon={Briefcase} tone="green" label="Published jobs" value={s.jobsByStatus.PUBLISHED} />
                  <StatCard to="/recruiter/jobs" icon={FileEdit} tone="amber" label="Drafts" value={s.jobsByStatus.DRAFT} />
                  <StatCard to="/recruiter/applications" icon={Users} tone="blue" label="Total applications" value={s.totalApplications} />
                  <StatCard to="/recruiter/applications" icon={Trophy} tone="violet" label="Selected" value={(s.applicationsByStatus.SELECTED || 0) + (s.applicationsByStatus.OFFER_ACCEPTED || 0)} />
                </div>
                <section className="card p-6" aria-labelledby="funnel-h">
                  <h2 id="funnel-h" className="flex items-center gap-2 text-base font-semibold"><ClipboardList className="h-4 w-4 text-sky-500" aria-hidden /> Hiring pipeline</h2>
                  <p className="mt-0.5 text-sm text-slate-500">Where your applicants are right now.</p>
                  <SimpleBarChart ariaLabel="Applications by stage" data={funnel(s.applicationsByStatus)} height={210} />
                </section>
              </>
            )}

            {a && (
              <section aria-label="Hiring progress" className="space-y-3">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <StatCard to="/recruiter/shortlisted" icon={ListChecks} tone="violet" label="Shortlisted" value={a.shortlisted} hint={`${Math.round(Number(a.shortlistRate) * 10) / 10 || 0}% shortlist rate`} />
                  <StatCard to="/recruiter/interviews" icon={CalendarClock} tone="amber" label="Interviews upcoming" value={a.interviewsUpcoming} />
                  <StatCard to="/recruiter/offers" icon={Handshake} tone="navy" label="Open offers" value={a.offersOpen} />
                  <StatCard to="/recruiter/applications" icon={UserCheck} tone="green" label="Hires" value={a.hires} />
                </div>
                <Link to="/recruiter/analytics" className="inline-flex items-center gap-1 text-sm font-semibold text-sky-600 hover:underline">View hiring analytics <ArrowRight className="h-4 w-4" aria-hidden /></Link>
              </section>
            )}

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
              <section className="card p-6 lg:col-span-3" aria-labelledby="steps-h">
                <h2 id="steps-h" className="text-base font-semibold">Getting started</h2>
                {data.onboardingSteps.length === 0 ? (
                  <p className="mt-4 flex items-center gap-2 text-sm font-medium text-emerald-700"><CheckCircle2 className="h-5 w-5" aria-hidden /> Everything is set up.</p>
                ) : (
                  <ul className="mt-4 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-100">
                    {data.onboardingSteps.map((step) => (
                      <li key={step}>
                        <Link to="/recruiter/company" className="flex items-center justify-between gap-3 px-4 py-3 text-sm text-slate-700 transition-colors hover:bg-sky-50">
                          <span className="flex items-center gap-2"><Circle className="h-4 w-4 text-slate-300" aria-hidden /> {step}</span>
                          <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="card p-6 lg:col-span-2" aria-labelledby="co-h">
                <h2 id="co-h" className="text-base font-semibold">Your company</h2>
                <div className="mt-4 flex items-center gap-3">
                  <Avatar name={data.company.name} size="lg" />
                  <div className="min-w-0"><p className="truncate text-sm font-semibold text-navy-900">{data.company.name}</p><p className="truncate text-xs text-slate-500">{data.company.emailDomain}</p></div>
                </div>
                <div className="mt-3"><Badge tone={status.tone}>{status.label}</Badge></div>
                <Link to="/recruiter/company" className="btn btn-secondary mt-5 w-full">Open company profile</Link>
                {data.canPostJobs && <Link to="/recruiter/jobs/new" className="btn btn-primary mt-2 w-full">Post a job</Link>}
              </section>
            </div>

            <div className="grid items-start gap-6 lg:grid-cols-2">
              <AnnouncementsPanel />
              <UpcomingDrives />
            </div>

            <section className="card p-6" aria-labelledby="soon-h">
              <h2 id="soon-h" className="text-base font-semibold">Coming next</h2>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                <li><strong className="text-navy-800">Phase 7</strong> Review applications, resumes and projects; shortlist candidates</li>
                <li><strong className="text-navy-800">Phase 8</strong> Interviews, email notifications and offers</li>
              </ul>
            </section>
          </div>
        )}
      </LoadState>
    </>
  )
}
