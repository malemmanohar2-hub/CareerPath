import { useState } from 'react'
import { CheckCircle2, Clock, Handshake, IndianRupee, XCircle } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatCard from '../../components/StatCard'
import DataTable from '../../components/DataTable'
import FilterBar from '../../components/FilterBar'
import EmptyState from '../../components/EmptyState'
import Badge from '../../components/Badge'
import Alert from '../../components/Alert'
import Avatar from '../../components/Avatar'
import useAsync from '../../hooks/useAsync'
import useDebounce from '../../hooks/useDebounce'
import usePagedQuery from '../../hooks/usePagedQuery'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { offerService } from '../../services/offerService'
import { analyticsService } from '../../services/phase9Service'
import { OFFER_STATUS, lookup } from '../../utils/status'
import { formatDate } from '../../utils/files'
import { formatPackage } from '../../utils/dates'

const STATUS_OPTIONS = [{ value: '', label: 'All offers' }, ...Object.entries(OFFER_STATUS).filter(([k]) => k !== 'DRAFT').map(([value, s]) => ({ value, label: s.label }))]

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)

/** Offer numbers from the placement analytics, or null when they are not available. */
function offerStats(a) {
  if (!a || typeof a !== 'object') return null
  const status = (name) => num((Array.isArray(a.offersByStatus) ? a.offersByStatus : []).find((s) => s?.name === name)?.value)
  const hasPackages = num(a.packages?.count) > 0
  return {
    made: num(a.offersTotal),
    open: status('PUBLISHED'),
    accepted: num(a.offersAccepted),
    average: hasPackages ? formatPackage(a.packages.average) : '-',
    closed: status('DECLINED') + status('WITHDRAWN') + status('EXPIRED'),
    hasPackages,
  }
}

/** Placement office view: every offer across companies, read only. */
export default function AdminOffers() {
  useDocumentTitle('Offers')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(0)
  const q = useDebounce(search.trim(), 300)
  const { data, loading, error } = usePagedQuery(offerService.adminList, { q, status, page, size: 20 })
  const show = (value) => { setStatus((cur) => (cur === value ? '' : value)); setPage(0) }
  // The cards are an extra: while loading, or if this fails, the page shows no cards and works as before.
  const stats = offerStats(useAsync(() => analyticsService.admin()).data)

  const columns = [
    { key: 'candidate', header: 'Student', render: (o) => (
      <div className="flex items-center gap-3"><Avatar name={o.studentName} size="sm" rounded="full" />
        <div><p className="font-medium text-navy-900">{o.studentName}</p><p className="text-xs text-slate-500">{o.studentEmail}</p></div></div>) },
    { key: 'company', header: 'Company', render: (o) => (<div><p>{o.companyName}</p><p className="text-xs text-slate-500">{o.jobTitle}</p></div>) },
    { key: 'position', header: 'Position', render: (o) => o.designation },
    { key: 'package', header: 'Package', render: (o) => <span className="font-medium">{formatPackage(o.packageLpa)}</span> },
    { key: 'status', header: 'Status', render: (o) => { const s = lookup(OFFER_STATUS, o.status); return <Badge tone={s.tone}>{s.label}</Badge> } },
    { key: 'when', header: 'Offered / answered', render: (o) => (<div><p>{o.publishedAt ? formatDate(o.publishedAt) : 'Not published'}</p><p className="text-xs text-slate-500">{o.respondedAt ? `answered ${formatDate(o.respondedAt)}` : 'no answer yet'}</p></div>) },
  ]

  return (
    <>
      <PageHeader title="Offers" subtitle="Every offer made through CampusHire. Companies make them and students answer them; you can follow along here." />
      {stats && (
        <section aria-label="Offer summary" className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <StatCard icon={Handshake} label="Offers made" value={stats.made} tone="blue" onClick={() => show('')} />
          <StatCard icon={Clock} label="Open" value={stats.open} hint="Waiting for the student" tone="amber" onClick={() => show('PUBLISHED')} active={status === 'PUBLISHED'} />
          <StatCard icon={CheckCircle2} label="Accepted" value={stats.accepted} tone="green" onClick={() => show('ACCEPTED')} active={status === 'ACCEPTED'} />
          <StatCard onClick={() => show('ACCEPTED')} icon={IndianRupee} label="Average package" value={stats.average} hint={stats.hasPackages ? 'Across accepted offers' : 'No accepted offers yet'} tone="violet" />
          <StatCard icon={XCircle} label="Declined or expired" value={stats.closed} hint="Includes withdrawn" tone="rose" />
        </section>
      )}
      <FilterBar search={search} onSearch={(v) => { setSearch(v); setPage(0) }} searchPlaceholder="Search by student, company or job"
        filters={[{ key: 'status', label: 'Status', value: status, options: STATUS_OPTIONS }]} onFilter={(_, v) => { setStatus(v); setPage(0) }} />
      {error && <Alert tone="error" className="mb-4">{error}</Alert>}
      <DataTable columns={columns} rows={data?.items} loading={loading && !data} rowKey="id"
        empty={<EmptyState icon={Handshake} title="No offers yet" description="Offers appear here once companies start making them." />}
        pagination={data && { page: data.page, totalPages: data.totalPages, onPage: setPage }} />
    </>
  )
}
