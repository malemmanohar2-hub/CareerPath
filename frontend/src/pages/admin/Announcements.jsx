import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Megaphone, Pin, Plus } from 'lucide-react'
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
import usePagedQuery from '../../hooks/usePagedQuery'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { announcementService } from '../../services/phase9Service'
import { parseApiError } from '../../services/api'
import { applyFieldErrors, NO_HTML } from '../../utils/forms'
import { fromDatetimeLocal, formatDateTime, toDatetimeLocal } from '../../utils/dates'

export const AUDIENCES = [
  { value: 'ALL', label: 'Everyone' },
  { value: 'STUDENTS', label: 'Students' },
  { value: 'RECRUITERS', label: 'Recruiters' },
]
const AUDIENCE_TONE = { ALL: 'info', STUDENTS: 'success', RECRUITERS: 'warning' }
const audienceLabel = (v) => AUDIENCES.find((a) => a.value === v)?.label || v

/** First `max` characters of a notice, with an ellipsis when it was cut. */
export function preview(text, max = 120) {
  const t = (text || '').replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max).trimEnd()}…` : t
}

/** The API body for an announcement. A blank expiry becomes null (never expires). */
export function toAnnouncementBody(v) {
  return {
    title: v.title.trim(),
    body: v.body.trim(),
    audience: v.audience,
    pinned: !!v.pinned,
    expiresAt: v.expiresAt ? fromDatetimeLocal(v.expiresAt) : null,
  }
}

const FIELDS = ['title', 'body', 'audience', 'pinned', 'expiresAt']
const notBlank = (message) => (v) => v.trim() !== '' || message

function AnnouncementFormModal({ open, onClose, announcement, onSaved }) {
  const toast = useToast()
  const editing = !!announcement
  const [busy, setBusy] = useState(false)
  const [serverError, setServerError] = useState(null)
  const { register, handleSubmit, reset, setError, formState: { errors } } = useForm()

  useEffect(() => {
    if (!open) return
    setServerError(null)
    reset(editing
      ? { title: announcement.title, body: announcement.body, audience: announcement.audience, pinned: !!announcement.pinned, expiresAt: toDatetimeLocal(announcement.expiresAt) }
      : { title: '', body: '', audience: 'ALL', pinned: false, expiresAt: '' })
  }, [open, editing, announcement, reset])

  const save = handleSubmit(async (v) => {
    setBusy(true)
    setServerError(null)
    try {
      const body = toAnnouncementBody(v)
      if (editing) await announcementService.update(announcement.id, body)
      else await announcementService.create(body)
      toast.success(editing ? 'Announcement updated.' : 'Announcement published. The audience has been notified.')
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
    <Modal open={open} onClose={onClose} title={editing ? 'Edit announcement' : 'New announcement'}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" form="announcement-form" loading={busy}>{editing ? 'Save changes' : 'Publish'}</Button>
        </>
      )}>
      <form id="announcement-form" onSubmit={save} noValidate className="space-y-3">
        {serverError && <Alert tone="error">{serverError}</Alert>}
        <Alert tone="info">
          {editing
            ? 'Saving changes updates the notice but does not send another notification.'
            : 'Publishing sends an in-app notification to everyone in the audience you choose.'}
        </Alert>
        <TextField label="Title" error={errors.title?.message}
          {...register('title', { required: 'Enter a title', validate: notBlank('Enter a title'), maxLength: { value: 150, message: 'At most 150 characters' }, pattern: NO_HTML })} />
        <TextArea label="Message" rows={5} error={errors.body?.message}
          {...register('body', { required: 'Enter the message', validate: notBlank('Enter the message'), maxLength: { value: 4000, message: 'At most 4000 characters' }, pattern: NO_HTML })} />
        <SelectField label="Audience" options={AUDIENCES} error={errors.audience?.message} {...register('audience')} />
        <TextField label="Expires at (optional)" type="datetime-local" error={errors.expiresAt?.message}
          hint="After this time the notice is hidden from people. Leave blank to keep it up."
          {...register('expiresAt', { validate: (v) => !v || new Date(v).getTime() > Date.now() || 'Choose a time in the future' })} />
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-slate-300" {...register('pinned')} />
          <span><span className="font-medium text-navy-900">Pin to the top</span><span className="block text-xs text-slate-500">Pinned notices are shown before newer ones.</span></span>
        </label>
      </form>
    </Modal>
  )
}

/** Placement office: notices for students and recruiters. */
export default function Announcements() {
  useDocumentTitle('Announcements')
  const toast = useToast()
  const [page, setPage] = useState(0)
  const { data, loading, error, reload } = usePagedQuery(announcementService.adminList, { page, size: 20 })
  const [form, setForm] = useState(null) // {} for new, { announcement } for edit
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)

  const remove = async () => {
    const a = deleting
    setBusy(true)
    try {
      await announcementService.remove(a.id)
      toast.success('Announcement deleted.')
      if (page > 0 && data?.items?.length === 1) setPage(page - 1)
      else reload()
    } catch (e) {
      toast.error(parseApiError(e).message)
      reload()
    } finally {
      setBusy(false)
      setDeleting(null)
    }
  }

  const columns = [
    { key: 'title', header: 'Notice', className: 'max-w-md', render: (a) => (
      <div>
        <p className="flex items-center gap-2 font-medium text-navy-900">
          {a.pinned && <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700"><Pin className="h-3.5 w-3.5" aria-hidden="true" />Pinned</span>}
          {a.title}
        </p>
        <p className="mt-0.5 text-xs text-slate-500">{preview(a.body)}</p>
      </div>) },
    { key: 'audience', header: 'Audience', render: (a) => <Badge tone={AUDIENCE_TONE[a.audience] || 'neutral'}>{audienceLabel(a.audience)}</Badge> },
    { key: 'created', header: 'Posted', render: (a) => formatDateTime(a.createdAt) },
    { key: 'expires', header: 'Expires', render: (a) => (a.expired
      ? <div><Badge tone="danger">Expired</Badge><p className="mt-1 text-xs text-slate-500">{formatDateTime(a.expiresAt)}</p></div>
      : a.expiresAt ? formatDateTime(a.expiresAt) : <span className="text-slate-500">Never</span>) },
    { key: 'actions', header: 'Actions', render: (a) => (
      <div className="flex gap-1.5">
        <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => setForm({ announcement: a })} aria-label={`Edit ${a.title}`}>Edit</Button>
        <Button variant="ghost" className="!px-3 !py-1.5 !text-red-600" onClick={() => setDeleting(a)} aria-label={`Delete ${a.title}`}>Delete</Button>
      </div>) },
  ]

  return (
    <>
      <PageHeader title="Announcements" subtitle="Post notices for students, recruiters or everyone. Publishing a notice also sends an in-app notification."
        actions={<Button onClick={() => setForm({})}><Plus className="h-4 w-4" aria-hidden="true" />New announcement</Button>} />
      {error ? (
        <Alert tone="error" title="Could not load announcements">
          <p>{error}</p>
          <Button variant="secondary" className="mt-3 !py-1.5" onClick={reload}>Try again</Button>
        </Alert>
      ) : (
        <DataTable columns={columns} rows={data?.items} loading={loading && !data} rowKey="id"
          empty={<EmptyState icon={Megaphone} title="No announcements yet" description="Post a notice and it appears here."
            action={<Button onClick={() => setForm({})}>New announcement</Button>} />}
          pagination={data && { page: data.page, totalPages: data.totalPages, onPage: setPage }} />
      )}

      <AnnouncementFormModal open={!!form} onClose={() => setForm(null)} announcement={form?.announcement} onSaved={reload} />
      <ConfirmDialog open={!!deleting} danger title="Delete this announcement?" confirmLabel="Delete announcement" loading={busy}
        message={`"${deleting?.title}" will be removed for everyone. This cannot be undone.`}
        onConfirm={remove} onClose={() => setDeleting(null)} />
    </>
  )
}
