import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Camera, Pencil, Plus, Trash2 } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import TextField from '../../components/TextField'
import TextArea from '../../components/TextArea'
import SelectField from '../../components/SelectField'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import Badge from '../../components/Badge'
import LoadState from '../../components/LoadState'
import EmptyState from '../../components/EmptyState'
import FormModal from '../../components/FormModal'
import { ConfirmDialog } from '../../components/Modal'
import ProgressBar from '../../components/ProgressBar'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import useResetOnChange from '../../hooks/useResetOnChange'
import { useToast } from '../../context/ToastContext'
import { studentService } from '../../services/studentService'
import { parseApiError } from '../../services/api'
import { applyFieldErrors, NO_HTML, PHONE_PATTERN } from '../../utils/forms'
import { ACADEMIC_YEARS, DEPARTMENTS } from '../../utils/constants'
import { emptyToNull, numOrNull, validatePhotoFile } from '../../utils/files'

const URL_RULE = { value: /^$|^https?:\/\/[^\s<>]+$/, message: 'Must start with http:// or https://' }
const PROFILE_FIELDS = ['fullName', 'phone', 'address', 'university', 'department', 'academicYear', 'graduationYear',
  'cgpa', 'activeBacklogs', 'backlogHistory', 'githubUrl', 'linkedinUrl', 'summary', 'achievements']

const LEVELS = [
  { value: 'TENTH', label: '10th / SSC' }, { value: 'TWELFTH', label: '12th / Intermediate' },
  { value: 'DIPLOMA', label: 'Diploma' }, { value: 'UNDERGRADUATE', label: 'Undergraduate' },
  { value: 'POSTGRADUATE', label: 'Postgraduate' }, { value: 'SEMESTER', label: 'Semester result' },
]
const SCALES = [{ value: 'PERCENTAGE', label: 'Percentage' }, { value: 'CGPA10', label: 'CGPA (out of 10)' }, { value: 'CGPA4', label: 'CGPA (out of 4)' }]
const levelLabel = (v) => LEVELS.find((l) => l.value === v)?.label || v

