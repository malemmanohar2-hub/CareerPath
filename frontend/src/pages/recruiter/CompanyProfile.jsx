import { useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { UploadCloud } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import TextField from '../../components/TextField'
import TextArea from '../../components/TextArea'
import SelectField from '../../components/SelectField'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import Badge from '../../components/Badge'
import LoadState from '../../components/LoadState'
import DocumentList from '../../components/DocumentList'
import { ConfirmDialog } from '../../components/Modal'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import useResetOnChange from '../../hooks/useResetOnChange'
import { useToast } from '../../context/ToastContext'
import { recruiterService } from '../../services/recruiterService'
import { parseApiError } from '../../services/api'
import { applyFieldErrors, NO_HTML, PHONE_PATTERN } from '../../utils/forms'
import { emptyToNull, MAX_RESUME_BYTES } from '../../utils/files'
import { COMPANY_STATUS, lookup } from '../../utils/status'

const SIZES = ['1-10', '11-50', '51-200', '201-500', '501-1000', '1001-5000', '5000+']

/** Client-side pre-check for verification documents (the server re-validates the real bytes). */
export function validateDocumentFile(file) {
  if (!file) return 'Choose a file.'
  if (!/\.(pdf|png|jpe?g)$/i.test(file.name) && !['application/pdf', 'image/png', 'image/jpeg'].includes(file.type)) return 'Only PDF, PNG or JPEG files are accepted.'
  if (file.size === 0) return 'This file is empty.'
  if (file.size > MAX_RESUME_BYTES) return 'Document must be 5 MB or smaller.'
  return null
}

function Section({ title, description, children, action }) {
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

function Documents({ canUpload }) {
  const toast = useToast()
  const input = useRef(null)
  const types = useAsync(recruiterService.documentTypes)
  const { data: docs, loading, error, reload } = useAsync(recruiterService.documents)
  const [type, setType] = useState('')
  const [fileError, setFileError] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)

  const choose = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!type) { setFileError('Choose a document type first.'); return }
    const problem = validateDocumentFile(file)
    setFileError(problem)
    if (problem) return
    setUploading(true)
    try {
      await recruiterService.uploadDocument(type, file)
      toast.success('Document uploaded.')
      reload()
    } catch (err) {
      setFileError(parseApiError(err).message)
    } finally {
      setUploading(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      await recruiterService.deleteDocument(deleting.id)
      toast.success('Document deleted.')
      setDeleting(null)
      reload()
    } catch (err) {
      toast.error(parseApiError(err).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section title="Verification documents" description="Upload proof that your company is genuine (PDF, PNG or JPEG, up to 5 MB each). Only you and the placement office can see these.">
      {canUpload && (
        <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <SelectField label="Document type" placeholder="Select type" value={type} onChange={(e) => setType(e.target.value)} options={types.data || []} />
          <div>
            <input ref={input} type="file" accept="application/pdf,image/png,image/jpeg,.pdf,.png,.jpg,.jpeg" className="sr-only" onChange={choose} aria-label="Choose verification document" />
            <Button onClick={() => input.current?.click()} loading={uploading}><UploadCloud className="h-4 w-4" aria-hidden /> Upload document</Button>
          </div>
        </div>
      )}
      {fileError && <Alert tone="error" className="mb-4">{fileError}</Alert>}
      <LoadState loading={loading} error={error} onRetry={reload}>
        {docs && <DocumentList documents={docs} loadBlob={recruiterService.documentBlob} onDelete={setDeleting} />}
      </LoadState>
      <ConfirmDialog open={!!deleting} danger loading={busy} title="Delete this document?" confirmLabel="Delete"
        message={deleting ? `"${deleting.originalFilename}" will be removed.` : ''} onConfirm={remove} onClose={() => setDeleting(null)} />
    </Section>
  )
}

const companyValues = (me) => ({
  website: me.company.website ?? '', industry: me.company.industry ?? '', sizeRange: me.company.sizeRange ?? '',
  headquarters: me.company.headquarters ?? '', description: me.company.description ?? '',
})
const personValues = (me) => ({ fullName: me.fullName, phone: me.phone ?? '', designation: me.designation })

/** The editable sections. Mounted only once the recruiter has loaded, so the fields start with their saved values. */
function CompanyForms({ me, setData }) {
  const toast = useToast()
  const [savingCompany, setSavingCompany] = useState(false)
  const [savingMe, setSavingMe] = useState(false)
  const [resubmitting, setResubmitting] = useState(false)
  const company = useForm({ defaultValues: companyValues(me) })
  const person = useForm({ defaultValues: personValues(me) })

  useResetOnChange(me, company.reset, companyValues)
  useResetOnChange(me, person.reset, personValues)

  const saveCompany = async (v) => {
    setSavingCompany(true)
    try {
      setData(await recruiterService.updateCompany({ website: v.website.trim(), industry: emptyToNull(v.industry), sizeRange: emptyToNull(v.sizeRange), headquarters: emptyToNull(v.headquarters), description: emptyToNull(v.description) }))
      toast.success('Company details saved.')
    } catch (e) {
      const err = parseApiError(e)
      if (!applyFieldErrors(company.setError, err.fieldErrors)) toast.error(err.message)
    } finally {
      setSavingCompany(false)
    }
  }

  const saveMe = async (v) => {
    setSavingMe(true)
    try {
      setData(await recruiterService.updateMe({ fullName: v.fullName.trim(), phone: emptyToNull(v.phone), designation: v.designation.trim() }))
      toast.success('Your details saved.')
    } catch (e) {
      const err = parseApiError(e)
      if (!applyFieldErrors(person.setError, err.fieldErrors)) toast.error(err.message)
    } finally {
      setSavingMe(false)
    }
  }

  const resubmit = async () => {
    setResubmitting(true)
    try {
      setData(await recruiterService.resubmit())
      toast.success('Company sent back for review.')
    } catch (e) {
      toast.error(parseApiError(e).message)
    } finally {
      setResubmitting(false)
    }
  }

  const locked = me.company.status === 'SUSPENDED'

  return (
    <div className="space-y-6">
      {me.company.status === 'REJECTED' && (
        <Alert tone="error" title="Your company was not approved">
          <p>{me.company.reviewRemarks || 'No reason was provided.'}</p>
          <Button className="mt-3" onClick={resubmit} loading={resubmitting}>Resubmit for review</Button>
        </Alert>
      )}
      {locked && <Alert tone="error" title="Company suspended">Editing is disabled. Contact the placement office.</Alert>}

      <Section title="Company details" description="The company name and registered email domain were set at registration; contact the placement office to change them.">
        <form onSubmit={company.handleSubmit(saveCompany)} noValidate className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField label="Company name" value={me.company.name} readOnly onChange={() => {}} />
            <TextField label="Registered email domain" value={me.company.emailDomain || ''} readOnly onChange={() => {}} />
            <TextField label="Website" type="url" error={company.formState.errors.website?.message} disabled={locked}
              {...company.register('website', { required: 'Website is required', pattern: { value: /^https?:\/\/[^\s<>]+$/, message: 'Must start with http:// or https://' } })} />
            <TextField label="Industry" error={company.formState.errors.industry?.message} disabled={locked}
              {...company.register('industry', { maxLength: { value: 100, message: 'Too long' }, pattern: NO_HTML })} />
            <SelectField label="Company size" placeholder="Select size" options={SIZES} disabled={locked} {...company.register('sizeRange')} />
            <TextField label="Headquarters" error={company.formState.errors.headquarters?.message} disabled={locked}
              {...company.register('headquarters', { maxLength: { value: 150, message: 'Too long' }, pattern: NO_HTML })} />
            <TextArea className="sm:col-span-2" label="About the company" rows={4} error={company.formState.errors.description?.message} disabled={locked}
              {...company.register('description', { maxLength: { value: 3000, message: 'At most 3000 characters' }, pattern: NO_HTML })} />
          </div>
          <div className="flex justify-end"><Button type="submit" loading={savingCompany} disabled={locked}>Save company details</Button></div>
        </form>
      </Section>

      <Documents canUpload={!locked} />

      <Section title="Your details">
        <form onSubmit={person.handleSubmit(saveMe)} noValidate className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField label="Full name" error={person.formState.errors.fullName?.message}
              {...person.register('fullName', { required: 'Full name is required', minLength: { value: 2, message: 'Too short' }, pattern: NO_HTML })} />
            <TextField label="Designation" error={person.formState.errors.designation?.message}
              {...person.register('designation', { required: 'Designation is required', maxLength: { value: 100, message: 'Too long' }, pattern: NO_HTML })} />
            <TextField label="Official email" value={me.email} readOnly onChange={() => {}} hint={me.emailVerified ? 'Verified' : 'Not verified yet'} />
            <TextField label="Phone" type="tel" error={person.formState.errors.phone?.message}
              {...person.register('phone', { pattern: { value: /^$|^[+]?[0-9 ()-]{7,20}$/, message: PHONE_PATTERN.message } })} />
          </div>
          <div className="flex justify-end"><Button type="submit" loading={savingMe}>Save my details</Button></div>
        </form>
      </Section>
    </div>
  )
}

export default function CompanyProfile() {
  useDocumentTitle('Company profile')
  const { data: me, loading, error, reload, setData } = useAsync(recruiterService.me)
  const status = me ? lookup(COMPANY_STATUS, me.company.status) : null

  return (
    <>
      <PageHeader title="Company profile" subtitle="Keep your company details complete and your verification documents up to date."
        actions={status && <Badge tone={status.tone}>{status.label}</Badge>} />
      <LoadState loading={loading} error={error} onRetry={reload}>
        {me && <CompanyForms me={me} setData={setData} />}
      </LoadState>
    </>
  )
}
