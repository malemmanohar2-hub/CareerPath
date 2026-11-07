import { useState } from 'react'
import { Ban, Building2, CheckCircle2, Hourglass, UserCheck, XCircle } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatCard from '../../components/StatCard'
import DataTable from '../../components/DataTable'
import FilterBar from '../../components/FilterBar'
import EmptyState from '../../components/EmptyState'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import CompanyReviewModal from '../../components/CompanyReviewModal'
import useAsync from '../../hooks/useAsync'
import useDebounce from '../../hooks/useDebounce'
import usePagedQuery from '../../hooks/usePagedQuery'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { adminService } from '../../services/adminService'
import { COMPANY_STATUS, lookup } from '../../utils/status'
import { formatDate } from '../../utils/files'

const STATUS_OPTIONS = [{ value: '', label: 'All' }, { value: 'PENDING', label: 'Pending' }, { value: 'APPROVED', label: 'Approved' }, { value: 'REJECTED', label: 'Rejected' }, { value: 'SUSPENDED', label: 'Suspended' }]

const ALL_ACTIONS = {
  APPROVED: { key: 'APPROVED', label: 'Approve', variant: 'primary' },
  REJECTED: { key: 'REJECTED', label: 'Reject', variant: 'danger', needsReason: true },
  SUSPENDED: { key: 'SUSPENDED', label: 'Suspend', variant: 'danger', needsReason: true },
}

/** Which decisions make sense from each current status. */
const ALLOWED = {
  PENDING: ['APPROVED', 'REJECTED'],
  APPROVED: ['SUSPENDED', 'REJECTED'],
  REJECTED: ['APPROVED'],
  SUSPENDED: ['APPROVED'],
}

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)

export default function Companies() {
  useDocumentTitle('Company management')
  const toast = useToast()
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [reviewing, setReviewing] = useState(null)
  const q = useDebounce(search.trim(), 300)
  const { data, loading, error, reload } = usePagedQuery(adminService.companies, { q, status, page, size: 20 })
  // The cards are an extra: while loading, or if this fails, the page shows no cards and works as before.
  const totals = useAsync(() => adminService.dashboard()).data

  const show = (value) => { setStatus((cur) => (cur === value ? '' : value)); setPage(0) }

  const decide = async (key, remarks) => {
    await adminService.setCompanyStatus(reviewing.id, { status: key, remarks: remarks || undefined })
    toast.success(`${reviewing.name} is now ${key.toLowerCase()}.`)
    setReviewing(null)
    reload()
  }

  const columns = [
    { key: 'name', header: 'Company', render: (c) => (<div><p className="font-medium text-navy-900">{c.name}</p><p className="text-xs text-slate-500">{c.industry || c.emailDomain}</p></div>) },
    { key: 'website', header: 'Website', render: (c) => c.website ? <a href={c.website} target="_blank" rel="noopener noreferrer" className="text-sky-600 hover:underline">{c.website.replace(/^https?:\/\//, '')}</a> : '-' },
    { key: 'status', header: 'Status', render: (c) => { const b = lookup(COMPANY_STATUS, c.status); return <Badge tone={b.tone}>{b.label}</Badge> } },
    { key: 'recruiters', header: 'Recruiters', render: (c) => c.recruiters },
    { key: 'documents', header: 'Documents', render: (c) => c.documents },
    { key: 'registered', header: 'Registered', render: (c) => formatDate(c.registeredAt) },
    { key: 'actions', header: '', render: (c) => <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => setReviewing(c)} aria-label={`Manage ${c.name}`}>Manage</Button> },
  ]

  return (
    <>
      <PageHeader title="Company management" subtitle="Approve, reject or suspend companies." />
      {totals && typeof totals === 'object' && (
        <section aria-label="Company summary" className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <StatCard icon={CheckCircle2} label="Approved" value={num(totals.companiesApproved)} tone="green" onClick={() => show('APPROVED')} active={status === 'APPROVED'} />
          <StatCard icon={Hourglass} label="Pending review" value={num(totals.companiesPending)} tone="amber" onClick={() => show('PENDING')} active={status === 'PENDING'} />
          <StatCard icon={XCircle} label="Rejected" value={num(totals.companiesRejected)} tone="rose" onClick={() => show('REJECTED')} active={status === 'REJECTED'} />
          <StatCard icon={Ban} label="Suspended" value={num(totals.companiesSuspended)} tone="navy" onClick={() => show('SUSPENDED')} active={status === 'SUSPENDED'} />
          <StatCard to="/admin/recruiters" icon={UserCheck} label="Recruiters" value={num(totals.recruitersTotal)} tone="blue" />
        </section>
      )}
      <FilterBar search={search} onSearch={(v) => { setSearch(v); setPage(0) }} searchPlaceholder="Search by company name or domain"
        filters={[{ key: 'status', label: 'Status', value: status, options: STATUS_OPTIONS }]} onFilter={(_, v) => { setStatus(v); setPage(0) }} />
      {error && <Alert tone="error" className="mb-4">{error}</Alert>}
      <DataTable columns={columns} rows={data?.items} loading={loading && !data}
        empty={<EmptyState icon={Building2} title="No companies match" description="Try a different search or filter." />}
        pagination={data && { page: data.page, totalPages: data.totalPages, onPage: setPage }} />
      {reviewing && (
        <CompanyReviewModal
          company={{ id: reviewing.id, name: reviewing.name, website: reviewing.website, emailDomain: reviewing.emailDomain, status: reviewing.status, reviewRemarks: reviewing.reviewRemarks }}
          actions={ALLOWED[reviewing.status].map((k) => ALL_ACTIONS[k])}
          onDecide={decide}
          onClose={() => setReviewing(null)}
        />
      )}
    </>
  )
}
