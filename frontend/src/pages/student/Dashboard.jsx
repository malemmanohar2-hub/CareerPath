import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Award, Bell, Briefcase, CalendarClock, CheckCircle2, ChevronRight, ClipboardCheck, ClipboardList, FileText, FolderGit2, Handshake, PartyPopper, Sparkles, Star } from 'lucide-react'
import WelcomeBanner from '../../components/WelcomeBanner'
import AssistantHeroCard from '../../components/assistant/AssistantHeroCard'
import { PracticeCta, ReadinessCard } from '../../components/ReadinessCard'
import MockInterviewCta from '../../components/mockinterview/MockInterviewCta'
import LeaderboardCta from '../../components/leaderboard/LeaderboardCta'
import StatCard from '../../components/StatCard'
import ProgressRing from '../../components/ProgressRing'
import Badge from '../../components/Badge'
import Avatar from '../../components/Avatar'
import LoadState from '../../components/LoadState'
import Alert from '../../components/Alert'
import AnnouncementsPanel from '../../components/AnnouncementsPanel'
import UpcomingDrives from '../../components/UpcomingDrives'
import SkillsInDemand from '../../components/SkillsInDemand'
import AchievementsPanel from '../../components/AchievementsPanel'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import useUnreadCount from '../../hooks/useUnreadCount'
import { useToast } from '../../context/ToastContext'
import { studentService } from '../../services/studentService'
import { studentJobService } from '../../services/jobService'
import { studentExamService } from '../../services/examService'
import { candidateService } from '../../services/phase9Service'
import { parseApiError } from '../../services/api'
import { formatSalary, timeLeft } from '../../utils/dates'
import { isWaiting, liveState } from '../../utils/studentExams'
import { firstName } from '../../utils/greeting'
import { loadHistory } from '../../utils/practice'
import { loadSessions } from '../../utils/achievements'

/** Where each "missing" hint should send the student. */
const FIX_LINK = [
  [/resume/i, '/student/resume'],
  [/project/i, '/student/projects'],
  [/skill|certification|internship/i, '/student/skills'],
]
const linkFor = (hint) => (FIX_LINK.find(([re]) => re.test(hint)) || [null, '/student/profile'])[1]

