import { useEffect } from 'react'
import { Controller, useFieldArray, useForm } from 'react-hook-form'
import { Plus, Trash2 } from 'lucide-react'
import TextField from './TextField'
import TextArea from './TextArea'
import SelectField from './SelectField'
import TagInput from './TagInput'
import Button from './Button'
import Alert from './Alert'
import { DEPARTMENTS } from '../utils/constants'
import { JOB_TYPES, ROUND_TYPES, WORK_MODES } from '../utils/status'
import { fromDatetimeLocal, toDatetimeLocal } from '../utils/dates'
import { applyFieldErrors, NO_HTML } from '../utils/forms'
import { emptyToNull, numOrNull } from '../utils/files'
import { parseApiError } from '../services/api'

const BLANK = {
  title: '', description: '', jobType: 'FULL_TIME', location: '', workMode: 'ONSITE', salaryMinLpa: '', salaryMaxLpa: '',
  minCgpa: '0', maxActiveBacklogs: '0', graduationYear: '', allowedDepartments: [], openings: '1', deadline: '',
  requiredSkills: [], preferredSkills: [], rounds: [],
}

export const JOB_FIELDS = ['title', 'description', 'jobType', 'location', 'workMode', 'salaryMinLpa', 'salaryMaxLpa', 'minCgpa',
  'maxActiveBacklogs', 'graduationYear', 'allowedDepartments', 'openings', 'applicationDeadline', 'requiredSkills', 'preferredSkills', 'rounds']

function fromJob(j) {
  return {
    title: j.title, description: j.description, jobType: j.jobType, location: j.location ?? '', workMode: j.workMode,
    salaryMinLpa: j.salaryMinLpa ?? '', salaryMaxLpa: j.salaryMaxLpa ?? '', minCgpa: String(j.minCgpa), maxActiveBacklogs: String(j.maxActiveBacklogs),
    graduationYear: j.graduationYear ?? '', allowedDepartments: j.allowedDepartments, openings: String(j.openings),
    deadline: toDatetimeLocal(j.applicationDeadline), requiredSkills: j.requiredSkills, preferredSkills: j.preferredSkills,
    rounds: j.rounds.map((r) => ({ roundType: r.roundType, description: r.description ?? '' })),
  }
}

export function toRequest(v) {
  return {
    title: v.title.trim(), description: v.description.trim(), jobType: v.jobType, location: emptyToNull(v.location), workMode: v.workMode,
    salaryMinLpa: numOrNull(v.salaryMinLpa), salaryMaxLpa: numOrNull(v.salaryMaxLpa), minCgpa: numOrNull(v.minCgpa) ?? 0,
    maxActiveBacklogs: numOrNull(v.maxActiveBacklogs) ?? 0, graduationYear: numOrNull(v.graduationYear),
    allowedDepartments: v.allowedDepartments, openings: numOrNull(v.openings) ?? 1, applicationDeadline: fromDatetimeLocal(v.deadline),
    requiredSkills: v.requiredSkills, preferredSkills: v.preferredSkills,
    rounds: v.rounds.map((r) => ({ roundType: r.roundType, description: emptyToNull(r.description) })),
  }
}