function Section({ title, description, children }) {
  return (
    <section className="card p-6">
      <h2 className="text-base font-semibold">{title}</h2>
      {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  )
}

function PhotoCard({ hasPhoto, onUploaded, name }) {
  const toast = useToast()
  const input = useRef(null)
  const [url, setUrl] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let revoked = false
    let objectUrl
    if (hasPhoto) {
      studentService.photoBlob().then((blob) => {
        if (revoked) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      }).catch(() => setUrl(null))
    }
    return () => { revoked = true; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [hasPhoto, onUploaded])

  const choose = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    const problem = validatePhotoFile(file)
    if (problem) { toast.error(problem); return }
    setBusy(true)
    try {
      await studentService.uploadPhoto(file)
      toast.success('Profile photo updated.')
      onUploaded()
    } catch (err) {
      toast.error(parseApiError(err).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex items-center gap-4">
      {url ? (
        <img src={url} alt="Your profile" className="h-20 w-20 rounded-2xl object-cover" />
      ) : (
        <span className="flex h-20 w-20 items-center justify-center rounded-2xl bg-navy-800 text-2xl font-bold text-white" aria-hidden>
          {name?.trim().charAt(0).toUpperCase()}
        </span>
      )}
      <div>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={choose} aria-label="Choose profile photo" />
        <Button variant="secondary" loading={busy} onClick={() => input.current?.click()}><Camera className="h-4 w-4" aria-hidden /> {hasPhoto ? 'Change photo' : 'Upload photo'}</Button>
        <p className="mt-1.5 text-xs text-slate-500">PNG, JPEG or WebP, up to 2 MB.</p>
      </div>
    </div>
  )
}

function AcademicHistory() {
  const toast = useToast()
  const { data, loading, error, reload } = useAsync(studentService.academics)
  const [editing, setEditing] = useState(null) // null | {} (new) | record
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)
  const { register, handleSubmit, reset, setError, formState: { errors } } = useForm()

  const open = (rec) => {
    reset(rec ? { ...rec, board: rec.board ?? '', semester: rec.semester ?? '', yearOfPass: rec.yearOfPass ?? '' }
      : { level: '', institution: '', board: '', semester: '', score: '', scoreScale: 'PERCENTAGE', yearOfPass: '' })
    setEditing(rec || {})
  }

  const onSubmit = async (v) => {
    setBusy(true)
    const body = { level: v.level, institution: v.institution.trim(), board: emptyToNull(v.board), semester: numOrNull(v.semester),
      score: numOrNull(v.score), scoreScale: v.scoreScale, yearOfPass: numOrNull(v.yearOfPass) }
    try {
      if (editing?.id) await studentService.updateAcademic(editing.id, body)
      else await studentService.addAcademic(body)
      toast.success('Academic record saved.')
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
      await studentService.deleteAcademic(deleting.id)
      toast.success('Record deleted.')
      setDeleting(null)
      reload()
    } catch (e) {
      toast.error(parseApiError(e).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section title="Academic history" description="10th, 12th, diploma and semester results.">
      <div className="mb-4 flex justify-end"><Button variant="secondary" onClick={() => open(null)}><Plus className="h-4 w-4" aria-hidden /> Add record</Button></div>
      {error && <Alert tone="error">{error}</Alert>}
      {!loading && !error && !data?.length && <EmptyState title="No academic records yet" description="Add your school and college results." />}
      {data?.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100">
          {data.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-navy-900">{levelLabel(r.level)} &middot; {r.institution}</p>
                <p className="text-xs text-slate-500">
                  {r.score}{r.scoreScale === 'PERCENTAGE' ? '%' : r.scoreScale === 'CGPA10' ? ' / 10' : ' / 4'}
                  {r.yearOfPass ? ` · ${r.yearOfPass}` : ''}{r.board ? ` · ${r.board}` : ''}{r.semester ? ` · Sem ${r.semester}` : ''}
                </p>
              </div>
              <div className="flex shrink-0 gap-1">
                <button className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label={`Edit ${r.institution}`} onClick={() => open(r)}><Pencil className="h-4 w-4" /></button>
                <button className="rounded-lg p-2 text-red-500 hover:bg-red-50" aria-label={`Delete ${r.institution}`} onClick={() => setDeleting(r)}><Trash2 className="h-4 w-4" /></button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <FormModal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? 'Edit academic record' : 'Add academic record'} formId="academic-form" submitting={busy}>
        <form id="academic-form" onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-3">
          <SelectField label="Level" placeholder="Select level" options={LEVELS} error={errors.level?.message} {...register('level', { required: 'Select a level' })} />
          <TextField label="Institution" error={errors.institution?.message} {...register('institution', { required: 'Institution is required', maxLength: { value: 150, message: 'Too long' }, pattern: NO_HTML })} />
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Score" type="number" step="0.01" error={errors.score?.message} {...register('score', { required: 'Score is required', min: { value: 0, message: 'Cannot be negative' } })} />
            <SelectField label="Scale" options={SCALES} error={errors.scoreScale?.message} {...register('scoreScale', { required: true })} />
            <TextField label="Board / university (optional)" error={errors.board?.message} {...register('board', { maxLength: { value: 100, message: 'Too long' }, pattern: NO_HTML })} />
            <TextField label="Year of passing" type="number" error={errors.yearOfPass?.message} {...register('yearOfPass', { min: { value: 1990, message: 'Enter a valid year' }, max: { value: 2100, message: 'Enter a valid year' } })} />
          </div>
        </form>
      </FormModal>
      <ConfirmDialog open={!!deleting} danger loading={busy} title="Delete this record?" confirmLabel="Delete"
        message={`"${deleting?.institution ?? ''}" will be removed from your academic history.`} onConfirm={remove} onClose={() => setDeleting(null)} />
    </Section>
  )
}

const profileValues = (profile) => ({
  fullName: profile.fullName, phone: profile.phone ?? '', address: profile.address ?? '', university: profile.university ?? '',
  department: profile.department, academicYear: profile.academicYear ?? '', graduationYear: profile.graduationYear ?? '',
  cgpa: profile.cgpa ?? '', activeBacklogs: profile.activeBacklogs, backlogHistory: profile.backlogHistory,
  githubUrl: profile.githubUrl ?? '', linkedinUrl: profile.linkedinUrl ?? '', summary: profile.summary ?? '', achievements: profile.achievements ?? '',
})

/** The profile page body. Mounted only once the profile has loaded, so the fields start with their saved values. */
function ProfileBody({ profile, setData, reload }) {
  const toast = useToast()
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState(null)
  const { register, handleSubmit, reset, setError, formState: { errors, isDirty } } = useForm({ defaultValues: profileValues(profile) })

  useResetOnChange(profile, reset, profileValues)

  // A department saved under another spelling stays selectable instead of showing a blank box that blocks saving.
  const departments = !profile.department || DEPARTMENTS.includes(profile.department) ? DEPARTMENTS : [profile.department, ...DEPARTMENTS]

  const onSubmit = async (v) => {
    setSaving(true)
    setFormError(null)
    const body = {
      fullName: v.fullName.trim(), phone: emptyToNull(v.phone), address: emptyToNull(v.address), university: emptyToNull(v.university),
      department: v.department, academicYear: numOrNull(v.academicYear), graduationYear: numOrNull(v.graduationYear), cgpa: numOrNull(v.cgpa),
      activeBacklogs: numOrNull(v.activeBacklogs) ?? 0, backlogHistory: numOrNull(v.backlogHistory) ?? 0,
      githubUrl: emptyToNull(v.githubUrl), linkedinUrl: emptyToNull(v.linkedinUrl), summary: emptyToNull(v.summary), achievements: emptyToNull(v.achievements),
    }
    try {
      const updated = await studentService.updateProfile(body)
      setData(updated)
      toast.success('Profile saved.')
    } catch (e) {
      const err = parseApiError(e)
      if (!applyFieldErrors(setError, err.fieldErrors, PROFILE_FIELDS) || err.status !== 400) setFormError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="card p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <PhotoCard hasPhoto={profile.hasPhoto} name={profile.fullName} onUploaded={reload} />
          <div className="w-full max-w-xs space-y-2">
            <ProgressBar value={profile.profileCompletion} label="Profile completion" />
            <div className="flex flex-wrap gap-2">
              <Badge tone={profile.enrollmentStatus === 'VERIFIED' ? 'success' : 'warning'}>{profile.enrollmentStatus === 'VERIFIED' ? 'Enrolment verified' : 'Enrolment unverified'}</Badge>
              <Badge>{profile.rollNumber}</Badge>
            </div>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-6">
        {formError && <Alert tone="error">{formError}</Alert>}

        <Section title="Personal information">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField label="Full name" error={errors.fullName?.message} {...register('fullName', { required: 'Full name is required', minLength: { value: 2, message: 'Too short' }, pattern: NO_HTML })} />
            <TextField label="Email" value={profile.email} readOnly hint="Your login email cannot be changed here." onChange={() => {}} />
            <TextField label="Phone number" type="tel" error={errors.phone?.message} {...register('phone', { pattern: { value: /^$|^[+]?[0-9 ()-]{7,20}$/, message: PHONE_PATTERN.message } })} />
            <TextField label="Address" error={errors.address?.message} {...register('address', { maxLength: { value: 255, message: 'Too long' }, pattern: NO_HTML })} />
          </div>
        </Section>

        <Section title="Academic information" description="Your college and roll number were set at registration and are verified by the placement office.">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField label="College" value={profile.collegeName} readOnly onChange={() => {}} />
            <TextField label="University" error={errors.university?.message} {...register('university', { maxLength: { value: 150, message: 'Too long' }, pattern: NO_HTML })} />
            <SelectField label="Department" options={departments}error={errors.department?.message} {...register('department', { required: 'Select your department' })} />
            <SelectField label="Academic year" options={ACADEMIC_YEARS} error={errors.academicYear?.message} {...register('academicYear', { required: 'Select your year' })} />
            <TextField label="Graduation year" type="number" error={errors.graduationYear?.message} {...register('graduationYear', { min: { value: 2000, message: 'Enter a valid year' }, max: { value: 2100, message: 'Enter a valid year' } })} />
            <TextField label="CGPA (out of 10)" type="number" step="0.01" error={errors.cgpa?.message} {...register('cgpa', { min: { value: 0, message: 'Between 0 and 10' }, max: { value: 10, message: 'Between 0 and 10' } })} />
            <TextField label="Active backlogs" type="number" error={errors.activeBacklogs?.message} {...register('activeBacklogs', { required: 'Enter 0 if none', min: { value: 0, message: 'Cannot be negative' }, max: { value: 50, message: 'Too many' } })} />
            <TextField label="Total backlog history" type="number" hint="Including cleared backlogs." error={errors.backlogHistory?.message} {...register('backlogHistory', { required: 'Enter 0 if none', min: { value: 0, message: 'Cannot be negative' } })} />
          </div>
        </Section>

        <Section title="About you">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField label="GitHub profile" type="url" placeholder="https://github.com/you" error={errors.githubUrl?.message} {...register('githubUrl', { pattern: URL_RULE })} />
            <TextField label="LinkedIn profile" type="url" placeholder="https://linkedin.com/in/you" error={errors.linkedinUrl?.message} {...register('linkedinUrl', { pattern: URL_RULE })} />
            <TextArea className="sm:col-span-2" label="Professional summary" rows={4} error={errors.summary?.message} {...register('summary', { maxLength: { value: 2000, message: 'At most 2000 characters' }, pattern: NO_HTML })} />
            <TextArea className="sm:col-span-2" label="Achievements" rows={3} error={errors.achievements?.message} {...register('achievements', { maxLength: { value: 2000, message: 'At most 2000 characters' }, pattern: NO_HTML })} />
          </div>
        </Section>

        <div className="flex justify-end"><Button type="submit" loading={saving} disabled={!isDirty && !saving}>Save profile</Button></div>
      </form>

      <AcademicHistory />
    </div>
  )
}

export default function Profile() {
  useDocumentTitle('My profile')
  const { data: profile, loading, error, reload, setData } = useAsync(studentService.profile)

  return (
    <>
      <PageHeader title="My profile" subtitle="This is what recruiters see when you apply." />
      <LoadState loading={loading} error={error} onRetry={reload}>
        {profile && <ProfileBody profile={profile} setData={setData} reload={reload} />}
      </LoadState>
    </>
  )
}
