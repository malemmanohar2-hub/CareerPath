import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import FormModal from './FormModal'
import TextArea from './TextArea'
import SelectField from './SelectField'
import { interviewService } from '../services/interviewService'
import { parseApiError } from '../services/api'
import { applyFieldErrors, NO_HTML } from '../utils/forms'
import { emptyToNull } from '../utils/files'
import { useToast } from '../context/ToastContext'

const RATINGS = [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n} - ${['Poor', 'Below average', 'Average', 'Good', 'Excellent'][n - 1]}` }))
const RESULTS = [{ value: 'PASS', label: 'Pass' }, { value: 'HOLD', label: 'Hold' }, { value: 'FAIL', label: 'Fail' }]

/** Recruiter-only interview feedback. It never changes the application status: the recruiter decides that separately. */
export default function FeedbackModal({ open, onClose, interview, onSaved }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const { register, handleSubmit, reset, setError, formState: { errors } } = useForm()

  useEffect(() => { if (open) reset({ rating: '3', result: 'PASS', strengths: '', improvements: '' }) }, [open, reset])

  const onSubmit = async (v) => {
    setBusy(true)
    try {
      const saved = await interviewService.feedback(interview.id, { rating: Number(v.rating), result: v.result, strengths: emptyToNull(v.strengths), improvements: emptyToNull(v.improvements) })
      toast.success('Feedback saved.')
      onSaved?.(saved)
      onClose()
    } catch (e) {
      const err = parseApiError(e)
      if (!applyFieldErrors(setError, err.fieldErrors)) toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <FormModal open={open} onClose={onClose} title={`Feedback · ${interview?.studentName ?? ''}`} formId="feedback-form" submitting={busy} submitLabel="Save feedback">
      <form id="feedback-form" onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-3">
        <p className="text-sm text-slate-500">Visible to recruiters and the placement office only, never to the student.</p>
        <div className="grid grid-cols-2 gap-3">
          <SelectField label="Rating" options={RATINGS} error={errors.rating?.message} {...register('rating', { required: true })} />
          <SelectField label="Result" options={RESULTS} error={errors.result?.message} {...register('result', { required: true })} />
        </div>
        <TextArea label="Strengths (optional)" rows={3} error={errors.strengths?.message} {...register('strengths', { maxLength: { value: 2000, message: 'At most 2000 characters' }, pattern: NO_HTML })} />
        <TextArea label="Areas to improve (optional)" rows={3} error={errors.improvements?.message} {...register('improvements', { maxLength: { value: 2000, message: 'At most 2000 characters' }, pattern: NO_HTML })} />
      </form>
    </FormModal>
  )
}
