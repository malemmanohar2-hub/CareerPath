import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CheckCircle2, Clock, Download, FileText, Handshake, Hourglass, Plus } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatCard from '../../components/StatCard'
import DataTable from '../../components/DataTable'
import FilterBar from '../../components/FilterBar'
import EmptyState from '../../components/EmptyState'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import Avatar from '../../components/Avatar'
import OfferFormModal from '../../components/OfferFormModal'
import { ConfirmDialog } from '../../components/Modal'
import useAsync from '../../hooks/useAsync'
import usePagedQuery from '../../hooks/usePagedQuery'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { offerService } from '../../services/offerService'
import { applicantService } from '../../services/interviewService'
import { parseApiError } from '../../services/api'
import { OFFER_STATUS, lookup } from '../../utils/status'
import { formatDate, saveBlob } from '../../utils/files'
import { formatPackage, offerTimeLeft } from '../../utils/dates'

const STATUS_OPTIONS = [{ value: '', label: 'All offers' }, ...Object.entries(OFFER_STATUS).map(([value, s]) => ({ value, label: s.label }))]

export default function RecruiterOffers() {
  useDocumentTitle('Offers')
  const toast = useToast()
  const [params] = useSearchParams()
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(0)
  const { data, loading, error, reload } = usePagedQuery(offerService.recruiterList, { status, page, size: 20 })
  // who can still receive an offer: selected candidates that have none yet
  const selected = useAsync(() => applicantService.list({ status: 'SELECTED', size: 100 }))
  const everyOffer = useAsync(() => offerService.recruiterList({ size: 100 }))
  const [form, setForm] = useState(null)         // { offer } | { application } | {}
  const [withdrawing, setWithdrawing] = useState(null)
  const [busy, setBusy] = useState(null)
  const [fileError, setFileError] = useState(null)

  const candidates = useMemo(() => {
    const have = new Set((everyOffer.data?.items || []).map((o) => o.applicationId))
    return (selected.data?.items || []).filter((a) => !have.has(a.applicationId))
  }, [selected.data, everyOffer.data])

  // Summary of the first 100 offers; nothing is shown until they have loaded (or if loading failed).
  const stats = useMemo(() => {
    const items = everyOffer.data?.items
    if (!Array.isArray(items)) return null
    const count = (st) => items.filter((o) => o.status === st).length
    return { total: items.length, drafts: count('DRAFT'), open: count('PUBLISHED'), accepted: count('ACCEPTED'), waiting: candidates.length }
  }, [everyOffer.data, candidates])

  // "Make an offer" links elsewhere (e.g. the candidate review) arrive here with ?application=ID
  const wanted = Number(params.get('application')) || null
  const [openedFromLink, setOpenedFromLink] = useState(false)
  useEffect(() => {
    if (!wanted || openedFromLink) return
    const match = candidates.find((c) => c.applicationId === wanted)
    if (match) { setOpenedFromLink(true); setForm({ application: match }) }
  }, [wanted, candidates, openedFromLink])

  const showStatus = (value) => { setStatus(value); setPage(0) }
  const refresh = () => { reload(); selected.reload(); everyOffer.reload() }

  const act = async (key, fn, okMessage) => {
    setBusy(key)
    try {
      await fn()
      toast.success(okMessage)
      refresh()
    } catch (e) {
      toast.error(parseApiError(e).message)
      refresh()
    } finally {
      setBusy(null)
    }
  }

  const download = async (o) => {
    setFileError(null)
    try { saveBlob(await offerService.recruiterSummary(o.id), `offer-${o.studentName.replace(/\s+/g, '-')}.pdf`) } catch (e) { setFileError(parseApiError(e).message) }
  }

  const columns = [
    { key: 'candidate', header: 'Candidate', render: (o) => (
      <div className="flex items-center gap-3"><Avatar name={o.studentName} size="sm" rounded="full" />
        <div><p className="font-medium text-navy-900">{o.studentName}</p><p className="text-xs text-slate-500">{o.studentEmail}</p></div></div>) },
    { key: 'position', header: 'Position', render: (o) => (<div><p>{o.designation}</p><p className="text-xs text-slate-500">{o.jobTitle}</p></div>) },
    { key: 'package', header: 'Package', render: (o) => <span className="font-medium">{formatPackage(o.packageLpa)}</span> },
    { key: 'dates', header: 'Joining / respond by', render: (o) => (
      <div><p>{o.joiningDate ? formatDate(o.joiningDate) : 'Joining date TBC'}</p>
        <p className="text-xs text-slate-500">{o.validUntil ? (o.status === 'PUBLISHED' ? offerTimeLeft(o.validUntil) : `by ${formatDate(o.validUntil)}`) : 'No deadline'}</p></div>) },
    { key: 'status', header: 'Status', render: (o) => { const s = lookup(OFFER_STATUS, o.status); return <Badge tone={s.tone}>{s.label}</Badge> } },
    { key: 'actions', header: 'Actions', render: (o) => (
      <div className="flex flex-wrap gap-1.5">
        {o.allowedActions.includes('PUBLISH') && <Button className="!px-3 !py-1.5" loading={busy === `p${o.id}`} onClick={() => act(`p${o.id}`, () => offerService.publish(o.id), 'Offer published. The student has been notified.')} aria-label={`Publish offer to ${o.studentName}`}>Publish</Button>}
        {o.allowedActions.includes('EDIT') && <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => setForm({ offer: o })} aria-label={`Edit offer for ${o.studentName}`}>{o.status === 'DRAFT' ? 'Edit' : 'Edit and re-issue'}</Button>}
        {o.allowedActions.includes('WITHDRAW') && <Button variant="ghost" className="!px-3 !py-1.5 text-red-600" onClick={() => setWithdrawing(o)} aria-label={`Withdraw offer to ${o.studentName}`}>Withdraw</Button>}
        <Button variant="ghost" className="!px-2.5 !py-1.5" onClick={() => download(o)} aria-label={`Download summary of the offer to ${o.studentName}`}><Download className="h-4 w-4" aria-hidden="true" /></Button>
      </div>) },
  ]

  return (
    <>
      <PageHeader title="Offers" subtitle="Make offers to selected candidates. Drafts stay private until you publish them."
        actions={<Button onClick={() => setForm({})}><Plus className="h-4 w-4" aria-hidden="true" />Make an offer</Button>} />
      {stats && (
        <section aria-label="Offer summary" className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <StatCard icon={Handshake} label="Total offers" value={stats.total} tone="blue" onClick={() => showStatus('')} />
          <StatCard icon={FileText} label="Drafts" value={stats.drafts} tone="navy" onClick={() => showStatus('DRAFT')} active={status === 'DRAFT'} />
          <StatCard icon={Clock} label="Open" value={stats.open} tone="amber" onClick={() => showStatus('PUBLISHED')} active={status === 'PUBLISHED'} />
          <StatCard icon={CheckCircle2} label="Accepted" value={stats.accepted} tone="green" onClick={() => showStatus('ACCEPTED')} active={status === 'ACCEPTED'} />
          <StatCard icon={Hourglass} label="Waiting for an offer" value={stats.waiting} tone="violet" onClick={() => setForm({})} />
        </section>
      )}
      <FilterBar search="" onSearch={() => {}} searchPlaceholder="" hideSearch
        filters={[{ key: 'status', label: 'Status', value: status, options: STATUS_OPTIONS }]} onFilter={(_, v) => { setStatus(v); setPage(0) }} />
      {error && <Alert tone="error" className="mb-4">{error}</Alert>}
      {fileError && <Alert tone="error" className="mb-4">{fileError}</Alert>}
      {candidates.length > 0 && !form && (
        <Alert tone="info" className="mb-4">{candidates.length} selected {candidates.length === 1 ? 'candidate is' : 'candidates are'} waiting for an offer: {candidates.slice(0, 3).map((c) => c.studentName).join(', ')}{candidates.length > 3 ? ` and ${candidates.length - 3} more` : ''}.</Alert>
      )}
      <DataTable columns={columns} rows={data?.items} loading={loading && !data} rowKey="id"
        empty={<EmptyState icon={Handshake} title="No offers yet" description="When a candidate is selected, make them an offer here."
          action={<Button onClick={() => setForm({})}>Make an offer</Button>} />}
        pagination={data && { page: data.page, totalPages: data.totalPages, onPage: setPage }} />

      <OfferFormModal open={!!form} onClose={() => setForm(null)} offer={form?.offer} application={form?.application} candidates={candidates} onSaved={refresh} />
      <ConfirmDialog open={!!withdrawing} danger title="Withdraw this offer?" confirmLabel="Withdraw offer" loading={busy === 'w'}
        message={withdrawing?.status === 'PUBLISHED' ? `${withdrawing?.studentName} will be told the offer has been withdrawn. You can edit and re-issue it later.` : 'The draft will be withdrawn. You can edit and re-issue it later.'}
        onConfirm={async () => { const o = withdrawing; await act('w', () => offerService.withdraw(o.id), 'Offer withdrawn.'); setWithdrawing(null) }}
        onClose={() => setWithdrawing(null)} />
    </>
  )
}
