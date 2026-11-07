import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { CalendarRange, Plus } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import DataTable from '../../components/DataTable'
import EmptyState from '../../components/EmptyState'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import Modal, { ConfirmDialog } from '../../components/Modal'
import TextField from '../../components/TextField'
import TextArea from '../../components/TextArea'
import SelectField from '../../components/SelectField'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { driveService } from '../../services/phase9Service'
import { adminService } from '../../services/adminService'
import { parseApiError } from '../../services/api'
import { applyFieldErrors, NO_HTML } from '../../utils/forms'
import { emptyToNull, formatDate } from '../../utils/files'
import { JOB_STATUS, lookup } from '../../utils/status'

export const DRIVE_STATUS = {
  PLANNED: { tone: 'info', label: 'Planned' },
  ONGOING: { tone: 'success', label: 'Ongoing' },
  COMPLETED: { tone: 'neutral', label: 'Completed' },
  CANCELLED: { tone: 'danger', label: 'Cancelled' },
}
const STATUS_OPTIONS = Object.entries(DRIVE_STATUS).map(([value, s]) => ({ value, label: s.label }))

/** "2026-12-01" shown as a local calendar date (no time-zone shift, unlike new Date('2026-12-01')). */
export function formatYmd(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '')
  return m ? formatDate(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : ''
}

/** The API body for a drive. A blank description becomes null. */
export function toDriveBody(v) {
  return { title: v.title.trim(), description: emptyToNull(v.description), startDate: v.startDate, endDate: v.endDate, status: v.status }
}

const FIELDS = ['title', 'description', 'startDate', 'endDate', 'status']

function DriveFormModal({ open, onClose, drive, onSaved }) {
  const toast = useToast()
  const editing = !!drive
  const [busy, setBusy] = useState(false)
  const [serverError, setServerError] = useState(null)
  const { register, handleSubmit, reset, setError, getValues, formState: { errors } } = useForm()

  useEffect(() => {
    if (!open) return
    setServerError(null)
    reset(editing
      ? { title: drive.title, description: drive.description ?? '', startDate: drive.startDate ?? '', endDate: drive.endDate ?? '', status: drive.status }
      : { title: '', description: '', startDate: '', endDate: '', status: 'PLANNED' })
  }, [open, editing, drive, reset])

  const save = handleSubmit(async (v) => {
    setBusy(true)
    setServerError(null)
    try {
      const body = toDriveBody(v)
      if (editing) await driveService.update(drive.id, body)
      else await driveService.create(body)
      toast.success(editing ? 'Drive updated.' : 'Drive created.')
      onSaved?.()
      onClose()
    } catch (e) {
      const err = parseApiError(e)
      if (!applyFieldErrors(setError, err.fieldErrors, FIELDS)) setServerError(err.message)
    } finally {
      setBusy(false)
    }
  })

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'Edit drive' : 'New drive'}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" form="drive-form" loading={busy}>{editing ? 'Save changes' : 'Create drive'}</Button>
        </>
      )}>
      <form id="drive-form" onSubmit={save} noValidate className="space-y-3">
        {serverError && <Alert tone="error">{serverError}</Alert>}
        <TextField label="Title" error={errors.title?.message}
          {...register('title', { required: 'Enter a title', validate: (v) => v.trim() !== '' || 'Enter a title', maxLength: { value: 150, message: 'At most 150 characters' }, pattern: NO_HTML })} />
        <TextArea label="Description (optional)" rows={4} error={errors.description?.message}
          {...register('description', { maxLength: { value: 3000, message: 'At most 3000 characters' }, pattern: NO_HTML })} />
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Start date" type="date" error={errors.startDate?.message}
            {...register('startDate', { required: 'Choose the start date', deps: ['endDate'] })} />
          <TextField label="End date" type="date" error={errors.endDate?.message}
            {...register('endDate', { required: 'Choose the end date', validate: (v) => { const s = getValues('startDate'); return !v || !s || v >= s || 'The end date cannot be before the start date' } })} />
        </div>
        <SelectField label="Status" options={STATUS_OPTIONS} error={errors.status?.message} {...register('status')} />
      </form>
    </Modal>
  )
}

