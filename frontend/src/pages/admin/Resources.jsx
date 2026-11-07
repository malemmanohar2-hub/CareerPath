import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { BookOpen, ExternalLink, Plus } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import DataTable from '../../components/DataTable'
import FilterBar from '../../components/FilterBar'
import EmptyState from '../../components/EmptyState'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import Modal, { ConfirmDialog } from '../../components/Modal'
import TextField from '../../components/TextField'
import TextArea from '../../components/TextArea'
import SelectField from '../../components/SelectField'
import useDebounce from '../../hooks/useDebounce'
import usePagedQuery from '../../hooks/usePagedQuery'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { resourceService } from '../../services/phase9Service'
import { parseApiError } from '../../services/api'
import { applyFieldErrors, NO_HTML } from '../../utils/forms'
import { emptyToNull, formatDate } from '../../utils/files'
import { linkLabel, safeHref } from '../../utils/urls'
import { labelOf } from '../../utils/status'

/** Shared with the student-facing resources page. */
export const RESOURCE_CATEGORIES = [
  { value: 'GENERAL', label: 'General' },
  { value: 'APTITUDE', label: 'Aptitude' },
  { value: 'CODING', label: 'Coding' },
  { value: 'INTERVIEW', label: 'Interview' },
  { value: 'RESUME', label: 'Resume' },
  { value: 'COMPANY_PREP', label: 'Company prep' },
]
const CATEGORY_FILTER = [{ value: '', label: 'All categories' }, ...RESOURCE_CATEGORIES]
const URL_PATTERN = /^https?:\/\/[^\s<>]+$/
const URL_MESSAGE = 'Must start with http:// or https://'
const FIELDS = ['title', 'description', 'url', 'category']

/** The API body for a resource. A blank description becomes null. */
export function toResourceBody(v) {
  return { title: v.title.trim(), description: emptyToNull(v.description), url: v.url.trim(), category: v.category }
}

function ResourceFormModal({ open, onClose, resource, onSaved }) {
  const toast = useToast()
  const editing = !!resource
  const [busy, setBusy] = useState(false)
  const [serverError, setServerError] = useState(null)
  const { register, handleSubmit, reset, setError, formState: { errors } } = useForm()

  useEffect(() => {
    if (!open) return
    setServerError(null)
    reset(editing
      ? { title: resource.title, description: resource.description ?? '', url: resource.url, category: resource.category }
      : { title: '', description: '', url: '', category: 'GENERAL' })
  }, [open, editing, resource, reset])

  const save = handleSubmit(async (v) => {
    setBusy(true)
    setServerError(null)
    try {
      const body = toResourceBody(v)
      if (editing) await resourceService.update(resource.id, body)
      else await resourceService.create(body)
      toast.success(editing ? 'Resource updated.' : 'Resource added.')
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
    <Modal open={open} onClose={onClose} title={editing ? 'Edit resource' : 'Add resource'}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" form="resource-form" loading={busy}>{editing ? 'Save changes' : 'Add resource'}</Button>
        </>
      )}>
      <form id="resource-form" onSubmit={save} noValidate className="space-y-3">
        {serverError && <Alert tone="error">{serverError}</Alert>}
        <TextField label="Title" error={errors.title?.message}
          {...register('title', { required: 'Enter a title', validate: (v) => v.trim() !== '' || 'Enter a title', maxLength: { value: 150, message: 'At most 150 characters' }, pattern: NO_HTML })} />
        <TextField label="Link" type="url" inputMode="url" placeholder="https://" error={errors.url?.message}
          {...register('url', { required: 'Enter the link', maxLength: { value: 255, message: 'At most 255 characters' }, validate: (v) => URL_PATTERN.test(v.trim()) || URL_MESSAGE })} />
        <SelectField label="Category" options={RESOURCE_CATEGORIES} error={errors.category?.message} {...register('category')} />
        <TextArea label="Description (optional)" rows={3} error={errors.description?.message}
          {...register('description', { maxLength: { value: 2000, message: 'At most 2000 characters' }, pattern: NO_HTML })} />
      </form>
    </Modal>
  )
}

/** Placement office: preparation links shown to students. */
export default function Resources() {
  useDocumentTitle('Placement resources')
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [page, setPage] = useState(0)
  const q = useDebounce(search.trim(), 300)
  const { data, loading, error, reload } = usePagedQuery(resourceService.list, { category, q, page, size: 20 })
  const [form, setForm] = useState(null) // {} new, { resource } edit
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)
  const filtered = !!(q || category)

  const remove = async () => {
    const r = deleting
    setBusy(true)
    try {
      await resourceService.remove(r.id)
      toast.success('Resource deleted.')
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
    { key: 'title', header: 'Resource', className: 'max-w-md', render: (r) => {
      const href = safeHref(r.url)
      return (
        <div>
          {href ? (
            <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-navy-700 underline-offset-2 hover:underline">
              {r.title}<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : <p className="font-medium text-navy-900">{r.title}</p>}
          {r.description && <p className="mt-0.5 text-xs text-slate-500">{r.description}</p>}
          <p className="mt-0.5 break-all text-xs text-slate-400">{href ? linkLabel(href) : `${r.url} (not a web link, so it is not clickable)`}</p>
        </div>)
    } },
    { key: 'category', header: 'Category', render: (r) => <Badge tone="info">{labelOf(RESOURCE_CATEGORIES, r.category)}</Badge> },
    { key: 'created', header: 'Added', render: (r) => <span className="whitespace-nowrap">{formatDate(r.createdAt)}</span> },
    { key: 'actions', header: 'Actions', render: (r) => (
      <div className="flex gap-1.5">
        <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => setForm({ resource: r })} aria-label={`Edit ${r.title}`}>Edit</Button>
        <Button variant="ghost" className="!px-3 !py-1.5 !text-red-600" onClick={() => setDeleting(r)} aria-label={`Delete ${r.title}`}>Delete</Button>
      </div>) },
  ]

  return (
    <>
      <PageHeader title="Placement resources" subtitle="Preparation links for students: aptitude practice, coding sites, interview guides and more."
        actions={<Button onClick={() => setForm({})}><Plus className="h-4 w-4" aria-hidden="true" />Add resource</Button>} />
      <FilterBar search={search} onSearch={(v) => { setSearch(v); setPage(0) }} searchPlaceholder="Search by title or description"
        filters={[{ key: 'category', label: 'Category', value: category, options: CATEGORY_FILTER }]} onFilter={(_, v) => { setCategory(v); setPage(0) }} />
      {error ? (
        <Alert tone="error" title="Could not load resources">
          <p>{error}</p>
          <Button variant="secondary" className="mt-3 !py-1.5" onClick={reload}>Try again</Button>
        </Alert>
      ) : (
        <DataTable columns={columns} rows={data?.items} loading={loading && !data} rowKey="id"
          empty={<EmptyState icon={BookOpen} title={filtered ? 'No matching resources' : 'No resources yet'}
            description={filtered ? 'Try a different search or category.' : 'Add a link and students can find it on their resources page.'}
            action={filtered ? null : <Button onClick={() => setForm({})}>Add resource</Button>} />}
          pagination={data && { page: data.page, totalPages: data.totalPages, onPage: setPage }} />
      )}

      <ResourceFormModal open={!!form} onClose={() => setForm(null)} resource={form?.resource} onSaved={reload} />
      <ConfirmDialog open={!!deleting} danger title="Delete this resource?" confirmLabel="Delete resource" loading={busy}
        message={`"${deleting?.title}" will no longer be shown to students.`}
        onConfirm={remove} onClose={() => setDeleting(null)} />
    </>
  )
}
