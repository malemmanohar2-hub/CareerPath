import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Award, Briefcase, Pencil, Plus, Trash2, X } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import TextField from '../../components/TextField'
import TextArea from '../../components/TextArea'
import SelectField from '../../components/SelectField'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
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

const MAX_SKILLS = 30
const LEVELS = [{ value: 'BEGINNER', label: 'Beginner' }, { value: 'INTERMEDIATE', label: 'Intermediate' }, { value: 'ADVANCED', label: 'Advanced' }]
const URL_RULE = { value: /^$|^https?:\/\/[^\s<>]+$/, message: 'Must start with http:// or https://' }

function Section({ title, description, action, children }) {
  return (
    <section className="card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-base font-semibold">{title}</h2>{description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}</div>
        {action}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  )
}

// ------------------------------------------------------------------ skills

function SkillsEditor() {
  const toast = useToast()
  const { data, loading, error, reload } = useAsync(studentService.skills)
  const [items, setItems] = useState([])
  const [query, setQuery] = useState('')
  const [suggestions, setSuggestions] = useState([])
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    if (data) { setItems(data.map((s) => ({ name: s.name, proficiency: s.proficiency }))); setDirty(false) }
  }, [data])

  useEffect(() => {
    if (!query.trim()) { setSuggestions([]); return undefined }
    let cancelled = false
    const t = setTimeout(() => {
      studentService.searchSkills(query.trim()).then((r) => !cancelled && setSuggestions(r)).catch(() => !cancelled && setSuggestions([]))
    }, 250)
    return () => { cancelled = true; clearTimeout(t) }
  }, [query])

  const has = (name) => items.some((i) => i.name.toLowerCase() === name.toLowerCase())
  const add = (name) => {
    const clean = name.trim().replace(/\s+/g, ' ')
    if (!clean) return
    if (!/^[A-Za-z0-9 .+#/&()-]{1,80}$/.test(clean)) { toast.error('Skill names may only use letters, numbers and . + # / & ( ) -'); return }
    if (has(clean)) { toast.info(`"${clean}" is already in your list.`); return }
    if (items.length >= MAX_SKILLS) { toast.error(`You can add up to ${MAX_SKILLS} skills.`); return }
    setItems([...items, { name: clean, proficiency: 'INTERMEDIATE' }])
    setQuery('')
    setSuggestions([])
    setDirty(true)
  }
  const update = (name, proficiency) => { setItems(items.map((i) => (i.name === name ? { ...i, proficiency } : i))); setDirty(true) }
  const remove = (name) => { setItems(items.filter((i) => i.name !== name)); setDirty(true) }

  const save = async () => {
    setSaving(true)
    try {
      await studentService.saveSkills(items)
      toast.success('Skills saved.')
      reload()
    } catch (e) {
      toast.error(parseApiError(e).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Section title="Technical skills" description={`Add up to ${MAX_SKILLS} skills. Recruiters match jobs against these.`}
      action={<Button onClick={save} loading={saving} disabled={!dirty}>Save skills</Button>}>
      <LoadState loading={loading} error={error} onRetry={reload}>
        <div className="relative">
          <label htmlFor="skill-input" className="field-label">Add a skill</label>
          <div className="flex gap-2">
            <input id="skill-input" className="field-input" value={query} placeholder="e.g. Java, React, Docker"
              onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(query) } }} autoComplete="off" />
            <Button variant="secondary" onClick={() => add(query)} disabled={!query.trim()}><Plus className="h-4 w-4" aria-hidden /> Add</Button>
          </div>
          {suggestions.filter((s) => !has(s.name)).length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Suggested skills">
              {suggestions.filter((s) => !has(s.name)).map((s) => (
                <li key={s.skillId}><button type="button" onClick={() => add(s.name)} className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-navy-700 hover:bg-navy-50">+ {s.name}</button></li>
              ))}
            </ul>
          )}
        </div>

        {items.length === 0 ? (
          <div className="mt-5"><EmptyState icon={Award} title="No skills yet" description="Add at least 3 skills to improve your profile completion." /></div>
        ) : (
          <ul className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {items.map((s) => (
              <li key={s.name} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-navy-900">{s.name}</span>
                <select aria-label={`Proficiency for ${s.name}`} value={s.proficiency} onChange={(e) => update(s.name, e.target.value)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs">
                  {LEVELS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
                </select>
                <button type="button" onClick={() => remove(s.name)} aria-label={`Remove ${s.name}`} className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-slate-500">{items.length} / {MAX_SKILLS} skills</p>
      </LoadState>
    </Section>
  )
}

// ------------------------------------------------------------------ generic CRUD list used by certifications + internships

function CrudSection({ title, description, icon, emptyTitle, emptyText, addLabel, loader, onAdd, onUpdate, onDelete, renderRow, formId, formTitle, defaults, toForm, toBody, children, extraRules }) {
  const toast = useToast()
  const { data, loading, error, reload } = useAsync(loader)
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)
  const form = useForm({ defaultValues: defaults })
  const { handleSubmit, reset, setError, getValues, formState: { errors } } = form

  const open = (row) => { reset(row ? toForm(row) : defaults); setEditing(row || {}) }

  const submit = async (v) => {
    setBusy(true)
    try {
      if (editing?.id) await onUpdate(editing.id, toBody(v))
      else await onAdd(toBody(v))
      toast.success('Saved.')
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
      await onDelete(deleting.id)
      toast.success('Deleted.')
      setDeleting(null)
      reload()
    } catch (e) {
      toast.error(parseApiError(e).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section title={title} description={description} action={<Button variant="secondary" onClick={() => open(null)}><Plus className="h-4 w-4" aria-hidden /> {addLabel}</Button>}>
      <LoadState loading={loading} error={error} onRetry={reload}>
        {data?.length === 0 ? <EmptyState icon={icon} title={emptyTitle} description={emptyText} /> : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100">
            {data?.map((row) => (
              <li key={row.id} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0 text-sm">{renderRow(row)}</div>
                <div className="flex shrink-0 gap-1">
                  <button className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Edit entry" onClick={() => open(row)}><Pencil className="h-4 w-4" /></button>
                  <button className="rounded-lg p-2 text-red-500 hover:bg-red-50" aria-label="Delete entry" onClick={() => setDeleting(row)}><Trash2 className="h-4 w-4" /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </LoadState>
      <FormModal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? `Edit ${formTitle}` : `Add ${formTitle}`} formId={formId} submitting={busy}>
        <form id={formId} onSubmit={handleSubmit(submit)} noValidate className="space-y-3">
          {children({ ...form, errors, getValues, extraRules })}
        </form>
      </FormModal>
      <ConfirmDialog open={!!deleting} danger loading={busy} title="Delete this entry?" confirmLabel="Delete" message="This cannot be undone." onConfirm={remove} onClose={() => setDeleting(null)} />
    </Section>
  )
}

const CERT_DEFAULTS = { name: '', issuer: '', issueDate: '', expiryDate: '', credentialUrl: '' }
const INTERN_DEFAULTS = { companyName: '', roleTitle: '', description: '', startDate: '', endDate: '', kind: 'INTERNSHIP' }

function Certifications() {
  return (
    <CrudSection
      title="Certifications" description="Courses and credentials you have earned." icon={Award}
      emptyTitle="No certifications yet" emptyText="Add certificates from Coursera, NPTEL, AWS and similar." addLabel="Add certification"
      loader={studentService.certifications} onAdd={studentService.addCertification} onUpdate={studentService.updateCertification} onDelete={studentService.deleteCertification}
      formId="cert-form" formTitle="certification" defaults={CERT_DEFAULTS}
      toForm={(r) => ({ ...CERT_DEFAULTS, ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v ?? ''])) })}
      toBody={(v) => ({ name: v.name.trim(), issuer: v.issuer.trim(), issueDate: emptyToNull(v.issueDate), expiryDate: emptyToNull(v.expiryDate), credentialUrl: emptyToNull(v.credentialUrl) })}
      renderRow={(c) => (
        <>
          <p className="font-medium text-navy-900">{c.name}</p>
          <p className="text-xs text-slate-500">{c.issuer}{c.issueDate ? ` · ${formatMonth(c.issueDate)}` : ''}</p>
          {c.credentialUrl && <a href={c.credentialUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-sky-600 hover:underline">View credential</a>}
        </>
      )}
    >
      {({ register, errors, getValues }) => (
        <>
          <TextField label="Certification name" error={errors.name?.message} {...register('name', { required: 'Name is required', maxLength: { value: 150, message: 'Too long' }, pattern: NO_HTML })} />
          <TextField label="Issuing organisation" error={errors.issuer?.message} {...register('issuer', { required: 'Issuer is required', maxLength: { value: 150, message: 'Too long' }, pattern: NO_HTML })} />
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Issue date" type="date" {...register('issueDate')} />
            <TextField label="Expiry date" type="date" error={errors.expiryDate?.message}
              {...register('expiryDate', { validate: (v) => !v || !getValues('issueDate') || v >= getValues('issueDate') || 'Expiry cannot be before the issue date' })} />
          </div>
          <TextField label="Credential URL (optional)" type="url" error={errors.credentialUrl?.message} {...register('credentialUrl', { pattern: URL_RULE })} />
        </>
      )}
    </CrudSection>
  )
}

function Internships() {
  return (
    <CrudSection
      title="Internships & work experience" description="Where you have worked or interned." icon={Briefcase}
      emptyTitle="No experience added" emptyText="Add internships, part-time work or freelance projects." addLabel="Add experience"
      loader={studentService.internships} onAdd={studentService.addInternship} onUpdate={studentService.updateInternship} onDelete={studentService.deleteInternship}
      formId="intern-form" formTitle="experience" defaults={INTERN_DEFAULTS}
      toForm={(r) => ({ ...INTERN_DEFAULTS, ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v ?? ''])), kind: r.workExperience ? 'WORK' : 'INTERNSHIP' })}
      toBody={(v) => ({ companyName: v.companyName.trim(), roleTitle: v.roleTitle.trim(), description: emptyToNull(v.description), startDate: emptyToNull(v.startDate), endDate: emptyToNull(v.endDate), workExperience: v.kind === 'WORK' })}
      renderRow={(i) => (
        <>
          <p className="font-medium text-navy-900">{i.roleTitle} <span className="font-normal text-slate-500">at {i.companyName}</span></p>
          <p className="text-xs text-slate-500">{i.workExperience ? 'Work experience' : 'Internship'}{i.startDate ? ` · ${formatMonth(i.startDate)}` : ''}{i.endDate ? ` – ${formatMonth(i.endDate)}` : ''}</p>
          {i.description && <p className="mt-1 text-slate-600">{i.description}</p>}
        </>
      )}
    >
      {({ register, errors, getValues }) => (
        <>
          <TextField label="Company" error={errors.companyName?.message} {...register('companyName', { required: 'Company is required', maxLength: { value: 150, message: 'Too long' }, pattern: NO_HTML })} />
          <TextField label="Role / title" error={errors.roleTitle?.message} {...register('roleTitle', { required: 'Role is required', maxLength: { value: 120, message: 'Too long' }, pattern: NO_HTML })} />
          <SelectField label="Type" options={[{ value: 'INTERNSHIP', label: 'Internship' }, { value: 'WORK', label: 'Work experience' }]} {...register('kind')} />
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Start date" type="date" {...register('startDate')} />
            <TextField label="End date" type="date" error={errors.endDate?.message}
              {...register('endDate', { validate: (v) => !v || !getValues('startDate') || v >= getValues('startDate') || 'End date cannot be before the start date' })} />
          </div>
          <TextArea label="What did you do? (optional)" rows={3} error={errors.description?.message} {...register('description', { maxLength: { value: 3000, message: 'Too long' }, pattern: NO_HTML })} />
        </>
      )}
    </CrudSection>
  )
}

export default function SkillsCertifications() {
  useDocumentTitle('Skills & certifications')
  return (
    <>
      <PageHeader title="Skills & certifications" subtitle="Your technical skills, credentials and hands-on experience." />
      <Alert tone="info" className="mb-6">Skills you add here feed the eligibility checks and the recruiter's skill matching in the next phases.</Alert>
      <div className="space-y-6">
        <SkillsEditor />
        <Certifications />
        <Internships />
      </div>
    </>
  )
}
