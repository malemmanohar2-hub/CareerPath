import { useCallback, useState } from 'react'
import { ScrollText } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import DataTable from '../../components/DataTable'
import EmptyState from '../../components/EmptyState'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import useAsync from '../../hooks/useAsync'
import useDebounce from '../../hooks/useDebounce'
import usePagedQuery from '../../hooks/usePagedQuery'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { auditService } from '../../services/phase9Service'
import { formatDateTime } from '../../utils/dates'

export const ENTITY_TYPES = ['USER', 'APPLICATION', 'JOB', 'OFFER', 'INTERVIEW', 'STUDENT', 'COMPANY', 'DRIVE', 'ANNOUNCEMENT', 'RESOURCE', 'SETTING', 'REPORT', 'EMAIL']
const ROLE_TONE = { ADMIN: 'warning', RECRUITER: 'info', STUDENT: 'success' }

/** "REPORT_EXPORTED" -> "Report exported". Anything blank becomes "-". */
export function humanizeAction(action) {
  const t = String(action ?? '').replace(/[_\s]+/g, ' ').trim().toLowerCase()
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '-'
}

const entityLabel = (r) => {
  if (!r.entityType) return '-'
  return r.entityId != null ? `${humanizeAction(r.entityType)} #${r.entityId}` : humanizeAction(r.entityType)
}

const ALL_ACTIONS = { value: '', label: 'All actions' }
const ALL_TYPES = { value: '', label: 'All types' }

/** Placement office: a read-only trail of who did what. */
export default function AuditLog() {
  useDocumentTitle('Audit log')
  const [actor, setActor] = useState('')
  const [action, setAction] = useState('')
  const [entityType, setEntityType] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(0)
  const debouncedActor = useDebounce(actor.trim(), 300)
  const actions = useAsync(auditService.actions)

  const badRange = !!from && !!to && from > to
  // An impossible range returns nothing instead of asking the server a nonsense question.
  const fetcher = useCallback((p) => (p.from && p.to && p.from > p.to
    ? Promise.resolve({ items: [], page: 0, size: p.size, totalElements: 0, totalPages: 0 })
    : auditService.list(p)), [])
  const { data, loading, error, reload } = usePagedQuery(fetcher, { actor: debouncedActor, action, entityType, from, to, page, size: 20 })

  const actionOptions = [ALL_ACTIONS, ...(Array.isArray(actions.data) ? actions.data : []).map((a) => ({ value: a, label: humanizeAction(a) }))]
  const typeOptions = [ALL_TYPES, ...ENTITY_TYPES.map((t) => ({ value: t, label: humanizeAction(t) }))]
  const filtered = !!(actor || action || entityType || from || to)
  const clear = () => { setActor(''); setAction(''); setEntityType(''); setFrom(''); setTo(''); setPage(0) }
  const change = (setter) => (e) => { setter(e.target.value); setPage(0) }

  const columns = [
    { key: 'time', header: 'When', render: (r) => <span className="whitespace-nowrap">{formatDateTime(r.createdAt)}</span> },
    { key: 'actor', header: 'Who', render: (r) => (r.actorName || r.actorEmail
      ? (
        <div>
          <p className="font-medium text-navy-900">{r.actorName || r.actorEmail}</p>
          {r.actorName && r.actorEmail && <p className="break-all text-xs text-slate-500">{r.actorEmail}</p>}
          {r.actorRole && <div className="mt-1"><Badge tone={ROLE_TONE[r.actorRole] || 'neutral'}>{humanizeAction(r.actorRole)}</Badge></div>}
        </div>)
      : <span className="text-slate-500">System</span>) },
    { key: 'action', header: 'What', render: (r) => humanizeAction(r.action) },
    { key: 'entity', header: 'On', render: (r) => entityLabel(r) },
    { key: 'ip', header: 'IP address', render: (r) => r.ipAddress || <span className="text-slate-500">-</span> },
  ]

  return (
    <>
      <PageHeader title="Audit log" subtitle="A read-only record of who did what and when. Entries cannot be edited or deleted." />

      <form className="mb-4 flex flex-wrap items-end gap-3" onSubmit={(e) => e.preventDefault()} aria-label="Audit log filters">
        <div className="min-w-[14rem] flex-1">
          <label htmlFor="audit-actor" className="mb-1 block text-xs font-medium text-slate-500">Person</label>
          <input id="audit-actor" type="search" value={actor} onChange={change(setActor)} placeholder="Search by name or email" className="field-input" maxLength={100} />
        </div>
        <div>
          <label htmlFor="audit-action" className="mb-1 block text-xs font-medium text-slate-500">Action</label>
          <select id="audit-action" value={action} onChange={change(setAction)} className="field-input !w-auto min-w-[9rem]">
            {actionOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="audit-entity" className="mb-1 block text-xs font-medium text-slate-500">Entity type</label>
          <select id="audit-entity" value={entityType} onChange={change(setEntityType)} className="field-input !w-auto min-w-[9rem]">
            {typeOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="audit-from" className="mb-1 block text-xs font-medium text-slate-500">From</label>
          <input id="audit-from" type="date" value={from} max={to || undefined} onChange={change(setFrom)} className="field-input !w-auto" aria-invalid={badRange ? 'true' : 'false'} />
        </div>
        <div>
          <label htmlFor="audit-to" className="mb-1 block text-xs font-medium text-slate-500">To</label>
          <input id="audit-to" type="date" value={to} min={from || undefined} onChange={change(setTo)} className="field-input !w-auto" aria-invalid={badRange ? 'true' : 'false'} />
        </div>
        {filtered && <Button type="button" variant="ghost" onClick={clear}>Clear filters</Button>}
      </form>
      {badRange && <p role="alert" className="field-error mb-3">The From date must not be after the To date.</p>}

      {error ? (
        <Alert tone="error" title="Could not load the audit log">
          <p>{error}</p>
          <Button variant="secondary" className="mt-3 !py-1.5" onClick={reload}>Try again</Button>
        </Alert>
      ) : (
        <DataTable columns={columns} rows={data?.items} loading={loading && !data} rowKey="id"
          empty={<EmptyState icon={ScrollText} title={filtered ? 'No matching entries' : 'Nothing recorded yet'}
            description={filtered ? 'Try different filters or a wider date range.' : 'Sensitive actions such as status changes and exports will appear here.'} />}
          pagination={data && { page: data.page, totalPages: data.totalPages, onPage: setPage }} />
      )}
    </>
  )
}
