import { useEffect, useState } from 'react'
import Modal from './Modal'
import Button from './Button'
import Alert from './Alert'
import { parseApiError } from '../services/api'

/** A recruiter's own score for one criterion. A reason is required, so the next reviewer can see why it differs. */
export default function ScoreOverrideModal({ line, onClose, onSave }) {
  const [score, setScore] = useState('')
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (line) {
      setScore(String(line.manualScore ?? line.autoScore ?? ''))
      setReason(line.manualReason || '')
      setErrors({})
      setServerError(null)
    }
  }, [line])

  if (!line) return null

  const submit = async (e) => {
    e.preventDefault()
    const next = {}
    const n = Number(score)
    if (score === '' || !Number.isInteger(n) || n < 0 || n > 100) next.score = 'Enter a whole number from 0 to 100'
    const r = reason.trim()
    if (r.length < 5) next.reason = 'Please explain the score in at least 5 characters'
    else if (/[<>]/.test(r)) next.reason = 'Must not contain < or >'
    setErrors(next)
    if (Object.keys(next).length) return
    setBusy(true)
    setServerError(null)
    try {
      await onSave(line.code, n, r)
      onClose()
    } catch (err) {
      setServerError(parseApiError(err).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={`Your score · ${line.label}`}
      footer={(<><Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button><Button type="submit" form="score-form" loading={busy}>Save score</Button></>)}>
      <form id="score-form" onSubmit={submit} noValidate className="space-y-3">
        {line.autoScore != null && <p className="text-sm text-slate-500">Automatic score: <strong>{line.autoScore}</strong>. {line.autoReason}</p>}
        {serverError && <Alert tone="error">{serverError}</Alert>}
        <div>
          <label htmlFor="score-value" className="field-label">Score (0 to 100)</label>
          <input id="score-value" type="number" inputMode="numeric" min={0} max={100} className="field-input" value={score}
            onChange={(e) => setScore(e.target.value)} aria-invalid={errors.score ? 'true' : 'false'} />
          {errors.score && <p role="alert" className="field-error">{errors.score}</p>}
        </div>
        <div>
          <label htmlFor="score-reason" className="field-label">Why this score?</label>
          <textarea id="score-reason" rows={3} maxLength={500} className="field-input resize-y" value={reason}
            onChange={(e) => setReason(e.target.value)} aria-invalid={errors.reason ? 'true' : 'false'} />
          {errors.reason && <p role="alert" className="field-error">{errors.reason}</p>}
        </div>
        <p className="text-xs text-slate-500">Scores are advisory. They never move a candidate to another stage by themselves.</p>
      </form>
    </Modal>
  )
}
