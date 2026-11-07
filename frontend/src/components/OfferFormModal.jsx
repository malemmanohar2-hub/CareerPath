import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import Modal from './Modal'
import Button from './Button'
import TextField from './TextField'
import TextArea from './TextArea'
import SelectField from './SelectField'
import Alert from './Alert'
import { offerService } from '../services/offerService'
import { parseApiError } from '../services/api'
import { applyFieldErrors, NO_HTML } from '../utils/forms'
import { fromDatetimeLocal, toDatetimeLocal } from '../utils/dates'
import { emptyToNull } from '../utils/files'
import { useToast } from '../context/ToastContext'

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** The API body for an offer. Blank optional fields become null so the server stores nothing for them. */
export function toOfferBody(v, publish, extra = {}) {
  return {
    ...extra,
    packageLpa: Number(v.packageLpa),
    designation: v.designation.trim(),
    joiningDate: v.joiningDate || null,
    location: emptyToNull(v.location),
    terms: emptyToNull(v.terms),
    validUntil: v.validUntil ? fromDatetimeLocal(v.validUntil) : null,
    publish,
  }
}

/**
 * Make an offer (give `candidates` and optionally a preselected `application`) or edit one (give `offer`).
 * "Save as draft" keeps it private; "Publish" shows it to the student and notifies them.
 */
// A stable default: a fresh `[]` on every render would re-run the form-reset effect below forever.
const NO_CANDIDATES = []

export default function OfferFormModal({ open, onClose, offer, application, candidates = NO_CANDIDATES, onSaved }) {
  const toast = useToast()
  const editing = !!offer
  const [busy, setBusy] = useState(null) // 'draft' | 'publish'
  const [serverError, setServerError] = useState(null)
  const { register, handleSubmit, reset, setError, watch, formState: { errors } } = useForm()
  const chosenId = watch('applicationId')

  useEffect(() => {
    if (!open) return
    setServerError(null)
    if (editing) {
      reset({ packageLpa: String(offer.packageLpa), designation: offer.designation, joiningDate: offer.joiningDate ?? '', location: offer.location ?? '',
        validUntil: offer.validUntil ? toDatetimeLocal(offer.validUntil) : '', terms: offer.terms ?? '' })
    } else {
      const first = application || candidates[0]
      reset({ applicationId: String(first?.applicationId ?? ''), packageLpa: '', designation: first?.jobTitle ?? '', joiningDate: '', location: '', validUntil: '', terms: '' })
    }
  }, [open, editing, offer, application, candidates, reset])

  const submit = (publish) => handleSubmit(async (v) => {
    setBusy(publish ? 'publish' : 'draft')
    setServerError(null)
    try {
      const saved = editing
        ? await offerService.update(offer.id, toOfferBody(v, publish))
        : await offerService.create(toOfferBody(v, publish, { applicationId: Number(v.applicationId) }))
      toast.success(publish ? 'Offer published. The student has been notified.' : 'Draft saved. The student cannot see it yet.')
      onSaved?.(saved)
      onClose()
    } catch (e) {
      const err = parseApiError(e)
      if (!applyFieldErrors(setError, err.fieldErrors)) setServerError(err.message)
    } finally {
      setBusy(null)
    }
  })

  const person = editing ? offer.studentName : (application || candidates.find((c) => String(c.applicationId) === chosenId))?.studentName
  const title = editing ? `Edit offer · ${offer.studentName}` : `Make an offer${person ? ` · ${person}` : ''}`
  const noCandidates = !editing && !application && candidates.length === 0

  return (
    <Modal open={open} onClose={onClose} title={title}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose} disabled={!!busy}>Cancel</Button>
          <Button variant="secondary" onClick={submit(false)} loading={busy === 'draft'} disabled={!!busy || noCandidates}>{editing ? 'Save changes' : 'Save as draft'}</Button>
          <Button onClick={submit(true)} loading={busy === 'publish'} disabled={!!busy || noCandidates}>{editing ? 'Save and publish' : 'Publish offer'}</Button>
        </>
      )}>
      {noCandidates ? (
        <Alert tone="info">No one is waiting for an offer. A candidate must be moved to <strong>Selected</strong> first, on the Applications page.</Alert>
      ) : (
        <form id="offer-form" onSubmit={(e) => e.preventDefault()} noValidate className="space-y-3">
          {serverError && <Alert tone="error">{serverError}</Alert>}
          {!editing && !application && (
            <SelectField label="Candidate" options={candidates.map((c) => ({ value: String(c.applicationId), label: `${c.studentName} · ${c.jobTitle}` }))}
              {...register('applicationId', { required: true })} />
          )}
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Package (LPA)" type="number" inputMode="decimal" step="0.01" min="0" error={errors.packageLpa?.message}
              {...register('packageLpa', { required: 'Enter the package', validate: (v) => (Number(v) > 0 && Number(v) <= 500) || 'Enter a package between 0.01 and 500 LPA' })} />
            <TextField label="Position" error={errors.designation?.message}
              {...register('designation', { required: 'Enter the position', maxLength: { value: 120, message: 'At most 120 characters' }, pattern: NO_HTML })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Joining date (optional)" type="date" min={today()} error={errors.joiningDate?.message}
              {...register('joiningDate', { validate: (v) => !v || v >= today() || 'The joining date cannot be in the past' })} />
            <TextField label="Location (optional)" error={errors.location?.message}
              {...register('location', { maxLength: { value: 150, message: 'At most 150 characters' }, pattern: NO_HTML })} />
          </div>
          <TextField label="Respond by (optional)" type="datetime-local" error={errors.validUntil?.message} hint="After this time the offer expires on its own."
            {...register('validUntil', { validate: (v) => !v || new Date(v).getTime() > Date.now() || 'Choose a time in the future' })} />
          <TextArea label="Terms and notes (optional)" rows={5} error={errors.terms?.message}
            {...register('terms', { maxLength: { value: 4000, message: 'At most 4000 characters' }, pattern: NO_HTML })} />
        </form>
      )}
    </Modal>
  )
}
