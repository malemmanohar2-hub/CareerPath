import { useState } from 'react'
import { Award, FileText, Hourglass, XCircle } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatCard from '../../components/StatCard'
import DataTable from '../../components/DataTable'
import FilterBar from '../../components/FilterBar'
import EmptyState from '../../components/EmptyState'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import useAsync from '../../hooks/useAsync'
import useDebounce from '../../hooks/useDebounce'
import usePagedQuery from '../../hooks/usePagedQuery'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { adminApplicationService, analyticsService } from '../../services/phase9Service'
import { APPLICATION_STATUS, lookup } from '../../utils/status'
import { formatDate } from '../../utils/files'

const STATUS_OPTIONS = [{ value: '', label: 'All statuses' }, ...Object.entries(APPLICATION_STATUS).map(([value, s]) => ({ value, label: s.label }))]

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const IN_PROGRESS = ['APPLIED', 'UNDER_REVIEW', 'SHORTLISTED', 'ASSESSMENT', 'TECHNICAL_INTERVIEW', 'HR_INTERVIEW']

/** Application numbers from the placement analytics, or null when they are not available. */
function applicationStats(a) {
  if (!a || typeof a !== 'object') return null
  const list = Array.isArray(a.applicationsByStatus) ? a.applicationsByStatus : []
  const sum = (names) => list.filter((s) => names.includes(s?.name)).reduce((t, s) => t + num(s.value), 0)
  return { total: num(a.applications), inProgress: sum(IN_PROGRESS), selected: sum(['SELECTED', 'OFFER_ACCEPTED']), rejected: sum(['REJECTED']) }
}

/** Placement office: every application across all companies, read only. */
export default function Applications() {
  useDocumentTitle('All applications')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(0)
  const q = useDebounce(search.trim(), 300)
  const { data, loading, error, reload } = usePagedQuery(adminApplicationService.list, { status, q, page, size: 20 })
  const show = (value) => { setStatus((cur) => (cur === value ? '' : value)); setPage(0) }
  const filtered = !!(q || status)
  // The cards are an extra: while loading, or if this fails, the page shows no cards and works as before.
  const stats = applicationStats(useAsync(() => analyticsService.admin()).data)

  const columns = [
    { key: 'student', header: 'Student', render: (a) => (<div><p className="font-medium text-navy-900">{a.studentName}</p><p className="break-all text-xs text-slate-500">{a.studentEmail}</p></div>) },
    { key: 'department', header: 'Department', render: (a) => a.department || <span className="text-slate-500">-</span> },
    { key: 'job', header: 'Job', render: (a) => (<div><p className="font-medium text-navy-900">{a.jobTitle}</p><p className="text-xs text-slate-500">{a.companyName}</p></div>) },
    { key: 'status', header: 'Status', render: (a) => { const s = lookup(APPLICATION_STATUS, a.status); return <Badge tone={s.tone}>{s.label}</Badge> } },
    { key: 'applied', header: 'Applied', render: (a) => <span className="whitespace-nowrap">{formatDate(a.appliedAt)}</span> },
    { key: 'updated', header: 'Last update', render: (a) => <span className="whitespace-nowrap">{formatDate(a.updatedAt)}</span> },
  ]

  return (
    <>
      <PageHeader title="All applications" subtitle="Every application across all companies. This list is read-only; recruiters move applications forward." />
      {stats && (
        <section aria-label="Application summary" className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard icon={FileText} label="Total applications" value={stats.total} tone="blue" onClick={() => show('')} />
          <StatCard icon={Hourglass} label="In progress" value={stats.inProgress} tone="amber" />
          <StatCard icon={Award} label="Selected or placed" value={stats.selected} tone="green" />
          <StatCard icon={XCircle} label="Not selected" value={stats.rejected} tone="rose" onClick={() => show('REJECTED')} active={status === 'REJECTED'} />
        </section>
      )}
      <FilterBar search={search} onSearch={(v) => { setSearch(v); setPage(0) }} searchPlaceholder="Search by student, email, company or job"
        filters={[{ key: 'status', label: 'Status', value: status, options: STATUS_OPTIONS }]} onFilter={(_, v) => { setStatus(v); setPage(0) }} />
      {error ? (
        <Alert tone="error" title="Could not load applications">
          <p>{error}</p>
          <Button variant="secondary" className="mt-3 !py-1.5" onClick={reload}>Try again</Button>
        </Alert>
      ) : (
        <DataTable columns={columns} rows={data?.items} loading={loading && !data} rowKey="applicationId"
          empty={<EmptyState icon={FileText} title={filtered ? 'No matching applications' : 'No applications yet'}
            description={filtered ? 'Try a different search or status.' : 'Applications appear here as soon as students apply.'} />}
          pagination={data && { page: data.page, totalPages: data.totalPages, onPage: setPage }} />
      )}
    </>
  )
}
