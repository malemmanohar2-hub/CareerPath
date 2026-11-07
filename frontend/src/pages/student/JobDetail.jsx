import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Briefcase, CalendarClock, Link2, MapPin, Users } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import EligibilityPanel from '../../components/EligibilityPanel'
import LoadState from '../../components/LoadState'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import JobCard, { isOpen } from '../../components/JobCard'
import SaveJobButton from '../../components/SaveJobButton'
import JobMatchCard from '../../components/JobMatchCard'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { studentJobService } from '../../services/jobService'
import { parseApiError } from '../../services/api'
import { APPLICATION_STATUS, JOB_TYPES, ROUND_TYPES, WORK_MODES, labelOf, lookup } from '../../utils/status'
import { formatDateTime, formatSalary, timeLeft } from '../../utils/dates'

export default function JobDetail() {
  const { id } = useParams()
  // a fresh instance per job, so moving to a similar job loads that job instead of keeping the old one
  return <JobBody key={id} id={id} />
}

function JobBody({ id }) {
  const toast = useToast()
  const navigate = useNavigate()
  const { data: view, loading, error, reload } = useAsync(() => studentJobService.detail(id))
  // an extra: if it fails or is empty the page simply shows no suggestions
  const similar = useAsync(() => studentJobService.similar(id)).data
  // also an extra: while it loads there is a skeleton, and if it fails the card is simply not shown
  const match = useAsync(() => studentJobService.jobMatch(id))
  const [applying, setApplying] = useState(false)
  useDocumentTitle(view?.job.title || 'Job')

  const apply = async () => {
    setApplying(true)
    try {
      await studentJobService.apply(view.job.id)
      toast.success('Application submitted.')
      navigate('/student/applications')
    } catch (e) {
      toast.error(parseApiError(e).message)
      reload() // the server's verdict may have changed
    } finally {
      setApplying(false)
    }
  }

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/student/jobs/${id}`)
      toast.success('Link copied.')
    } catch {
      toast.error('Could not copy the link. Copy it from the address bar instead.')
    }
  }

  const job = view?.job
  const applied = view?.applicationStatus ? lookup(APPLICATION_STATUS, view.applicationStatus) : null
  const canApply = view && !view.applicationId && view.eligibility.status === 'ELIGIBLE'

  return (
    <>
      <Link to="/student/jobs" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-sky-600 hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden /> Back to jobs</Link>
      <LoadState loading={loading} error={error} onRetry={reload}>
        {view && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
            <div className="space-y-6 lg:col-span-3">
              <PageHeader title={job.title} subtitle={job.companyName} actions={applied && <Badge tone={applied.tone}>{applied.label}</Badge>} />
              <section className="card p-6" aria-labelledby="about-h">
                <h2 id="about-h" className="sr-only">About this job</h2>
                <dl className="grid gap-4 text-sm sm:grid-cols-2">
                  <div className="flex items-start gap-2"><Briefcase className="mt-0.5 h-4 w-4 text-slate-400" aria-hidden /><div><dt className="text-xs text-slate-500">Type</dt><dd className="font-medium">{labelOf(JOB_TYPES, job.jobType)}</dd></div></div>
                  <div className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 text-slate-400" aria-hidden /><div><dt className="text-xs text-slate-500">Location</dt><dd className="font-medium">{job.location || '-'} ({labelOf(WORK_MODES, job.workMode)})</dd></div></div>
                  <div><dt className="text-xs text-slate-500">Salary</dt><dd className="font-medium">{formatSalary(job.salaryMinLpa, job.salaryMaxLpa)}</dd></div>
                  <div className="flex items-start gap-2"><Users className="mt-0.5 h-4 w-4 text-slate-400" aria-hidden /><div><dt className="text-xs text-slate-500">Openings</dt><dd className="font-medium">{job.openings}</dd></div></div>
                  <div className="flex items-start gap-2 sm:col-span-2"><CalendarClock className="mt-0.5 h-4 w-4 text-slate-400" aria-hidden /><div><dt className="text-xs text-slate-500">Apply before</dt><dd className="font-medium">{formatDateTime(job.applicationDeadline)} <span className="font-normal text-slate-500">({timeLeft(job.applicationDeadline)})</span></dd></div></div>
                </dl>
                <h3 className="mt-6 text-sm font-semibold">Description</h3>
                <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{job.description}</p>

                <h3 className="mt-6 text-sm font-semibold">Requirements</h3>
                <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-slate-700">
                  <li>Minimum CGPA: {Number(job.minCgpa) > 0 ? job.minCgpa : 'none'}</li>
                  <li>Active backlogs allowed: {job.maxActiveBacklogs}</li>
                  <li>Graduation year: {job.graduationYear ?? 'any'}</li>
                  <li>Departments: {job.allowedDepartments.length ? job.allowedDepartments.join(', ') : 'all'}</li>
                </ul>
                {job.requiredSkills.length > 0 && (<><h3 className="mt-5 text-sm font-semibold">Required skills</h3><div className="mt-2 flex flex-wrap gap-1.5">{job.requiredSkills.map((s) => <Badge key={s} tone="info">{s}</Badge>)}</div></>)}
                {job.preferredSkills.length > 0 && (<><h3 className="mt-5 text-sm font-semibold">Preferred skills</h3><div className="mt-2 flex flex-wrap gap-1.5">{job.preferredSkills.map((s) => <Badge key={s}>{s}</Badge>)}</div></>)}
                {job.rounds.length > 0 && (
                  <>
                    <h3 className="mt-5 text-sm font-semibold">Recruitment process</h3>
                    <ol className="mt-2 space-y-1 text-sm text-slate-700">{job.rounds.map((r) => <li key={r.roundNo}>{r.roundNo}. {labelOf(ROUND_TYPES, r.roundType)}{r.description ? ` - ${r.description}` : ''}</li>)}</ol>
                  </>
                )}
              </section>
            </div>

            <div className="space-y-4 lg:col-span-2">
              <EligibilityPanel eligibility={view.eligibility} />
              <JobMatchCard match={match.data} loading={match.loading} />
              {view.applicationId ? (
                <Link to="/student/applications" className="btn btn-secondary w-full">View my application</Link>
              ) : (
                <>
                  <Button className="w-full" onClick={apply} loading={applying} disabled={!canApply}>Apply now</Button>
                  {!canApply && <Alert tone="info">{view.eligibility.status === 'NOT_VERIFIED'
                    ? 'Complete the items marked "not verified" and wait for enrolment verification to apply.'
                    : 'You do not meet every requirement for this job, so applying is disabled. The server checks this again when you apply.'}</Alert>}
                </>
              )}
              <div className={`grid gap-3 ${isOpen(job) || view.saved ? 'grid-cols-2' : ''}`}>
                {(isOpen(job) || view.saved) && <SaveJobButton variant="button" jobId={job.id} title={job.title} saved={view.saved} />}
                <button type="button" onClick={copyLink} className="btn btn-secondary w-full"><Link2 className="h-4 w-4" aria-hidden /> Copy link</button>
              </div>
            </div>

            {Array.isArray(similar) && similar.length > 0 && (
              <section className="lg:col-span-5" aria-labelledby="similar-h">
                <h2 id="similar-h" className="mb-3 text-base font-semibold">Similar jobs</h2>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{similar.map((v) => <JobCard key={v.job.id} view={v} />)}</div>
              </section>
            )}
          </div>
        )}
      </LoadState>
    </>
  )
}
