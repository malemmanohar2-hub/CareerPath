import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Archive, Briefcase, CheckCircle2, ClipboardList, FileText, Plus } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatCard from '../../components/StatCard'
import DataTable from '../../components/DataTable'
import FilterBar from '../../components/FilterBar'
import EmptyState from '../../components/EmptyState'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import { ConfirmDialog } from '../../components/Modal'
import useAsync from '../../hooks/useAsync'
import useDebounce from '../../hooks/useDebounce'
import usePagedQuery from '../../hooks/usePagedQuery'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { jobService } from '../../services/jobService'
import { recruiterExamService } from '../../services/examService'
import { recruiterService } from '../../services/recruiterService'
import { parseApiError } from '../../services/api'
import { JOB_STATUS, JOB_TYPES, labelOf, lookup } from '../../utils/status'
import { formatDateTime, timeLeft } from '../../utils/dates'

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)

const TABS = [{ value: '', label: 'All' }, { value: 'PUBLISHED', label: 'Published' }, { value: 'DRAFT', label: 'Drafts' }, { value: 'CLOSED', label: 'Closed' }, { value: 'ARCHIVED', label: 'Archived' }]

/** Which status buttons make sense for each current status. */
const NEXT = {
  DRAFT: [{ to: 'PUBLISHED', label: 'Publish' }, { to: 'ARCHIVED', label: 'Archive' }],
  PUBLISHED: [{ to: 'CLOSED', label: 'Close' }],
  CLOSED: [{ to: 'PUBLISHED', label: 'Reopen' }, { to: 'ARCHIVED', label: 'Archive' }],
  ARCHIVED: [],
}

