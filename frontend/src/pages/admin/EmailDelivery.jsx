import { useState } from 'react'
import { CheckCircle2, Clock3, Mail, RefreshCw, XCircle } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import DataTable from '../../components/DataTable'
import FilterBar from '../../components/FilterBar'
import EmptyState from '../../components/EmptyState'
import StatCard from '../../components/StatCard'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import MailHealth from '../../components/MailHealth'
import useAsync from '../../hooks/useAsync'
import useDebounce from '../../hooks/useDebounce'
import usePagedQuery from '../../hooks/usePagedQuery'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { emailAdminService } from '../../services/offerService'
import { parseApiError } from '../../services/api'
import { EMAIL_STATUS, lookup } from '../../utils/status'
import { timeAgo } from '../../utils/dates'

const STATUS_OPTIONS = [{ value: '', label: 'All emails' }, ...Object.entries(EMAIL_STATUS).map(([value, s]) => ({ value, label: s.label }))]

/** What the table says in the "Detail" column for each state. */
export function detailFor(e, now = Date.now()) {
  if (e.status === 'SENT') return e.lastError?.startsWith('DEV_CONSOLE') ? 'Development mode: printed to the server log, not sent' : e.sentAt ? `Delivered ${timeAgo(e.sentAt, now)}` : 'Delivered'
  if (e.status === 'FAILED') {
    const next = e.nextRetryAt ? new Date(e.nextRetryAt).getTime() : null
    const wait = next && next > now ? `Next try in ${Math.max(1, Math.round((next - now) / 60000))} min` : 'Next try is due'
    return `${e.lastError || 'Failed'}. ${wait}.`
  }
  if (e.status === 'DEAD') return `${e.lastError || 'Failed'}. No more automatic tries.`
  return 'Waiting to be sent'
}

/** Placement office: is email getting through? Failed emails are retried automatically; this shows what happened and lets you send again. */
export default function EmailDelivery() {
  useDocumentTitle('Email delivery')
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(0)
  const [busy, setBusy] = useState(null)
  const q = useDebounce(search.trim(), 300)
  const { data, loading, error, reload } = usePagedQuery(emailAdminService.list, { q, status, page, size: 20 })
  const show = (value) => { setStatus((cur) => (cur === value ? '' : value)); setPage(0) }
  const summary = useAsync(emailAdminService.summary)
  const c = summary.data?.counts

  const retry = async (e) => {
    setBusy(e.id)
    try {
      const row = await emailAdminService.retry(e.id)
      if (row.status === 'SENT') toast.success('The email was delivered.')
      else toast.info('It failed again. It will keep being retried automatically.')
    } catch (err) {
      toast.error(parseApiError(err).message)
    } finally {
      setBusy(null)
      reload()
      summary.reload()
    }
  }

  const columns = [
    { key: 'to', header: 'Recipient', render: (e) => <span className="break-all">{e.toAddress}</span> },
    { key: 'subject', header: 'Email', render: (e) => (<div><p className="font-medium text-navy-900">{e.subject}</p><p className="text-xs text-slate-500">{e.template}</p></div>) },
    { key: 'status', header: 'Status', render: (e) => { const s = lookup(EMAIL_STATUS, e.status); return <Badge tone={s.tone}>{s.label}</Badge> } },
    { key: 'attempts', header: 'Tries', render: (e) => e.attempts },
    { key: 'detail', header: 'Detail', className: 'max-w-xs text-xs text-slate-600', render: (e) => detailFor(e) },
    { key: 'actions', header: '', render: (e) => (e.canRetry
      ? <Button variant="secondary" className="!px-3 !py-1.5" loading={busy === e.id} onClick={() => retry(e)} aria-label={`Send again to ${e.toAddress}`}><RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />Send again</Button> : null) },
  ]

  return (
    <>
      <PageHeader title="Email delivery" subtitle="Every email the system sends. If one fails it is retried automatically, a few times, with a growing delay." />
      <MailHealth />
      {c && (
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard onClick={() => show('SENT')} active={status === 'SENT'} icon={CheckCircle2} tone="green" label="Delivered" value={c.SENT} />
          <StatCard onClick={() => show('PENDING')} active={status === 'PENDING'} icon={Clock3} tone="blue" label="Waiting" value={c.PENDING} hint="Being sent right now" />
          <StatCard onClick={() => show('FAILED')} active={status === 'FAILED'} icon={RefreshCw} tone="amber" label="Will retry" value={c.FAILED} hint="Failed, trying again later" />
          <StatCard onClick={() => show('DEAD')} active={status === 'DEAD'} icon={XCircle} tone="rose" label="Gave up" value={c.DEAD} hint="Needs your attention" />
        </div>
      )}
      {c?.DEAD > 0 && <Alert tone="warning" className="mb-4">{c.DEAD} {c.DEAD === 1 ? 'email' : 'emails'} could not be delivered after several tries. Check the mail settings, then use "Send again" where it is offered.</Alert>}
      <FilterBar search={search} onSearch={(v) => { setSearch(v); setPage(0) }} searchPlaceholder="Search by recipient or subject"
        filters={[{ key: 'status', label: 'Status', value: status, options: STATUS_OPTIONS }]} onFilter={(_, v) => { setStatus(v); setPage(0) }} />
      {error && <Alert tone="error" className="mb-4">{error}</Alert>}
      <DataTable columns={columns} rows={data?.items} loading={loading && !data} rowKey="id"
        empty={<EmptyState icon={Mail} title="No emails" description="Emails sent by CampusHire appear here." />}
        pagination={data && { page: data.page, totalPages: data.totalPages, onPage: setPage }} />
      <p className="mt-3 text-xs text-slate-500">The text of an email is kept only until it is delivered. Emails containing one-time links (verification, password reset) are never kept, so they cannot be re-sent; the person can ask for a new link.</p>
    </>
  )
}
