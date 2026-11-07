import { useState } from 'react'
import Modal from './Modal'
import Button from './Button'
import { useToast } from '../context/ToastContext'
import { applicantService } from '../services/interviewService'
import { parseApiError } from '../services/api'
import { APPLICATION_STATUS, lookup } from '../utils/status'

/**
 * Moves one application to its next stage. Rejecting needs feedback, which the student will see.
 * row: { applicationId, studentName, jobTitle, status, allowedActions }
 */
export default function StatusModal({ row, onClose, onSaved }) {
  const toast = useToast()
  const [target, setTarget] = useState(row?.allowedActions?.[0] || '')
  const [remarks, setRemarks] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (target === 'REJECTED' && !remarks.trim()) { setError('Please give feedback. The student will see it.'); return }
    if (/[<>]/.test(remarks)) { setError('Must not contain < or >.'); return }
    setBusy(true)
    try {
      await applicantService.changeStatus(row.applicationId, target, remarks.trim())
      toast.success(`${row.studentName} moved to ${lookup(APPLICATION_STATUS, target).label}.`)
      onSaved()
      onClose()
    } catch (err) {
      setError(parseApiError(err).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={`Update status · ${row.studentName}`}
      footer={(<><Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button><Button type="submit" form="status-form" variant={target === 'REJECTED' ? 'danger' : 'primary'} loading={busy}>Update</Button></>)}>
      <form id="status-form" onSubmit={submit} noValidate className="space-y-3">
        <p>{row.jobTitle} &middot; currently <strong>{lookup(APPLICATION_STATUS, row.status).label}</strong></p>
        <div>
          <label htmlFor="move-to" className="field-label">Move to</label>
          <select id="move-to" className="field-input" value={target} onChange={(e) => { setTarget(e.target.value); setError(null) }}>
            {row.allowedActions.map((s) => <option key={s} value={s}>{lookup(APPLICATION_STATUS, s).label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="move-remarks" className="field-label">Feedback{target === 'REJECTED' ? '' : ' (optional)'}</label>
          <textarea id="move-remarks" rows={3} maxLength={500} className="field-input resize-y" value={remarks} onChange={(e) => setRemarks(e.target.value)} aria-invalid={error ? 'true' : 'false'} />
          {error && <p role="alert" className="field-error">{error}</p>}
        </div>
      </form>
    </Modal>
  )
}
