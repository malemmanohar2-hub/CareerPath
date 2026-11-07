import { Link } from 'react-router-dom'
import { CalendarClock, ExternalLink, MapPin, Phone, Video } from 'lucide-react'
import Badge from './Badge'
import CalendarDownloadButton from './CalendarDownloadButton'
import { formatTime } from '../utils/calendar'
import { formatDate } from '../utils/files'

const ROUND = { TECHNICAL: 'Technical interview', HR: 'HR interview', ASSESSMENT: 'Assessment', GROUP_DISCUSSION: 'Group discussion' }
export const INTERVIEW_STATUS = {
  SCHEDULED: { tone: 'info', label: 'Scheduled' },
  RESCHEDULED: { tone: 'info', label: 'Rescheduled' },
  RESCHEDULE_REQUESTED: { tone: 'warning', label: 'Reschedule requested' },
  COMPLETED: { tone: 'success', label: 'Completed' },
  CANCELLED: { tone: 'neutral', label: 'Cancelled' },
  NO_SHOW: { tone: 'danger', label: 'No show' },
}
const MODE_ICON = { ONLINE: Video, ONSITE: MapPin, PHONE: Phone }
const RESULT_TONE = { PASS: 'success', FAIL: 'danger', HOLD: 'warning' }

/**
 * One interview. `audience` = 'student' | 'recruiter' | 'admin' decides what is shown (feedback is recruiter/admin only).
 * `actions` is rendered at the bottom (buttons supplied by the page).
 * An ONLINE interview that is still live gets 'Join video call' (the in-app call at /call/:id); an external meeting link, when there is one, stays beside it.
 */
export default function InterviewCard({ interview: i, audience, actions }) {
  const status = INTERVIEW_STATUS[i.status] || INTERVIEW_STATUS.SCHEDULED
  const ModeIcon = MODE_ICON[i.mode] || Video
  const live = i.status === 'SCHEDULED' || i.status === 'RESCHEDULED' || i.status === 'RESCHEDULE_REQUESTED'
  return (
    <article className="card card-hover p-4" aria-label={`${ROUND[i.roundType]} for ${i.jobTitle}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-navy-900">{ROUND[i.roundType] || i.roundType}</h3>
          <p className="text-sm text-slate-600">
            {audience === 'student' ? `${i.jobTitle} at ${i.companyName}` : `${i.studentName} · ${i.jobTitle}`}
            {audience !== 'student' && i.studentDepartment ? ` · ${i.studentDepartment}` : ''}
          </p>
        </div>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>

      <dl className="mt-3 grid gap-2 text-sm text-slate-600 sm:grid-cols-2">
        <div className="flex items-center gap-2"><CalendarClock className="h-4 w-4 text-slate-400" aria-hidden />
          <dt className="sr-only">When</dt><dd>{formatDate(i.scheduledStart)}, {formatTime(i.scheduledStart)} - {formatTime(i.scheduledEnd)}</dd></div>
        <div className="flex items-center gap-2"><ModeIcon className="h-4 w-4 text-slate-400" aria-hidden />
          <dt className="sr-only">Mode</dt><dd>{i.mode === 'ONLINE' ? 'Online' : i.mode === 'ONSITE' ? i.location || 'On-site' : 'Phone'}</dd></div>
      </dl>

      {i.mode === 'ONLINE' && live && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link to={`/call/${i.id}`} className="btn btn-primary !py-1.5"><Video className="h-4 w-4" aria-hidden /> Join video call</Link>
          {i.meetingLink && (
            <a href={i.meetingLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-600 hover:underline">
              <ExternalLink className="h-4 w-4" aria-hidden /> Join meeting
            </a>
          )}
        </div>
      )}
      {i.instructions && <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600"><span className="font-semibold text-slate-700">Instructions: </span>{i.instructions}</p>}
      {i.status === 'RESCHEDULE_REQUESTED' && i.rescheduleReason && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900"><span className="font-semibold">Reschedule requested: </span>{i.rescheduleReason}</p>
      )}
      {audience !== 'student' && i.feedback?.length > 0 && (
        <ul className="mt-3 space-y-2" aria-label="Interview feedback">
          {i.feedback.map((f, k) => (
            <li key={k} className="rounded-lg border border-slate-100 px-3 py-2 text-xs text-slate-600">
              <div className="flex items-center gap-2"><Badge tone={RESULT_TONE[f.result]}>{f.result}</Badge><span className="font-semibold text-slate-700">{f.rating}/5</span></div>
              {f.strengths && <p className="mt-1"><span className="font-semibold">Strengths: </span>{f.strengths}</p>}
              {f.improvements && <p><span className="font-semibold">To improve: </span>{f.improvements}</p>}
            </li>
          ))}
        </ul>
      )}
      {(actions || i.status !== 'CANCELLED') && (
        <div className="mt-4 flex flex-wrap gap-2">
          {actions}
          {i.status !== 'CANCELLED' && <CalendarDownloadButton interviewId={i.id} variant="ghost" className="!py-1.5" />}
        </div>
      )}
    </article>
  )
}