function Recommended({ state }) {
  const top = (state.data || []).slice(0, 3)
  return (
    <section className="card p-6 lg:only:col-span-2" aria-labelledby="rec-h">
      <div className="flex items-center justify-between">
        <h2 id="rec-h" className="flex items-center gap-2 text-base font-semibold"><Star className="h-4 w-4 text-amber-500" aria-hidden /> Recommended for you</h2>
        <Link to="/student/jobs" className="inline-flex items-center gap-1 text-sm font-semibold text-sky-600 hover:underline">All jobs <ArrowRight className="h-4 w-4" aria-hidden /></Link>
      </div>
      <p className="mt-0.5 text-sm text-slate-500">Open jobs the eligibility engine says you qualify for.</p>
      {state.loading ? <p className="mt-6 text-sm text-slate-500">Finding matches...</p>
        : top.length === 0 ? (
          <p className="mt-6 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No matching jobs right now. Complete your profile and skills, and check back as companies publish new roles.</p>
        ) : (
          <ul className="mt-4 space-y-2.5">
            {top.map(({ job, eligibility }) => (
              <li key={job.id}>
                <Link to={`/student/jobs/${job.id}`} className="card-hover flex items-center gap-3.5 rounded-xl border border-slate-200 bg-white p-3.5">
                  <Avatar name={job.companyName} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-navy-900">{job.title}</p>
                    <p className="truncate text-xs text-slate-500">{job.companyName} &middot; {formatSalary(job.salaryMinLpa, job.salaryMaxLpa)} &middot; {timeLeft(job.applicationDeadline)}</p>
                  </div>
                  <Badge tone="success">{eligibility.skillMatchPercent}% match</Badge>
                  <ChevronRight className="h-4 w-4 text-slate-300" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
    </section>
  )
}

/** "Let companies find you": a real switch bound to the visibility API. It flips at once and goes back if the server says no. */
function VisibilityCard() {
  const toast = useToast()
  const state = useAsync(candidateService.visibility)
  const [pending, setPending] = useState(null) // the value being saved, while a save is in flight
  const checked = pending ?? state.data?.searchable ?? false
  const ready = !!state.data && pending === null

  const toggle = async () => {
    if (!ready) return
    const next = !checked
    setPending(next)
    try {
      const saved = await candidateService.setVisibility(next)
      state.setData({ searchable: typeof saved?.searchable === 'boolean' ? saved.searchable : next })
      toast.success(next ? 'Recruiters can now find you.' : 'You no longer appear in candidate search.')
    } catch (e) {
      toast.error(parseApiError(e).message)
    } finally {
      setPending(null)
    }
  }

  return (
    <section className="card p-6" aria-labelledby="visibility-h">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="visibility-h" className="text-base font-semibold">Let companies find you</h2>
          <p id="visibility-d" className="mt-1 text-sm text-slate-500">
            When this is on, recruiters from approved companies can find your profile by skills and invite you to apply; your email, phone number and resume are never shown in search.
          </p>
          {state.error && <p className="mt-2 text-sm text-red-600">We could not load this setting. {state.error}</p>}
        </div>
        <div className="flex shrink-0 flex-col items-center gap-1">
          <button type="button" role="switch" aria-checked={checked} aria-labelledby="visibility-h" aria-describedby="visibility-d"
            disabled={!ready} onClick={toggle}
            className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 disabled:opacity-60 ${checked ? 'bg-emerald-500' : 'bg-slate-300'}`}>
            <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`} aria-hidden="true" />
          </button>
          <span className="text-xs font-medium text-slate-600" aria-hidden="true">{checked ? 'On' : 'Off'}</span>
        </div>
      </div>
    </section>
  )
}

export default function StudentDashboard() {
  useDocumentTitle('Student dashboard')
  const { data, loading, error, reload } = useAsync(studentService.dashboard)
  const jobs = useAsync(studentJobService.summary)
  const recommended = useAsync(studentJobService.eligible)
  const exams = useAsync(studentExamService.list) // a failure just hides the card
  const unread = useUnreadCount()
  const progress = jobs.data
  const practiceSessions = useMemo(() => loadHistory().length, [])
  const sessions = useMemo(() => loadSessions(), [])
  const activity = useMemo(() => ({
    applications: jobs.data?.applications ?? 0,
    examsTaken: Array.isArray(exams.data) ? exams.data.filter((e) => e.state === 'SUBMITTED' || e.submittedAt).length : 0,
    practiceSessions,
  }), [jobs.data, exams.data, practiceSessions])
  const examsWaiting = Array.isArray(exams.data) ? exams.data.filter((e) => isWaiting(liveState(e))).length : null

  return (
    <>
      <WelcomeBanner name={data ? firstName(data.fullName) : ''} subtitle="Keep your profile complete so recruiters can see your best work." />
      <AssistantHeroCard />
      <LoadState loading={loading} error={error} onRetry={reload}>
        {data && (
          <div className="space-y-6">
            {data.enrollmentStatus === 'REJECTED' && (
              <Alert tone="error" title="Your enrolment could not be verified">
                {data.enrollmentRemarks || 'No reason was given.'} Please correct your details or contact the placement office.
              </Alert>
            )}
            {data.enrollmentStatus === 'UNVERIFIED' && (
              <Alert tone="info" title="Enrolment verification pending">
                The placement office verifies every student's enrolment. You can complete your profile in the meantime.
              </Alert>
            )}

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <section className="card relative overflow-hidden p-6 lg:col-span-2" aria-labelledby="completion">
                <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-sky-100/70 blur-2xl" aria-hidden />
                <div className="relative flex flex-wrap items-center gap-6">
                  <ProgressRing value={data.profileCompletion} label="Profile" />
                  <div className="min-w-[14rem] flex-1">
                    <h2 id="completion" className="text-base font-semibold">Profile completion</h2>
                    <p className="mt-0.5 text-sm text-slate-500">{data.department} &middot; {data.collegeName}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Badge tone={data.enrollmentStatus === 'VERIFIED' ? 'success' : 'warning'}>{data.enrollmentStatus === 'VERIFIED' ? 'Enrolment verified' : 'Enrolment unverified'}</Badge>
                      <Badge tone={data.placementStatus === 'PLACED' ? 'success' : 'neutral'}>{data.placementStatus === 'PLACED' ? 'Placed' : 'Not placed yet'}</Badge>
                    </div>
                    {data.completionMissing.length === 0 && (
                      <p className="mt-4 flex items-center gap-2 text-sm font-medium text-emerald-700"><CheckCircle2 className="h-5 w-5" aria-hidden /> Your profile is complete. Great work!</p>
                    )}
                  </div>
                </div>
                {data.completionMissing.length > 0 && (
                  <>
                    <h3 className="relative mt-6 text-sm font-semibold text-slate-700">Next steps</h3>
                    <ul className="relative mt-2 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-100 bg-white/80">
                      {data.completionMissing.map((hint) => (
                        <li key={hint}>
                          <Link to={linkFor(hint)} className="flex items-center justify-between px-4 py-2.5 text-sm text-slate-700 transition-colors hover:bg-sky-50">
                            {hint} <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </section>

              <section className="relative overflow-hidden rounded-2xl bg-brand-gradient p-6 text-white shadow-lift" aria-labelledby="jobs-h">
                <div className="pointer-events-none absolute -bottom-10 -right-10 h-40 w-40 rounded-full bg-sky-400/25 blur-2xl" aria-hidden />
                <h2 id="jobs-h" className="relative flex items-center gap-2 text-base font-semibold !text-white"><Sparkles className="h-4 w-4 text-sky-300" aria-hidden /> Your job search</h2>
                {jobs.data ? (
                  <div className="relative mt-5 grid grid-cols-2 gap-5 text-sm">
                    {[['Open jobs', jobs.data.openJobs, '/student/jobs'], ['You qualify for', jobs.data.eligibleJobs, '/student/jobs'],
                      ['Applications', jobs.data.applications, '/student/applications'], ['Shortlisted', jobs.data.shortlisted, '/student/applications']].map(([label, n, to]) => (
                      <Link key={label} to={to} className="-m-2 block rounded-xl p-2 transition-colors hover:bg-white/10">
                        <span className="block text-xs text-navy-200">{label}</span><span className="block text-3xl font-extrabold">{n}</span>
                      </Link>
                    ))}
                  </div>
                ) : <p className="relative mt-4 text-sm text-navy-200">{jobs.error || 'Loading...'}</p>}
                <Link to="/student/jobs" className="relative mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-navy-900 shadow-sm transition-all hover:shadow-glow">
                  <Briefcase className="h-4 w-4" aria-hidden /> Browse jobs
                </Link>
              </section>
            </div>

            {!jobs.loading && !exams.loading && (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                <div className="lg:col-span-2"><ReadinessCard profile={data} activity={activity} /></div>
                <PracticeCta />
              </div>
            )}

            <MockInterviewCta />

            <LeaderboardCta />

            <AchievementsPanel sessions={sessions} compact />

            <div className="grid items-start gap-6 lg:grid-cols-2">
              <Recommended state={recommended} />
              <SkillsInDemand />
            </div>

            <div className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${examsWaiting === null ? 'lg:grid-cols-4' : 'lg:grid-cols-3 xl:grid-cols-5'}`}>
              {examsWaiting !== null && (
                <StatCard to="/student/exams" icon={ClipboardCheck} tone="rose" label="Online exams" value={examsWaiting}
                  hint={examsWaiting > 0 ? 'Waiting for you to take' : 'Nothing waiting right now'} />
              )}
              {progress && (
                <>
                  <StatCard to="/student/interviews" icon={CalendarClock} tone="amber" label="Upcoming interviews" value={progress.interviewsUpcoming} />
                  <StatCard to="/student/offers" icon={Handshake} tone="violet" label="Offers waiting for your answer" value={progress.offersOpen} hint={progress.offersOpen > 0 ? 'Open them before they expire' : undefined} />
                  <StatCard to="/student/offers" icon={PartyPopper} tone="green" label="Offers accepted" value={progress.offersAccepted} />
                </>
              )}
              <StatCard to="/student/notifications" icon={Bell} tone="blue" label="Unread notifications" value={unread.count} />
            </div>

            <div className="grid items-start gap-6 lg:grid-cols-2">
              <VisibilityCard />
              <AnnouncementsPanel />
              <UpcomingDrives />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard to="/student/skills" icon={Award} tone="violet" label="Skills" value={data.skills} />
              <StatCard to="/student/projects" icon={FolderGit2} tone="blue" label="Projects" value={data.projects} />
              <StatCard to="/student/resume" icon={FileText} tone="amber" label="Resume versions" value={data.resumes} />
              <StatCard to="/student/skills" icon={ClipboardList} tone="green" label="Certifications & internships" value={data.certifications + data.internships} />
            </div>
          </div>
        )}
      </LoadState>
    </>
  )
}
