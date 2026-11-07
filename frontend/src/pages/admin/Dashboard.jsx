import { Link } from 'react-router-dom'
import { Briefcase, Building2, CalendarClock, CheckCircle2, ChevronRight, ClipboardList, GraduationCap, Handshake, IndianRupee, Mail, Percent, ShieldCheck, Trophy, UserCheck, UserX } from 'lucide-react'
import WelcomeBanner from '../../components/WelcomeBanner'
import StatCard from '../../components/StatCard'
import LoadState from '../../components/LoadState'
import Alert from '../../components/Alert'
import AnnouncementsPanel from '../../components/AnnouncementsPanel'
import UpcomingDrives from '../../components/UpcomingDrives'
import { CHART_COLORS, DonutChart, SimpleBarChart } from '../../components/Charts'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { adminService } from '../../services/adminService'
import { analyticsService } from '../../services/phase9Service'
import { emailAdminService } from '../../services/offerService'
import { formatPackage } from '../../utils/dates'

const pct = (v) => (v == null || Number.isNaN(Number(v)) ? '-' : `${Math.round(Number(v) * 10) / 10}%`)

export default function AdminDashboard() {
  useDocumentTitle('Admin dashboard')
  const { data: d, loading, error, reload } = useAsync(adminService.dashboard)
  // Extras: when either fails the rest of the dashboard is unaffected.
  const analytics = useAsync(analyticsService.admin)
  const mail = useAsync(emailAdminService.summary)
  const a = analytics.data
  const undelivered = mail.data ? (mail.data.counts?.FAILED || 0) + (mail.data.counts?.DEAD || 0) : 0

  return (
    <>
      <WelcomeBanner title="Placement dashboard" subtitle="Registrations, verification and placement outcomes at a glance." />
      <LoadState loading={loading} error={error} onRetry={reload}>
        {d && (
          <div className="space-y-6">
            {(d.companiesPending > 0 || d.studentsUnverified > 0) && (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {d.companiesPending > 0 && (
                  <Link to="/admin/recruiters" className="block transition-transform hover:-translate-y-0.5">
                    <Alert tone="warning" title={`${d.companiesPending} company ${d.companiesPending === 1 ? 'registration is' : 'registrations are'} waiting for review`}>
                      <span className="inline-flex items-center gap-1 font-medium">Open recruiter verification <ChevronRight className="h-4 w-4" aria-hidden /></span>
                    </Alert>
                  </Link>
                )}
                {d.studentsUnverified > 0 && (
                  <Link to="/admin/students" className="block transition-transform hover:-translate-y-0.5">
                    <Alert tone="info" title={`${d.studentsUnverified} ${d.studentsUnverified === 1 ? 'student needs' : 'students need'} enrolment verification`}>
                      <span className="inline-flex items-center gap-1 font-medium">Open student management <ChevronRight className="h-4 w-4" aria-hidden /></span>
                    </Alert>
                  </Link>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard to="/admin/students" icon={GraduationCap} tone="blue" label="Registered students" value={d.studentsTotal} />
              <StatCard to="/admin/students" icon={ShieldCheck} tone="green" label="Enrolment verified" value={d.studentsVerified} />
              <StatCard to="/admin/recruiters" icon={Building2} tone="violet" label="Recruiters" value={d.recruitersTotal} />
              <StatCard to="/admin/students" icon={UserCheck} tone="amber" label="Students placed" value={d.studentsPlaced} />
            </div>

            {a && (
              <section aria-label="Placement season" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard to="/admin/analytics" icon={Percent} tone="green" label="Placement rate" value={pct(a.placementRate)} hint={`${a.placedStudents} of ${a.students} students`} />
                <StatCard to="/admin/offers" icon={Handshake} tone="violet" label="Offers accepted" value={a.offersAccepted} hint={`${a.offersTotal} offers made`} />
                <StatCard to="/admin/analytics" icon={IndianRupee} tone="blue" label="Average package" value={a.packages?.count ? formatPackage(a.packages.average) : '-'} hint={a.packages?.count ? `Median ${formatPackage(a.packages.median)}` : 'No accepted offers yet'} />
                <StatCard to="/admin/analytics" icon={Trophy} tone="amber" label="Highest package" value={a.packages?.count ? formatPackage(a.packages.highest) : '-'} />
                <StatCard to="/admin/jobs" icon={Briefcase} tone="navy" label="Jobs published" value={a.jobsPublished} />
                <StatCard to="/admin/applications" icon={ClipboardList} tone="blue" label="Applications" value={a.applications} />
                <StatCard to="/admin/interviews" icon={CalendarClock} tone="rose" label="Upcoming interviews" value={a.interviewsUpcoming} />
                <StatCard to="/admin/companies" icon={Building2} tone="violet" label="Approved companies" value={a.companiesApproved} />
              </section>
            )}

            {mail.data && (
              <Link to="/admin/emails" className="block transition-transform hover:-translate-y-0.5">
                <div className={`card flex items-center gap-3 p-4 ${undelivered > 0 ? 'border-amber-200' : ''}`}>
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${undelivered > 0 ? 'bg-amber-100 text-amber-600' : 'bg-emerald-100 text-emerald-600'}`}>
                    {undelivered > 0 ? <Mail className="h-5 w-5" aria-hidden /> : <CheckCircle2 className="h-5 w-5" aria-hidden />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-navy-900">Email delivery</p>
                    <p className="text-sm text-slate-600">{undelivered > 0 ? `${undelivered} ${undelivered === 1 ? 'email has' : 'emails have'} failed or been given up on` : 'All delivered'}</p>
                  </div>
                  <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden />
                </div>
              </Link>
            )}

            <div className="grid items-start gap-6 lg:grid-cols-2">
              <AnnouncementsPanel />
              <UpcomingDrives />
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <section className="card p-6" aria-labelledby="co-h">
                <h2 id="co-h" className="text-base font-semibold">Companies by status</h2>
                <p className="mt-0.5 text-sm text-slate-500">{d.companiesApproved} approved &middot; {d.companiesPending} pending</p>
                <DonutChart ariaLabel="Companies by verification status" data={[
                  { name: 'Approved', value: d.companiesApproved, color: CHART_COLORS.green },
                  { name: 'Pending', value: d.companiesPending, color: CHART_COLORS.amber },
                  { name: 'Rejected', value: d.companiesRejected, color: CHART_COLORS.red },
                  { name: 'Suspended', value: d.companiesSuspended, color: CHART_COLORS.slate },
                ]} />
              </section>
              <section className="card p-6" aria-labelledby="st-h">
                <h2 id="st-h" className="text-base font-semibold">Student enrolment</h2>
                <p className="mt-0.5 text-sm text-slate-500">{d.suspendedAccounts} suspended {d.suspendedAccounts === 1 ? 'account' : 'accounts'}</p>
                <SimpleBarChart ariaLabel="Students by enrolment status" data={[
                  { name: 'Verified', value: d.studentsVerified, color: CHART_COLORS.green },
                  { name: 'Awaiting', value: d.studentsUnverified, color: CHART_COLORS.amber },
                  { name: 'Placed', value: d.studentsPlaced, color: CHART_COLORS.blue },
                ]} />
              </section>
            </div>
            {d.companiesRejected + d.companiesSuspended > 0 && (
              <p className="flex items-center gap-2 text-sm text-slate-500"><UserX className="h-4 w-4" aria-hidden /> {d.companiesRejected} rejected and {d.companiesSuspended} suspended companies.</p>
            )}
          </div>
        )}
      </LoadState>
    </>
  )
}
