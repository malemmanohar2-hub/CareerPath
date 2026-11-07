import { useEffect, useState } from 'react'
import Modal from './Modal'
import Button from './Button'

/**
 * Confirmation dialog that asks for a reason (required or optional). Used for reject / suspend actions where the
 * affected person will read the reason.
 */
export default function ReasonDialog({ open, title, message, label = 'Reason', required = true, minLength = 0, confirmLabel = 'Confirm', danger = false, busy = false, onConfirm, onClose }) {
  const [text, setText] = useState('')
  const [error, setError] = useState(null)

  useEffect(() => { if (open) { setText(''); setError(null) } }, [open])

  const submit = (e) => {
    e.preventDefault()
    const value = text.trim()
    if (required && !value) { setError('Please enter a reason.'); return }
    if (value && value.length < minLength) { setError(`Please write at least ${minLength} characters.`); return }
    if (/[<>]/.test(value)) { setError('Must not contain < or >.'); return }
    onConfirm(value)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" form="reason-form" variant={danger ? 'danger' : 'primary'} loading={busy}>{confirmLabel}</Button>
        </>
      )}
    >
      <form id="reason-form" onSubmit={submit} noValidate>
        {message && <p className="mb-3">{message}</p>}
        <label htmlFor="reason-text" className="field-label">{label}{required ? '' : ' (optional)'}</label>
        <textarea id="reason-text" rows={3} maxLength={required ? 500 : 255} value={text} onChange={(e) => setText(e.target.value)}
          aria-invalid={error ? 'true' : 'false'} className="field-input resize-y" />
        {error && <p role="alert" className="field-error">{error}</p>}
      </form>
    </Modal>
  )
}
