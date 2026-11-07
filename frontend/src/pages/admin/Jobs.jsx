import { useState } from 'react'
import { Briefcase, Building2, CalendarClock, ClipboardList } from 'lucide-react'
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
import { adminService } from '../../services/adminService'
import { analyticsService } from '../../services/phase9Service'
import { parseApiError } from '../../services/api'
import { JOB_STATUS, JOB_TYPES, labelOf, lookup } from '../../utils/status'
import { formatDateTime } from '../../utils/dates'

const STATUS_OPTIONS = [{ value: '', label: 'All' }, { value: 'PUBLISHED', label: 'Published' }, { value: 'DRAFT', label: 'Draft' }, { value: 'CLOSED', label: 'Closed' }, { value: 'ARCHIVED', label: 'Archived' }]

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)

export default function Jobs() {
  useDocumentTitle('Job management')
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('PUBLISHED')
  const [page, setPage] = useState(0)
  const q = useDebounce(search.trim(), 300)
  const { data, loading, error, reload } = usePagedQuery(adminService.jobs, { q, status, page, size: 20 })
  // The cards are an extra: while loading, or if this fails, the page shows no cards and works as before.
  const totals = useAsync(() => analyticsService.admin()).data
  const [pending, setPending] = useState(null)
  const [busy, setBusy] = useState(false)

  const run = async () => {
    setBusy(true)
    try {
      await adminService.setJobStatus(pending.job.id, pending.to)
      toast.success(`Job ${pending.to.toLowerCase()}.`)
      setPending(null)
      reload()
    } catch (e) {
      toast.error(parseApiError(e).message)
      setPending(null)
    } finally {
      setBusy(false)
    }
  }

  const columns = [
    { key: 'title', header: 'Job', render: (j) => (<div><p className="font-medium text-navy-900">{j.title}</p><p className="text-xs text-slate-500">{j.companyName} &middot; {labelOf(JOB_TYPES, j.jobType)}</p></div>) },
    { key: 'status', header: 'Status', render: (j) => { const s = lookup(JOB_STATUS, j.status); return <Badge tone={s.tone}>{s.label}</Badge> } },
    { key: 'eligibility', header: 'Criteria', render: (j) => (<p className="text-xs text-slate-600">CGPA {Number(j.minCgpa) > 0 ? `>= ${j.minCgpa}` : 'any'}<br />Backlogs &lt;= {j.maxActiveBacklogs}</p>) },
    { key: 'deadline', header: 'Deadline', render: (j) => formatDateTime(j.applicationDeadline) },
    { key: 'applications', header: 'Applications', render: (j) => `${j.applicationCount} / ${j.openings} openings` },
    {
      key: 'actions', header: 'Actions', render: (j) => (
        <div className="flex gap-1.5">
          {j.status === 'PUBLISHED' && <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => setPending({ job: j, to: 'CLOSED' })} aria-label={`Close ${j.title}`}>Close</Button>}
          {(j.status === 'CLOSED' || j.status === 'DRAFT') && <Button variant="ghost" className="!px-3 !py-1.5 !text-red-600" onClick={() => setPending({ job: j, to: 'ARCHIVED' })} aria-label={`Archive ${j.title}`}>Archive</Button>}
        </div>
      ),
    },
  ]

  return (
    <>
      <PageHeader title="Job management" subtitle="Monitor every posting. You can close or archive a job; only recruiters publish." />
      {totals && typeof totals === 'object' && (
        <section aria-label="Job summary" className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard icon={Briefcase} label="Published jobs" value={num(totals.jobsPublished)} tone="blue" onClick={() => { setStatus('PUBLISHED'); setPage(0) }} active={status === 'PUBLISHED'} />
          <StatCard to="/admin/applications" icon={ClipboardList} label="Applications received" value={num(totals.applications)} tone="violet" />
          <StatCard to="/admin/interviews" icon={CalendarClock} label="Upcoming interviews" value={num(totals.interviewsUpcoming)} tone="amber" />
          <StatCard to="/admin/companies" icon={Building2} label="Approved companies" value={num(totals.companiesApproved)} tone="green" />
        </section>
      )}
      <FilterBar search={search} onSearch={(v) => { setSearch(v); setPage(0) }} searchPlaceholder="Search by job title or company"
        filters={[{ key: 'status', label: 'Status', value: status, options: STATUS_OPTIONS }]} onFilter={(_, v) => { setStatus(v); setPage(0) }} />
      {error && <Alert tone="error" className="mb-4">{error}</Alert>}
      <DataTable columns={columns} rows={data?.items} loading={loading && !data}
        empty={<EmptyState icon={Briefcase} title="No jobs match" description="Jobs appear here as recruiters create them." />}
        pagination={data && { page: data.page, totalPages: data.totalPages, onPage: setPage }} />
      <ConfirmDialog open={!!pending} danger loading={busy} title={pending?.to === 'CLOSED' ? 'Close this job?' : 'Archive this job?'}
        confirmLabel={pending?.to === 'CLOSED' ? 'Close job' : 'Archive'}
        message={pending ? `"${pending.job.title}" at ${pending.job.companyName} will ${pending.to === 'CLOSED' ? 'stop accepting applications' : 'be archived and cannot be reopened'}.` : ''}
        onConfirm={run} onClose={() => setPending(null)} />
    </>
  )
}
