import { useState } from 'react'
import { Building2 } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import DataTable from '../../components/DataTable'
import FilterBar from '../../components/FilterBar'
import EmptyState from '../../components/EmptyState'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import CompanyReviewModal from '../../components/CompanyReviewModal'
import useDebounce from '../../hooks/useDebounce'
import usePagedQuery from '../../hooks/usePagedQuery'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { adminService } from '../../services/adminService'
import { COMPANY_STATUS, lookup } from '../../utils/status'
import { formatDate } from '../../utils/files'

const STATUS_TABS = [
  { value: 'PENDING', label: 'Pending' }, { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' }, { value: 'SUSPENDED', label: 'Suspended' }, { value: '', label: 'All' },
]
const ACTIONS = [
  { key: 'APPROVE', label: 'Approve', variant: 'primary' },
  { key: 'REJECT', label: 'Reject', variant: 'danger', needsReason: true },
]

export default function RecruiterVerification() {
  useDocumentTitle('Recruiter verification')
  const toast = useToast()
  const [status, setStatus] = useState('PENDING')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [reviewing, setReviewing] = useState(null)
  const q = useDebounce(search.trim(), 300)
  const { data, loading, error, reload } = usePagedQuery(adminService.recruiters, { q, status, page, size: 20 })

  const decide = async (action, remarks) => {
    await adminService.decideRecruiter(reviewing.recruiterId, { decision: action, remarks: remarks || undefined })
    toast.success(action === 'APPROVE' ? `${reviewing.companyName} approved.` : `${reviewing.companyName} rejected.`)
    setReviewing(null)
    reload()
  }

  const columns = [
    { key: 'recruiter', header: 'Recruiter', render: (r) => (<div><p className="font-medium text-navy-900">{r.fullName}</p><p className="text-xs text-slate-500">{r.designation}</p><p className="text-xs text-slate-500">{r.email}</p></div>) },
    { key: 'company', header: 'Company', render: (r) => (<div><p className="font-medium">{r.companyName}</p><p className="text-xs text-slate-500">{r.companyEmailDomain}</p></div>) },
    { key: 'email', header: 'Email', render: (r) => <Badge tone={r.emailVerified ? 'success' : 'warning'}>{r.emailVerified ? 'Verified' : 'Not verified'}</Badge> },
    { key: 'status', header: 'Company status', render: (r) => { const b = lookup(COMPANY_STATUS, r.companyStatus); return <Badge tone={b.tone}>{b.label}</Badge> } },
    { key: 'registered', header: 'Registered', render: (r) => formatDate(r.registeredAt) },
    { key: 'actions', header: '', render: (r) => <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => setReviewing(r)} aria-label={`Review ${r.companyName}`}>Review</Button> },
  ]

  return (
    <>
      <PageHeader title="Recruiter verification" subtitle="Review company registrations before recruiters can post jobs." />
      <div role="tablist" aria-label="Company status" className="mb-4 flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
        {STATUS_TABS.map((t) => (
          <button key={t.label} role="tab" aria-selected={status === t.value} onClick={() => { setStatus(t.value); setPage(0) }}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors ${status === t.value ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500 hover:text-navy-800'}`}>{t.label}</button>
        ))}
      </div>
      <FilterBar search={search} onSearch={(v) => { setSearch(v); setPage(0) }} searchPlaceholder="Search by recruiter, email or company" />
      {error && <Alert tone="error" className="mb-4">{error}</Alert>}
      <DataTable
        columns={columns} rows={data?.items} loading={loading && !data} rowKey="recruiterId"
        empty={<EmptyState icon={Building2} title={status === 'PENDING' ? 'Nothing waiting for review' : 'No recruiters match'} description="New company registrations will appear here." />}
        pagination={data && { page: data.page, totalPages: data.totalPages, onPage: setPage }}
      />
      {reviewing && (
        <CompanyReviewModal
          company={{ id: reviewing.companyId, name: reviewing.companyName, website: reviewing.companyWebsite, emailDomain: reviewing.companyEmailDomain, status: reviewing.companyStatus }}
          recruiter={reviewing}
          actions={reviewing.companyStatus === 'APPROVED' ? ACTIONS.filter((a) => a.key === 'REJECT') : reviewing.companyStatus === 'REJECTED' ? ACTIONS.filter((a) => a.key === 'APPROVE') : ACTIONS}
          onDecide={decide}
          onClose={() => setReviewing(null)}
        />
      )}
    </>
  )
}
