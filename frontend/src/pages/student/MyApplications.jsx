import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Award, ClipboardList, Hourglass, ListChecks, XCircle } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatCard from '../../components/StatCard'
import ApplicationTimeline from '../../components/ApplicationTimeline'
import ApplicationStepper from '../../components/ApplicationStepper'
import Avatar from '../../components/Avatar'
import LoadState from '../../components/LoadState'
import EmptyState from '../../components/EmptyState'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import { ConfirmDialog } from '../../components/Modal'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { studentJobService } from '../../services/jobService'
import { parseApiError } from '../../services/api'
import { APPLICATION_STATUS, lookup } from '../../utils/status'
import { formatDate } from '../../utils/files'

const ACTION = {
  WITHDRAWN: { label: 'Withdraw application', variant: 'secondary', danger: true, title: 'Withdraw this application?', confirm: 'Withdraw', message: 'The recruiter will no longer consider you for this job. This cannot be undone.' },
  OFFER_ACCEPTED: { label: 'Accept offer', variant: 'primary', danger: false, title: 'Accept this offer?', confirm: 'Accept offer', message: 'You will be marked as placed. Make sure this is the offer you want.' },
  OFFER_DECLINED: { label: 'Decline offer', variant: 'secondary', danger: true, title: 'Decline this offer?', confirm: 'Decline offer', message: 'This cannot be undone.' },
}

const IN_PROGRESS = ['APPLIED', 'UNDER_REVIEW', 'SHORTLISTED', 'ASSESSMENT', 'TECHNICAL_INTERVIEW', 'HR_INTERVIEW']
const SHORTLISTED_OR_FURTHER = ['SHORTLISTED', 'ASSESSMENT', 'TECHNICAL_INTERVIEW', 'HR_INTERVIEW', 'SELECTED', 'OFFER_ACCEPTED', 'OFFER_DECLINED']
const SELECTED = ['SELECTED', 'OFFER_ACCEPTED']
const VIEWS = {
  inProgress: IN_PROGRESS,
  shortlisted: SHORTLISTED_OR_FURTHER,
  selected: SELECTED,
  rejected: ['REJECTED'],
}

function summarise(apps) {
  const count = (statuses) => apps.filter((a) => statuses.includes(a?.status)).length
  return {
    total: apps.length,
    inProgress: count(IN_PROGRESS),
    shortlisted: count(SHORTLISTED_OR_FURTHER),
    selected: count(SELECTED),
    rejected: count(['REJECTED']),
  }
}

export default function MyApplications() {
  useDocumentTitle('My applications')
  const toast = useToast()
  const { data, loading, error, reload } = useAsync(studentJobService.applications)
  const [pending, setPending] = useState(null) // { app, action }
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState('all') // set by clicking a summary card

  const run = async () => {
    setBusy(true)
    try {
      await studentJobService.changeStatus(pending.app.id, pending.action)
      toast.success('Application updated.')
      setPending(null)
      reload()
    } catch (e) {
      toast.error(parseApiError(e).message)
      setPending(null)
      reload()
    } finally {
      setBusy(false)
    }
  }

  const a = pending && ACTION[pending.action]
  const pick = (v) => setView((cur) => (cur === v ? 'all' : v))
  const shown = view === 'all' ? data : data?.filter((x) => VIEWS[view].includes(x?.status))
  const stats = Array.isArray(data) && data.length > 0 ? summarise(data) : null

  return (
    <>
      <PageHeader title="My applications" subtitle="Track every application and see recruiter feedback." />
      {stats && (
        <section aria-label="Application summary" className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <StatCard icon={ClipboardList} label="Total applications" value={stats.total} tone="blue" onClick={() => setView('all')} />
          <StatCard icon={Hourglass} label="In progress" value={stats.inProgress} tone="amber" onClick={() => pick('inProgress')} active={view === 'inProgress'} />
          <StatCard icon={ListChecks} label="Shortlisted or further" value={stats.shortlisted} tone="violet" onClick={() => pick('shortlisted')} active={view === 'shortlisted'} />
          <StatCard icon={Award} label="Selected / offers" value={stats.selected} tone="green" onClick={() => pick('selected')} active={view === 'selected'} />
          <StatCard icon={XCircle} label="Not selected" value={stats.rejected} tone="rose" onClick={() => pick('rejected')} active={view === 'rejected'} />
        </section>
      )}
      <LoadState loading={loading} error={error} onRetry={reload}>
        {data?.length === 0 ? (
          <EmptyState icon={ClipboardList} title="No applications yet" description="Find a job you are eligible for and apply."
            action={<Link to="/student/jobs" className="btn btn-primary">Browse jobs</Link>} />
        ) : (
          <div className="space-y-4">
            {shown?.length === 0 && <p className="card p-6 text-center text-sm text-slate-500">No applications in this group. Click the card again to see everything.</p>}
            {shown?.map((app) => {
              const s = lookup(APPLICATION_STATUS, app.status)
              return (
                <article key={app.id} className="card card-hover p-5" aria-label={`${app.jobTitle} at ${app.companyName}`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5">
                      <Avatar name={app.companyName} size="lg" />
                      <div>
                        <h2 className="text-base font-semibold"><Link to={`/student/jobs/${app.jobId}`} className="hover:underline">{app.jobTitle}</Link></h2>
                        <p className="text-sm text-slate-600">{app.companyName} &middot; applied {formatDate(app.appliedAt)} &middot; resume v{app.resumeVersion}</p>
                      </div>
                    </div>
                    <Badge tone={s.tone}>{s.label}</Badge>
                  </div>

                  {app.recruiterFeedback && (
                    <Alert tone={app.status === 'REJECTED' ? 'error' : 'info'} title="Recruiter feedback" className="mt-4">{app.recruiterFeedback}</Alert>
                  )}
                  {app.status === 'ASSESSMENT' && (
                    <Alert tone="info" title="You have an online assessment" className="mt-4">
                      This job has a written round. <Link to="/student/exams" className="font-semibold underline">Online assessment: open exams</Link> to read the instructions and take it before the window closes.
                    </Alert>
                  )}
                  {app.status === 'SELECTED' && (
                    <Alert tone="success" title="Congratulations, you have been selected!" className="mt-4">
                      {app.hasOffer ? (<>The company has made you an offer. <Link to="/student/offers" className="font-semibold underline">Review and answer it on the Offers page</Link>.</>)
                        : app.allowedActions.length > 0 ? 'Please accept or decline below.' : 'The company is preparing your offer. You will be notified when it is ready.'}
                    </Alert>
                  )}

                  {app.status !== 'WITHDRAWN' && <div className="mt-5 max-w-md"><ApplicationStepper status={app.status} history={app.history} /></div>}

                  <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-[1fr_auto] md:items-start">
                    <ApplicationTimeline history={app.history} />
                    {app.allowedActions.length > 0 && (
                      <div className="flex flex-col gap-2">
                        {app.allowedActions.map((act) => ACTION[act] && (
                          <Button key={act} variant={ACTION[act].variant} onClick={() => setPending({ app, action: act })}>{ACTION[act].label}</Button>
                        ))}
                      </div>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </LoadState>
      <ConfirmDialog open={!!pending} danger={a?.danger} loading={busy} title={a?.title} confirmLabel={a?.confirm} message={a?.message} onConfirm={run} onClose={() => setPending(null)} />
    </>
  )
}