export default function ManageJobs() {
  useDocumentTitle('Manage jobs')
  const toast = useToast()
  const navigate = useNavigate()
  const me = useAsync(recruiterService.me)
  // The cards are an extra: while loading, or if this fails, the page shows no cards and works as before.
  const summary = useAsync(() => jobService.summary()).data
  // Same idea for the exam links: if the exams cannot be loaded the rows simply offer 'Add exam'.
  const exams = useAsync(() => recruiterExamService.list().catch(() => [])).data
  const examByJob = new Map((Array.isArray(exams) ? exams : []).map((e) => [e.jobId, e]))
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const q = useDebounce(search.trim(), 300)
  const { data, loading, error, reload } = usePagedQuery(jobService.list, { status, q, page, size: 20 })
  const [confirm, setConfirm] = useState(null) // { job, to?, remove? }
  const [busy, setBusy] = useState(false)

  const showStatus = (value) => { setStatus(value); setPage(0) }

  const copy = async (job) => {
    setBusy(true)
    try {
      const draft = await jobService.duplicate(job.id)
      toast.success('Copied as a draft. Review it, then publish.')
      navigate(`/recruiter/jobs/${draft.id}/edit`)
    } catch (e) {
      toast.error(parseApiError(e).message)
    } finally {
      setBusy(false)
    }
  }

  const run = async () => {
    setBusy(true)
    try {
      if (confirm.remove) { await jobService.remove(confirm.job.id); toast.success('Draft deleted.') }
      else { await jobService.setStatus(confirm.job.id, confirm.to); toast.success(`Job ${confirm.to.toLowerCase()}.`) }
      setConfirm(null)
      reload()
    } catch (e) {
      toast.error(parseApiError(e).message)
      setConfirm(null)
    } finally {
      setBusy(false)
    }
  }

  const canPost = me.data?.canPostJobs
  const columns = [
    { key: 'title', header: 'Job', render: (j) => (<div><p className="font-medium text-navy-900">{j.title}</p><p className="text-xs text-slate-500">{labelOf(JOB_TYPES, j.jobType)}{j.location ? ` · ${j.location}` : ''}</p></div>) },
    { key: 'status', header: 'Status', render: (j) => { const s = lookup(JOB_STATUS, j.status); return <Badge tone={s.tone}>{s.label}</Badge> } },
    { key: 'deadline', header: 'Deadline', render: (j) => (<div><p>{formatDateTime(j.applicationDeadline)}</p>{j.status === 'PUBLISHED' && <p className="text-xs text-slate-500">{timeLeft(j.applicationDeadline)}</p>}</div>) },
    { key: 'openings', header: 'Openings', render: (j) => j.openings },
    { key: 'applications', header: 'Applications', render: (j) => j.applicationCount },
    {
      key: 'actions', header: 'Actions', render: (j) => (
        <div className="flex flex-wrap gap-1.5">
          {j.status !== 'ARCHIVED' && canPost && <Link to={`/recruiter/jobs/${j.id}/edit`} className="btn btn-secondary !px-3 !py-1.5" aria-label={`Edit ${j.title}`}>Edit</Link>}
          {canPost && j.status === 'PUBLISHED' && (!j.applicationDeadline || new Date(j.applicationDeadline) > new Date()) && <Link to={`/recruiter/jobs/${j.id}/best-fit`} className="btn btn-secondary !px-3 !py-1.5" aria-label={`Best-fit candidates for ${j.title}`}>Best-fit candidates</Link>}
          {canPost && <Button variant="ghost" className="!px-3 !py-1.5" disabled={busy} onClick={() => copy(j)} aria-label={`Duplicate ${j.title}`}>Duplicate</Button>}
          {examByJob.has(j.id)
            ? <Link to={`/recruiter/exams/${examByJob.get(j.id).id}${examByJob.get(j.id).status === 'DRAFT' ? '/edit' : ''}`} className="btn btn-ghost !px-3 !py-1.5" aria-label={`Online exam for ${j.title}`}>Online exam</Link>
            : canPost && j.status !== 'ARCHIVED' && <Link to={`/recruiter/exams/new?jobId=${j.id}`} className="btn btn-ghost !px-3 !py-1.5" aria-label={`Add an online exam for ${j.title}`}>Add exam</Link>}
          {canPost && NEXT[j.status].map((n) => (
            <Button key={n.to} variant={n.to === 'PUBLISHED' ? 'primary' : 'secondary'} className="!px-3 !py-1.5" onClick={() => setConfirm({ job: j, to: n.to })} aria-label={`${n.label} ${j.title}`}>{n.label}</Button>
          ))}
          {canPost && j.status === 'DRAFT' && j.applicationCount === 0 && (
            <Button variant="ghost" className="!px-3 !py-1.5 !text-red-600" onClick={() => setConfirm({ job: j, remove: true })} aria-label={`Delete ${j.title}`}>Delete</Button>
          )}
        </div>
      ),
    },
  ]

  return (
    <>
      <PageHeader title="Manage jobs" subtitle="Publish, close and archive your company's job postings."
        actions={canPost && <Link to="/recruiter/jobs/new" className="btn btn-primary"><Plus className="h-4 w-4" aria-hidden /> Post a job</Link>} />
      {me.data && !canPost && (
        <Alert tone="warning" title="Company not approved yet" className="mb-4">You can manage jobs once the placement office approves your company.</Alert>
      )}
      {summary && typeof summary === 'object' && (
        <section aria-label="Job summary" className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <StatCard icon={Briefcase} label="Total jobs" value={num(summary.totalJobs)} tone="blue" onClick={() => showStatus('')} />
          <StatCard icon={CheckCircle2} label="Published" value={num(summary.jobsByStatus?.PUBLISHED)} tone="green" onClick={() => showStatus('PUBLISHED')} active={status === 'PUBLISHED'} />
          <StatCard icon={FileText} label="Drafts" value={num(summary.jobsByStatus?.DRAFT)} tone="amber" onClick={() => showStatus('DRAFT')} active={status === 'DRAFT'} />
          <StatCard icon={Archive} label="Closed" value={num(summary.jobsByStatus?.CLOSED)} tone="navy" onClick={() => showStatus('CLOSED')} active={status === 'CLOSED'} />
          <StatCard to="/recruiter/applications" icon={ClipboardList} label="Applications received" value={num(summary.totalApplications)} tone="violet" />
        </section>
      )}
      <div role="tablist" aria-label="Job status" className="mb-4 flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
        {TABS.map((t) => (
          <button key={t.label} role="tab" aria-selected={status === t.value} onClick={() => { setStatus(t.value); setPage(0) }}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors ${status === t.value ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500 hover:text-navy-800'}`}>{t.label}</button>
        ))}
      </div>
      <FilterBar search={search} onSearch={(v) => { setSearch(v); setPage(0) }} searchPlaceholder="Search by job title" />
      {error && <Alert tone="error" className="mb-4">{error}</Alert>}
      <DataTable columns={columns} rows={data?.items} loading={loading && !data}
        empty={<EmptyState icon={Briefcase} title="No jobs yet" description="Post your first job to start receiving applications."
          action={canPost && <Link to="/recruiter/jobs/new" className="btn btn-primary">Post a job</Link>} />}
        pagination={data && { page: data.page, totalPages: data.totalPages, onPage: setPage }} />
      <ConfirmDialog open={!!confirm} loading={busy} danger={!!confirm?.remove || confirm?.to === 'ARCHIVED' || confirm?.to === 'CLOSED'}
        title={confirm?.remove ? 'Delete this draft?' : `${confirm?.to === 'PUBLISHED' ? 'Publish' : confirm?.to === 'CLOSED' ? 'Close' : 'Archive'} this job?`}
        confirmLabel={confirm?.remove ? 'Delete' : confirm?.to === 'PUBLISHED' ? 'Publish' : confirm?.to === 'CLOSED' ? 'Close job' : 'Archive'}
        message={confirm?.remove ? `"${confirm?.job.title}" will be permanently deleted.`
          : confirm?.to === 'PUBLISHED' ? `"${confirm?.job.title}" will become visible to eligible students.`
            : confirm?.to === 'CLOSED' ? `"${confirm?.job.title}" will stop accepting applications.` : `"${confirm?.job.title}" will be archived and can no longer be edited or reopened.`}
        onConfirm={run} onClose={() => setConfirm(null)} />
    </>
  )
}
