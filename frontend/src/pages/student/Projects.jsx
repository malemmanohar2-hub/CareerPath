import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { ExternalLink, FolderGit2, Github, Pencil, Plus, Trash2 } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import TextField from '../../components/TextField'
import TextArea from '../../components/TextArea'
import Button from '../../components/Button'
import Badge from '../../components/Badge'
import LoadState from '../../components/LoadState'
import EmptyState from '../../components/EmptyState'
import FormModal from '../../components/FormModal'
import { ConfirmDialog } from '../../components/Modal'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { studentService } from '../../services/studentService'
import { parseApiError } from '../../services/api'
import { applyFieldErrors, NO_HTML } from '../../utils/forms'
import { emptyToNull, formatMonth } from '../../utils/files'

const URL_RULE = { value: /^$|^https?:\/\/[^\s<>]+$/, message: 'Must start with http:// or https://' }
const EMPTY = { title: '', description: '', techStack: '', contribution: '', githubUrl: '', liveUrl: '', startDate: '', endDate: '' }

export default function Projects() {
  useDocumentTitle('My projects')
  const toast = useToast()
  const { data, loading, error, reload } = useAsync(studentService.projects)
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)
  const { register, handleSubmit, reset, setError, getValues, formState: { errors } } = useForm({ defaultValues: EMPTY })

  const open = (p) => {
    reset(p ? { ...EMPTY, ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v ?? ''])) } : EMPTY)
    setEditing(p || {})
  }

  const onSubmit = async (v) => {
    setBusy(true)
    const body = {
      title: v.title.trim(), description: v.description.trim(), techStack: v.techStack.trim(),
      contribution: emptyToNull(v.contribution), githubUrl: emptyToNull(v.githubUrl), liveUrl: emptyToNull(v.liveUrl),
      startDate: emptyToNull(v.startDate), endDate: emptyToNull(v.endDate),
    }
    try {
      if (editing?.id) await studentService.updateProject(editing.id, body)
      else await studentService.addProject(body)
      toast.success(editing?.id ? 'Project updated.' : 'Project added.')
      setEditing(null)
      reload()
    } catch (e) {
      const err = parseApiError(e)
      if (!applyFieldErrors(setError, err.fieldErrors)) toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      await studentService.deleteProject(deleting.id)
      toast.success('Project deleted.')
      setDeleting(null)
      reload()
    } catch (e) {
      toast.error(parseApiError(e).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title="My projects"
        subtitle="Recruiters review your projects, tech stack and links when you apply."
        actions={<Button onClick={() => open(null)}><Plus className="h-4 w-4" aria-hidden /> Add project</Button>}
      />
      <LoadState loading={loading} error={error} onRetry={reload}>
        {data?.length === 0 ? (
          <EmptyState icon={FolderGit2} title="No projects yet" description="Add your best academic or personal projects with the technologies you used."
            action={<Button onClick={() => open(null)}><Plus className="h-4 w-4" aria-hidden /> Add your first project</Button>} />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {data?.map((p) => (
              <article key={p.id} className="card flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-base font-semibold">{p.title}</h2>
                  <div className="flex shrink-0 gap-1">
                    <button className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label={`Edit ${p.title}`} onClick={() => open(p)}><Pencil className="h-4 w-4" /></button>
                    <button className="rounded-lg p-2 text-red-500 hover:bg-red-50" aria-label={`Delete ${p.title}`} onClick={() => setDeleting(p)}><Trash2 className="h-4 w-4" /></button>
                  </div>
                </div>
                {(p.startDate || p.endDate) && <p className="mt-0.5 text-xs text-slate-500">{formatMonth(p.startDate)}{p.endDate ? ` – ${formatMonth(p.endDate)}` : ''}</p>}
                <p className="mt-3 text-sm text-slate-600">{p.description}</p>
                {p.contribution && <p className="mt-2 text-sm text-slate-600"><span className="font-medium text-slate-700">My role: </span>{p.contribution}</p>}
                <div className="mt-3 flex flex-wrap gap-1.5">{p.techStack.split(',').map((t) => <Badge key={t} tone="info">{t.trim()}</Badge>)}</div>
                <div className="mt-auto flex gap-4 pt-4 text-sm">
                  {p.githubUrl && <a href={p.githubUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-sky-600 hover:underline"><Github className="h-4 w-4" aria-hidden /> Repository</a>}
                  {p.liveUrl && <a href={p.liveUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-sky-600 hover:underline"><ExternalLink className="h-4 w-4" aria-hidden /> Live demo</a>}
                </div>
              </article>
            ))}
          </div>
        )}
      </LoadState>

      <FormModal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? 'Edit project' : 'Add project'} formId="project-form" submitting={busy}>
        <form id="project-form" onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-3">
          <TextField label="Project title" error={errors.title?.message} {...register('title', { required: 'Title is required', maxLength: { value: 150, message: 'Too long' }, pattern: NO_HTML })} />
          <TextArea label="Description" rows={4} error={errors.description?.message} {...register('description', { required: 'Description is required', maxLength: { value: 3000, message: 'At most 3000 characters' }, pattern: NO_HTML })} />
          <TextField label="Technologies used" hint="Comma separated, e.g. Java, Spring Boot, MySQL" error={errors.techStack?.message} {...register('techStack', { required: 'List at least one technology', maxLength: { value: 500, message: 'Too long' }, pattern: NO_HTML })} />
          <TextArea label="Your contribution (optional)" rows={2} error={errors.contribution?.message} {...register('contribution', { maxLength: { value: 2000, message: 'Too long' }, pattern: NO_HTML })} />
          <TextField label="GitHub repository URL (optional)" type="url" error={errors.githubUrl?.message} {...register('githubUrl', { pattern: URL_RULE })} />
          <TextField label="Live demo URL (optional)" type="url" error={errors.liveUrl?.message} {...register('liveUrl', { pattern: URL_RULE })} />
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Start date" type="date" {...register('startDate')} />
            <TextField label="End date" type="date" error={errors.endDate?.message}
              {...register('endDate', { validate: (v) => !v || !getValues('startDate') || v >= getValues('startDate') || 'End date cannot be before the start date' })} />
          </div>
        </form>
      </FormModal>
      <ConfirmDialog open={!!deleting} danger loading={busy} title="Delete this project?" confirmLabel="Delete"
        message={`"${deleting?.title ?? ''}" will be permanently removed from your profile.`} onConfirm={remove} onClose={() => setDeleting(null)} />
    </>
  )
}
