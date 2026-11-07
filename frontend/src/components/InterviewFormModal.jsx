import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import FormModal from './FormModal'
import TextField from './TextField'
import TextArea from './TextArea'
import SelectField from './SelectField'
import { interviewService } from '../services/interviewService'
import { parseApiError } from '../services/api'
import { applyFieldErrors, NO_HTML } from '../utils/forms'
import { fromDatetimeLocal, toDatetimeLocal } from '../utils/dates'
import { emptyToNull } from '../utils/files'
import { useToast } from '../context/ToastContext'

const ROUNDS = [{ value: 'TECHNICAL', label: 'Technical interview' }, { value: 'HR', label: 'HR interview' }, { value: 'ASSESSMENT', label: 'Assessment' }, { value: 'GROUP_DISCUSSION', label: 'Group discussion' }]
const MODES = [{ value: 'ONLINE', label: 'Online' }, { value: 'ONSITE', label: 'On-site' }, { value: 'PHONE', label: 'Phone' }]
const DURATIONS = [{ value: '30', label: '30 minutes' }, { value: '45', label: '45 minutes' }, { value: '60', label: '1 hour' }, { value: '90', label: '1.5 hours' }, { value: '120', label: '2 hours' }, { value: '180', label: '3 hours' }]
const LINK = { value: /^$|^https?:\/\/[^\s<>]+$/, message: 'Must start with http:// or https://' }

const minutesBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 60000)

/** Builds the API body from the form. End time = start + chosen duration. */
export function toInterviewBody(v, extra = {}) {
  const start = fromDatetimeLocal(v.start)
  const end = start ? new Date(new Date(start).getTime() + Number(v.duration) * 60000).toISOString() : null
  return {
    ...extra, scheduledStart: start, scheduledEnd: end, mode: v.mode,
    meetingLink: v.mode === 'ONLINE' ? emptyToNull(v.meetingLink) : null,
    location: v.mode === 'ONSITE' ? emptyToNull(v.location) : null, instructions: emptyToNull(v.instructions),
  }
}

/**
 * Schedule (give `application`) or edit (give `interview`) an interview.
 * Server-side validation errors (clash, past time...) are mapped onto the fields.
 */
export default function InterviewFormModal({ open, onClose, application, interview, onSaved }) {
  const toast = useToast()
  const editing = !!interview
  const [busy, setBusy] = useState(false)
  const { register, handleSubmit, reset, watch, setError, formState: { errors } } = useForm()
  const mode = watch('mode')

  useEffect(() => {
    if (!open) return
    reset(editing
      ? { roundType: interview.roundType, start: toDatetimeLocal(interview.scheduledStart), duration: String(minutesBetween(interview.scheduledStart, interview.scheduledEnd)),
        mode: interview.mode, meetingLink: interview.meetingLink ?? '', location: interview.location ?? '', instructions: interview.instructions ?? '' }
      : { roundType: 'TECHNICAL', start: '', duration: '60', mode: 'ONLINE', meetingLink: '', location: '', instructions: '' })
  }, [open, editing, interview, reset])

  const onSubmit = async (v) => {
    setBusy(true)
    try {
      const saved = editing
        ? await interviewService.update(interview.id, toInterviewBody(v))
        : await interviewService.schedule(toInterviewBody(v, { applicationId: application.applicationId, roundType: v.roundType }))
      toast.success(editing ? 'Interview updated. The candidate has been notified.' : 'Interview scheduled. The candidate has been notified.')
      onSaved?.(saved)
      onClose()
    } catch (e) {
      const err = parseApiError(e)
      const mapped = err.fieldErrors.map((f) => ({ ...f, field: ({ scheduledStart: 'start', scheduledEnd: 'duration' })[f.field] || f.field }))
      if (!applyFieldErrors(setError, mapped)) toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  const title = editing ? 'Edit interview' : `Schedule interview${application ? ` · ${application.studentName}` : ''}`
  // the duration list must contain the interview's current length when editing an odd-length slot
  const durations = editing && !DURATIONS.some((d) => d.value === String(minutesBetween(interview.scheduledStart, interview.scheduledEnd)))
    ? [...DURATIONS, { value: String(minutesBetween(interview.scheduledStart, interview.scheduledEnd)), label: `${minutesBetween(interview.scheduledStart, interview.scheduledEnd)} minutes` }] : DURATIONS

  return (
    <FormModal open={open} onClose={onClose} title={title} formId="interview-form" submitting={busy} submitLabel={editing ? 'Save changes' : 'Schedule'}>
      <form id="interview-form" onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-3">
        {!editing && <p className="text-sm text-slate-500">{application?.jobTitle}</p>}
        {!editing && <SelectField label="Round" options={ROUNDS} {...register('roundType', { required: true })} />}
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Start" type="datetime-local" error={errors.start?.message}
            {...register('start', { required: 'Choose a start time', validate: (v) => new Date(v).getTime() > Date.now() || 'The interview must start in the future' })} />
          <SelectField label="Duration" options={durations} error={errors.duration?.message} {...register('duration', { required: true })} />
        </div>
        <SelectField label="Mode" options={MODES} {...register('mode', { required: true })} />
        {mode === 'ONLINE' && (
          <TextField label="External meeting link (optional)" type="url" placeholder="https://meet.example.com/..." hint="Leave empty to use the built-in CampusHire video call" error={errors.meetingLink?.message}
            {...register('meetingLink', { pattern: LINK })} />
        )}
        {mode === 'ONSITE' && (
          <TextField label="Venue" error={errors.location?.message} {...register('location', { required: 'Add the venue', maxLength: { value: 255, message: 'Too long' }, pattern: NO_HTML })} />
        )}
        <TextArea label="Instructions for the candidate (optional)" rows={3} error={errors.instructions?.message}
          {...register('instructions', { maxLength: { value: 2000, message: 'At most 2000 characters' }, pattern: NO_HTML })} />
      </form>
    </FormModal>
  )
}
