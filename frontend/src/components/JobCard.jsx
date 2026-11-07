import { Link } from 'react-router-dom'
import { Briefcase, Check, Clock, MapPin } from 'lucide-react'
import Avatar from './Avatar'
import Badge from './Badge'
import SaveJobButton from './SaveJobButton'
import { APPLICATION_STATUS, ELIGIBILITY, JOB_TYPES, WORK_MODES, labelOf, lookup } from '../utils/status'
import { formatSalary, timeLeft } from '../utils/dates'

const DAY = 86400000

/** A job is open while it is published and its deadline is ahead. Saved jobs can outlive that. */
export const isOpen = (job) => (!job.status || job.status === 'PUBLISHED') && new Date(job.applicationDeadline).getTime() > Date.now()
const isNew = (job) => !!job.publishedAt && Date.now() - new Date(job.publishedAt).getTime() < 3 * DAY

/** One job in a list, with the server's eligibility verdict, the skills the student has or lacks, and a save button. */
export default function JobCard({ view, onSavedChange }) {
  const { job, eligibility, applicationStatus } = view
  const verdict = lookup(ELIGIBILITY, eligibility.status)
  const applied = applicationStatus ? lookup(APPLICATION_STATUS, applicationStatus) : null
  const missing = new Set(eligibility.missingRequiredSkills.map((s) => s.toLowerCase()))
  const open = isOpen(job)
  const urgent = open && new Date(job.applicationDeadline).getTime() - Date.now() < 2 * DAY
  return (
    <article className={`card card-hover flex flex-col p-5 ${open ? '' : 'opacity-80'}`}>
      <div className="flex items-start gap-3">
        <Avatar name={job.companyName} size="lg" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold">
            {open ? <Link to={`/student/jobs/${job.id}`} className="hover:underline">{job.title}</Link> : job.title}
          </h2>
          <p className="truncate text-sm text-slate-600">
            {job.companyId ? <Link to={`/student/companies/${job.companyId}`} className="hover:underline">{job.companyName}</Link> : job.companyName}
          </p>
        </div>
        {!open ? <Badge tone="warning">Closed</Badge>
          : applied ? <Badge tone={applied.tone}>{applied.label}</Badge> : <Badge tone={verdict.tone}>{verdict.label}</Badge>}
      </div>
      <dl className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
        <div className="flex items-center gap-1"><Briefcase className="h-3.5 w-3.5" aria-hidden /><dt className="sr-only">Type</dt><dd>{labelOf(JOB_TYPES, job.jobType)}</dd></div>
        {job.location && <div className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden /><dt className="sr-only">Location</dt><dd>{job.location} ({labelOf(WORK_MODES, job.workMode)})</dd></div>}
        {open && <div className={`flex items-center gap-1 ${urgent ? 'font-semibold text-red-600' : ''}`}><Clock className="h-3.5 w-3.5" aria-hidden /><dt className="sr-only">Deadline</dt><dd>{timeLeft(job.applicationDeadline)}</dd></div>}
      </dl>
      <p className="mt-2 flex items-center justify-between gap-2 text-sm font-semibold text-navy-900">
        {formatSalary(job.salaryMinLpa, job.salaryMaxLpa)}
        <span className="flex items-center gap-1">
          {open && isNew(job) && <Badge tone="success">New</Badge>}
          <SaveJobButton jobId={job.id} title={job.title} saved={view.saved} onChange={onSavedChange} />
        </span>
      </p>
      <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Required skills">
        {job.requiredSkills.slice(0, 5).map((s) => (
          <li key={s} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${missing.has(s.toLowerCase()) ? 'border border-amber-300 bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700'}`}>
            {!missing.has(s.toLowerCase()) && <Check className="h-3 w-3" aria-hidden />}{s}
            <span className="sr-only">{missing.has(s.toLowerCase()) ? '(you do not have this)' : '(you have this)'}</span>
          </li>
        ))}
        {job.requiredSkills.length > 5 && <li><Badge>+{job.requiredSkills.length - 5}</Badge></li>}
      </ul>
      <div className="mt-auto flex items-center justify-between pt-4 text-xs text-slate-500">
        <span className="flex items-center gap-2">
          Skill match
          <span className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100" aria-hidden><span className="block h-full rounded-full bg-sky-500" style={{ width: `${eligibility.skillMatchPercent}%` }} /></span>
          <strong className="text-navy-800">{eligibility.skillMatchPercent}%</strong>
        </span>
        {open && <Link to={`/student/jobs/${job.id}`} className="font-semibold text-sky-600 hover:underline">View details</Link>}
      </div>
    </article>
  )
}
