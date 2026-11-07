import { useState } from 'react'
import { Ban, BadgeCheck, GraduationCap, Hourglass, Trophy, Users } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatCard from '../../components/StatCard'
import DataTable from '../../components/DataTable'
import FilterBar from '../../components/FilterBar'
import EmptyState from '../../components/EmptyState'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import ReasonDialog from '../../components/ReasonDialog'
import { ConfirmDialog } from '../../components/Modal'
import useAsync from '../../hooks/useAsync'
import useDebounce from '../../hooks/useDebounce'
import usePagedQuery from '../../hooks/usePagedQuery'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { adminService } from '../../services/adminService'
import { parseApiError } from '../../services/api'
import { ACCOUNT_STATUS, ENROLLMENT_STATUS, lookup } from '../../utils/status'
import { formatDate } from '../../utils/files'

const ENROLLMENT_OPTIONS = [{ value: '', label: 'All' }, { value: 'UNVERIFIED', label: 'Unverified' }, { value: 'VERIFIED', label: 'Verified' }, { value: 'REJECTED', label: 'Rejected' }]
const ACCOUNT_OPTIONS = [{ value: '', label: 'All' }, { value: 'ACTIVE', label: 'Active' }, { value: 'PENDING_VERIFICATION', label: 'Email not verified' }, { value: 'SUSPENDED', label: 'Suspended' }]

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)