function Section({ title, description, children }) {
  return (
    <section className="card p-6">
      <h2 className="text-base font-semibold">{title}</h2>
      {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  )
}

/**
 * Create / edit form for a job posting. `onSubmit(body, intent)` receives the API body and which button was used
 * ('draft' | 'publish' | 'save'). Server validation errors are mapped back onto the fields.
 */
export default function JobForm({ job, lockedCriteria = false, onSubmit, submitting, mode = 'create' }) {
  const { register, handleSubmit, control, reset, setError, getValues, setValue, watch, formState: { errors } } = useForm({ defaultValues: BLANK })
  const { fields, append, remove } = useFieldArray({ control, name: 'rounds' })
  const depts = watch('allowedDepartments')

  useEffect(() => { if (job) reset(fromJob(job)) }, [job, reset])

  const submit = (intent) => handleSubmit(async (v) => {
    try {
      await onSubmit(toRequest(v), intent)
    } catch (e) {
      // The page has already toasted non-field errors; here we only attach field errors to their inputs.
      // Never re-throw: a handled server error must not become an unhandled promise rejection.
      const err = parseApiError(e)
      applyFieldErrors(setError, err.fieldErrors.map((f) => (f.field === 'applicationDeadline' ? { ...f, field: 'deadline' } : f)))
    }
  })

  const toggleDept = (d) => setValue('allowedDepartments', depts.includes(d) ? depts.filter((x) => x !== d) : [...depts, d], { shouldDirty: true })
  const lock = lockedCriteria

  return (
    <form onSubmit={(e) => e.preventDefault()} noValidate className="space-y-6">
      {lock && <Alert tone="warning" title="Eligibility criteria are locked">Students have already applied, so the criteria below cannot change. Close this job and post a new one to change them.</Alert>}

      <Section title="Job details">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField className="sm:col-span-2" label="Job title" error={errors.title?.message}
            {...register('title', { required: 'Title is required', maxLength: { value: 150, message: 'Too long' }, pattern: NO_HTML })} />
          <TextArea className="sm:col-span-2" label="Job description" rows={6} error={errors.description?.message}
            {...register('description', { required: 'Description is required', maxLength: { value: 5000, message: 'At most 5000 characters' }, pattern: NO_HTML })} />
          <SelectField label="Job type" options={JOB_TYPES} error={errors.jobType?.message} {...register('jobType', { required: true })} />
          <SelectField label="Work mode" options={WORK_MODES} error={errors.workMode?.message} {...register('workMode', { required: true })} />
          <TextField label="Location" error={errors.location?.message} {...register('location', { maxLength: { value: 150, message: 'Too long' }, pattern: NO_HTML })} />
          <TextField label="Number of openings" type="number" min="1" error={errors.openings?.message}
            {...register('openings', { required: 'Enter the number of openings', min: { value: 1, message: 'At least 1' }, max: { value: 10000, message: 'Too many' } })} />
          <TextField label="Minimum salary (LPA)" type="number" step="0.1" min="0" error={errors.salaryMinLpa?.message} {...register('salaryMinLpa', { min: { value: 0, message: 'Cannot be negative' } })} />
          <TextField label="Maximum salary (LPA)" type="number" step="0.1" min="0" error={errors.salaryMaxLpa?.message}
            {...register('salaryMaxLpa', { min: { value: 0, message: 'Cannot be negative' }, validate: (v) => v === '' || getValues('salaryMinLpa') === '' || Number(v) >= Number(getValues('salaryMinLpa')) || 'Cannot be lower than the minimum' })} />
          <TextField className="sm:col-span-2" label="Application deadline" type="datetime-local" error={errors.deadline?.message}
            {...register('deadline', { required: 'Deadline is required', validate: (v) => new Date(v).getTime() > Date.now() || 'The deadline must be in the future' })} />
        </div>
      </Section>

      <Section title="Eligibility criteria" description="Students are checked against these on the server. They see exactly which rule they do or do not meet.">
        <fieldset disabled={lock} className="space-y-4 disabled:opacity-60">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <TextField label="Minimum CGPA (0-10)" type="number" step="0.01" error={errors.minCgpa?.message}
              {...register('minCgpa', { required: 'Enter 0 for no minimum', min: { value: 0, message: 'Between 0 and 10' }, max: { value: 10, message: 'Between 0 and 10' } })} />
            <TextField label="Max active backlogs" type="number" error={errors.maxActiveBacklogs?.message}
              {...register('maxActiveBacklogs', { required: 'Enter 0 for none allowed', min: { value: 0, message: 'Cannot be negative' }, max: { value: 50, message: 'Too many' } })} />
            <TextField label="Graduation year (optional)" type="number" error={errors.graduationYear?.message}
              {...register('graduationYear', { min: { value: 2000, message: 'Enter a valid year' }, max: { value: 2100, message: 'Enter a valid year' } })} />
          </div>
          <div>
            <p className="field-label">Allowed departments <span className="font-normal text-slate-500">(none selected = all departments)</span></p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {DEPARTMENTS.map((d) => (
                <label key={d} className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={depts.includes(d)} onChange={() => toggleDept(d)} className="h-4 w-4 rounded border-slate-300 text-navy-700" /> {d}
                </label>
              ))}
            </div>
          </div>
          <Controller name="requiredSkills" control={control} render={({ field }) => (
            <TagInput label="Required skills" value={field.value} onChange={field.onChange} hint="Students without every required skill are not eligible." />
          )} />
        </fieldset>
        <div className="mt-4">
          <Controller name="preferredSkills" control={control} render={({ field }) => (
            <TagInput label="Preferred skills (optional)" value={field.value} onChange={field.onChange} hint="Nice to have; shown to students but never blocks an application." />
          )} />
        </div>
      </Section>

      <Section title="Recruitment rounds" description="The stages candidates will go through, in order.">
        <ul className="space-y-3">
          {fields.map((f, i) => (
            <li key={f.id} className="grid grid-cols-1 gap-3 sm:grid-cols-[2rem_12rem_1fr_auto] sm:items-end">
              <span className="hidden pb-3 text-sm font-semibold text-slate-400 sm:block">{i + 1}.</span>
              <SelectField label={`Round ${i + 1} type`} options={ROUND_TYPES} {...register(`rounds.${i}.roundType`, { required: true })} />
              <TextField label="Description (optional)" error={errors.rounds?.[i]?.description?.message} {...register(`rounds.${i}.description`, { maxLength: { value: 255, message: 'Too long' }, pattern: NO_HTML })} />
              <Button variant="ghost" className="!text-red-600" onClick={() => remove(i)} aria-label={`Remove round ${i + 1}`}><Trash2 className="h-4 w-4" aria-hidden /></Button>
            </li>
          ))}
        </ul>
        {fields.length < 8 && (
          <Button variant="secondary" className="mt-3" onClick={() => append({ roundType: 'TECHNICAL', description: '' })}><Plus className="h-4 w-4" aria-hidden /> Add round</Button>
        )}
      </Section>

      <div className="flex flex-wrap justify-end gap-3">
        {mode === 'create' ? (
          <>
            <Button variant="secondary" loading={submitting === 'draft'} disabled={!!submitting} onClick={submit('draft')}>Save as draft</Button>
            <Button loading={submitting === 'publish'} disabled={!!submitting} onClick={submit('publish')}>Save &amp; publish</Button>
          </>
        ) : (
          <Button loading={submitting === 'save'} disabled={!!submitting} onClick={submit('save')}>Save changes</Button>
        )}
      </div>
    </form>
  )
}