function ManageJobsModal({ drive, onClose, onSaved }) {
  const toast = useToast()
  const { data, loading, error, reload } = useAsync(async () => {
    const [jobs, ids] = await Promise.all([adminService.jobs({ size: 100 }), driveService.jobIds(drive.id)])
    return { jobs: jobs?.items || [], total: jobs?.totalElements ?? jobs?.items?.length ?? 0, ids: ids || [] }
  })
  const [selected, setSelected] = useState(() => new Set())
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(false)
  const [saveError, setSaveError] = useState(null)

  useEffect(() => { if (data) setSelected(new Set(data.ids)) }, [data])

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    const jobs = data?.jobs || []
    return q ? jobs.filter((j) => `${j.title} ${j.companyName}`.toLowerCase().includes(q)) : jobs
  }, [data, search])

  const toggle = (id) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  const save = async () => {
    setBusy(true)
    setSaveError(null)
    try {
      await driveService.setJobs(drive.id, [...selected].sort((a, b) => a - b))
      toast.success(`Jobs updated for ${drive.title}.`)
      onSaved?.()
      onClose()
    } catch (e) {
      setSaveError(parseApiError(e).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={`Manage jobs · ${drive.title}`}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={save} loading={busy} disabled={!data}>Save jobs</Button>
        </>
      )}>
      {loading && <p role="status">Loading jobs...</p>}
      {error && (
        <Alert tone="error" title="Could not load the jobs">
          <p>{error}</p>
          <Button variant="secondary" className="mt-3 !py-1.5" onClick={reload}>Try again</Button>
        </Alert>
      )}
      {data && (
        <div className="space-y-3">
          {saveError && <Alert tone="error">{saveError}</Alert>}
          <div>
            <label htmlFor="drive-job-search" className="field-label">Search jobs</label>
            <input id="drive-job-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Job title or company" className="field-input" maxLength={100} />
          </div>
          <p className="text-xs font-medium text-slate-600" aria-live="polite">{selected.size} selected</p>
          {data.total > data.jobs.length && <p className="text-xs text-slate-500">Showing the first {data.jobs.length} of {data.total} jobs. Use the search above to narrow the list.</p>}
          {data.jobs.length === 0 ? <p className="text-slate-500">There are no jobs yet.</p>
            : shown.length === 0 ? <p className="text-slate-500">No jobs match your search.</p>
              : (
                <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                  {shown.map((j) => {
                    const s = lookup(JOB_STATUS, j.status)
                    return (
                      <li key={j.id}>
                        <label className="flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-slate-50">
                          <input type="checkbox" className="mt-1 h-4 w-4 rounded border-slate-300" checked={selected.has(j.id)} onChange={() => toggle(j.id)} />
                          <span className="min-w-0 flex-1">
                            <span className="block font-medium text-navy-900">{j.title}</span>
                            <span className="block text-xs text-slate-500">{j.companyName}</span>
                          </span>
                          <Badge tone={s.tone}>{s.label}</Badge>
                        </label>
                      </li>
                    )
                  })}
                </ul>
              )}
        </div>
      )}
    </Modal>
  )
}

/** Placement office: recruitment drives and the jobs that belong to each. */
export default function Drives() {
  useDocumentTitle('Placement drives')
  const toast = useToast()
  const { data, loading, error, reload } = useAsync(driveService.adminList)
  const [form, setForm] = useState(null) // {} new, { drive } edit
  const [managing, setManaging] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)

  const remove = async () => {
    const d = deleting
    setBusy(true)
    try {
      await driveService.remove(d.id)
      toast.success('Drive deleted. Its jobs were kept.')
    } catch (e) {
      toast.error(parseApiError(e).message)
    } finally {
      setBusy(false)
      setDeleting(null)
      reload()
    }
  }

  const columns = [
    { key: 'title', header: 'Drive', className: 'max-w-sm', render: (d) => (
      <div>
        <p className="font-medium text-navy-900">{d.title}</p>
        {d.description && <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{d.description}</p>}
      </div>) },
    { key: 'status', header: 'Status', render: (d) => { const s = lookup(DRIVE_STATUS, d.status); return <Badge tone={s.tone}>{s.label}</Badge> } },
    { key: 'dates', header: 'Dates', render: (d) => <span className="whitespace-nowrap">{formatYmd(d.startDate)} to {formatYmd(d.endDate)}</span> },
    { key: 'jobs', header: 'Jobs', render: (d) => d.jobs },
    { key: 'applications', header: 'Applications', render: (d) => d.applications },
    { key: 'accepted', header: 'Offers accepted', render: (d) => d.offersAccepted },
    { key: 'actions', header: 'Actions', render: (d) => (
      <div className="flex flex-wrap gap-1.5">
        <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => setManaging(d)} aria-label={`Manage jobs for ${d.title}`}>Manage jobs</Button>
        <Button variant="ghost" className="!px-3 !py-1.5" onClick={() => setForm({ drive: d })} aria-label={`Edit ${d.title}`}>Edit</Button>
        <Button variant="ghost" className="!px-3 !py-1.5 !text-red-600" onClick={() => setDeleting(d)} aria-label={`Delete ${d.title}`}>Delete</Button>
      </div>) },
  ]

  return (
    <>
      <PageHeader title="Placement drives" subtitle="Group jobs into recruitment drives and see how each one is going."
        actions={<Button onClick={() => setForm({})}><Plus className="h-4 w-4" aria-hidden="true" />New drive</Button>} />
      {error ? (
        <Alert tone="error" title="Could not load drives">
          <p>{error}</p>
          <Button variant="secondary" className="mt-3 !py-1.5" onClick={reload}>Try again</Button>
        </Alert>
      ) : (
        <DataTable columns={columns} rows={data} loading={loading && !data} rowKey="id"
          empty={<EmptyState icon={CalendarRange} title="No drives yet" description="Create a drive, then attach jobs to it."
            action={<Button onClick={() => setForm({})}>New drive</Button>} />} />
      )}

      <DriveFormModal open={!!form} onClose={() => setForm(null)} drive={form?.drive} onSaved={reload} />
      {managing && <ManageJobsModal drive={managing} onClose={() => setManaging(null)} onSaved={reload} />}
      <ConfirmDialog open={!!deleting} danger title="Delete this drive?" confirmLabel="Delete drive" loading={busy}
        message={`"${deleting?.title}" will be deleted. The jobs attached to it are kept; they simply stop being part of this drive.`}
        onConfirm={remove} onClose={() => setDeleting(null)} />
    </>
  )
}