export default function Students() {
  useDocumentTitle('Student management')
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState({ enrollment: 'UNVERIFIED', status: '' })
  const [page, setPage] = useState(0)
  const q = useDebounce(search.trim(), 300)
  const { data, loading, error, reload } = usePagedQuery(adminService.students, { q, ...filters, page, size: 20 })
  // The cards are an extra: while loading, or if this fails, the page shows no cards and works as before.
  const totals = useAsync(() => adminService.dashboard()).data

  const [rejecting, setRejecting] = useState(null)
  const [suspending, setSuspending] = useState(null)
  const [reactivating, setReactivating] = useState(null)
  const [busy, setBusy] = useState(false)

  const act = async (fn, success) => {
    setBusy(true)
    try {
      await fn()
      toast.success(success)
      reload()
      return true
    } catch (e) {
      toast.error(parseApiError(e).message)
      return false
    } finally {
      setBusy(false)
    }
  }

  const show = (next) => { setFilters(next); setPage(0) }
  const is = (f) => filters.enrollment === f.enrollment && filters.status === f.status

  const verify = (s) => act(() => adminService.reviewEnrollment(s.profileId, { decision: 'VERIFY' }), `${s.fullName}'s enrolment verified.`)
  const reject = async (reason) => { if (await act(() => adminService.reviewEnrollment(rejecting.profileId, { decision: 'REJECT', remarks: reason }), 'Enrolment rejected.')) setRejecting(null) }
  const suspend = async (reason) => { if (await act(() => adminService.setAccountStatus(suspending.userId, { status: 'SUSPENDED', reason }), 'Account suspended.')) setSuspending(null) }
  const reactivate = async () => { if (await act(() => adminService.setAccountStatus(reactivating.userId, { status: 'ACTIVE' }), 'Account reactivated.')) setReactivating(null) }

  const columns = [
    { key: 'student', header: 'Student', render: (s) => (<div><p className="font-medium text-navy-900">{s.fullName}</p><p className="text-xs text-slate-500">{s.email}</p></div>) },
    { key: 'college', header: 'Roll / college', render: (s) => (<div><p>{s.rollNumber}</p><p className="text-xs text-slate-500">{s.collegeName}</p></div>) },
    { key: 'department', header: 'Department', render: (s) => (<div><p>{s.department}</p><p className="text-xs text-slate-500">{s.graduationYear ? `Class of ${s.graduationYear}` : ''}{s.cgpa != null ? ` · CGPA ${s.cgpa}` : ''}</p></div>) },
    { key: 'enrollment', header: 'Enrolment', render: (s) => { const b = lookup(ENROLLMENT_STATUS, s.enrollmentStatus); return <Badge tone={b.tone}>{b.label}</Badge> } },
    { key: 'account', header: 'Account', render: (s) => { const b = lookup(ACCOUNT_STATUS, s.accountStatus); return <Badge tone={b.tone}>{b.label}</Badge> } },
    { key: 'completion', header: 'Profile', render: (s) => `${s.profileCompletion}%` },
    { key: 'registered', header: 'Registered', render: (s) => formatDate(s.registeredAt) },
    {
      key: 'actions', header: 'Actions', render: (s) => (
        <div className="flex flex-wrap gap-1.5">
          {s.enrollmentStatus !== 'VERIFIED' && <Button className="!px-3 !py-1.5" onClick={() => verify(s)} disabled={busy} aria-label={`Verify ${s.fullName}`}>Verify</Button>}
          {s.enrollmentStatus !== 'REJECTED' && <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => setRejecting(s)} disabled={busy} aria-label={`Reject ${s.fullName}`}>Reject</Button>}
          {s.accountStatus === 'ACTIVE' && <Button variant="ghost" className="!px-3 !py-1.5 !text-red-600" onClick={() => setSuspending(s)} aria-label={`Suspend ${s.fullName}`}>Suspend</Button>}
          {s.accountStatus === 'SUSPENDED' && <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => setReactivating(s)} aria-label={`Reactivate ${s.fullName}`}>Reactivate</Button>}
        </div>
      ),
    },
  ]

  const setFilter = (key, value) => { setFilters((f) => ({ ...f, [key]: value })); setPage(0) }

  return (
    <>
      <PageHeader title="Student management" subtitle="Verify enrolment and manage student accounts." />
      {totals && typeof totals === 'object' && (
        <section aria-label="Student summary" className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <StatCard icon={Users} label="Registered" value={num(totals.studentsTotal)} tone="blue" onClick={() => show({ enrollment: '', status: '' })} active={is({ enrollment: '', status: '' })} />
          <StatCard icon={BadgeCheck} label="Enrolment verified" value={num(totals.studentsVerified)} tone="green" onClick={() => show({ enrollment: 'VERIFIED', status: '' })} active={is({ enrollment: 'VERIFIED', status: '' })} />
          <StatCard icon={Hourglass} label="Awaiting verification" value={num(totals.studentsUnverified)} tone="amber" onClick={() => show({ enrollment: 'UNVERIFIED', status: '' })} active={is({ enrollment: 'UNVERIFIED', status: '' })} />
          <StatCard to="/admin/offers" icon={Trophy} label="Placed" value={num(totals.studentsPlaced)} tone="violet" />
          <StatCard icon={Ban} label="Suspended accounts" value={num(totals.suspendedAccounts)} tone="rose" onClick={() => show({ enrollment: '', status: 'SUSPENDED' })} active={is({ enrollment: '', status: 'SUSPENDED' })} />
        </section>
      )}
      <FilterBar
        search={search}
        onSearch={(v) => { setSearch(v); setPage(0) }}
        searchPlaceholder="Search by name, email or roll number"
        filters={[
          { key: 'enrollment', label: 'Enrolment', value: filters.enrollment, options: ENROLLMENT_OPTIONS },
          { key: 'status', label: 'Account', value: filters.status, options: ACCOUNT_OPTIONS },
        ]}
        onFilter={setFilter}
      />
      {error && <Alert tone="error" className="mb-4">{error}</Alert>}
      <DataTable
        columns={columns}
        rows={data?.items}
        loading={loading && !data}
        rowKey="profileId"
        empty={<EmptyState icon={GraduationCap} title="No students match" description="Try a different search or filter." />}
        pagination={data && { page: data.page, totalPages: data.totalPages, onPage: setPage }}
      />

      <ReasonDialog open={!!rejecting} danger busy={busy} title="Reject enrolment" confirmLabel="Reject enrolment" label="Reason (the student will see this)"
        message={rejecting ? `${rejecting.fullName} (${rejecting.rollNumber})` : ''} onConfirm={reject} onClose={() => setRejecting(null)} />
      <ReasonDialog open={!!suspending} danger required={false} busy={busy} title="Suspend account" confirmLabel="Suspend"
        message={suspending ? `${suspending.fullName} will be signed out everywhere and unable to log in.` : ''} onConfirm={suspend} onClose={() => setSuspending(null)} />
      <ConfirmDialog open={!!reactivating} loading={busy} title="Reactivate account?" confirmLabel="Reactivate"
        message={reactivating ? `${reactivating.fullName} will be able to log in again.` : ''} onConfirm={reactivate} onClose={() => setReactivating(null)} />
    </>
  )
}
