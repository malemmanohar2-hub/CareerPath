import { useEffect, useState } from 'react'
import Modal from './Modal'
import Button from './Button'
import Alert from './Alert'
import { Skeleton } from './Skeleton'
import { useToast } from '../context/ToastContext'
import { reviewService } from '../services/reviewService'
import { parseApiError } from '../services/api'

const DEFAULTS = { RELEVANT_SKILLS: 40, PROJECT_RELEVANCE: 25, INTERNSHIP_EXPERIENCE: 15, ASSESSMENT_PERFORMANCE: 0, RESUME_COMPLETENESS: 20 }

/** Per-job weights for the match score. They must add up to exactly 100; the live total shows how far off you are. */
export default function CriteriaModal({ jobId, jobTitle, onClose, onSaved }) {
  const toast = useToast()
  const [criteria, setCriteria] = useState(null)
  const [weights, setWeights] = useState({})
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    reviewService.criteria(jobId).then((c) => {
      if (!live) return
      setCriteria(c.criteria)
      setWeights(Object.fromEntries(c.criteria.map((x) => [x.code, String(x.weight)])))
    }).catch((err) => live && setError(parseApiError(err).message))
    return () => { live = false }
  }, [jobId])

  const total = Object.values(weights).reduce((sum, v) => sum + (Number.isFinite(Number(v)) && v !== '' ? Number(v) : 0), 0)
  const valid = criteria && total === 100 && Object.values(weights).every((v) => v !== '' && Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 100)

  const save = async (e) => {
    e.preventDefault()
    if (!valid) return
    setBusy(true)
    setError(null)
    try {
      await reviewService.saveCriteria(jobId, Object.fromEntries(Object.entries(weights).map(([k, v]) => [k, Number(v)])))
      toast.success('Scoring criteria saved.')
      onSaved?.()
      onClose()
    } catch (err) {
      setError(parseApiError(err).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={`Scoring criteria · ${jobTitle}`}
      footer={(<><Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button><Button type="submit" form="criteria-form" disabled={!valid} loading={busy}>Save criteria</Button></>)}>
      <form id="criteria-form" onSubmit={save} noValidate className="space-y-4">
        <p className="text-sm text-slate-500">Decide how much each factor counts towards the match score. Use 0 to ignore a factor. The weights must add up to 100.</p>
        {error && <Alert tone="error">{error}</Alert>}
        {!criteria && !error && <Skeleton className="h-40 w-full" />}
        {criteria && (
          <>
            <div className="space-y-3">
              {criteria.map((c) => (
                <div key={c.code} className="flex items-center justify-between gap-3">
                  <label htmlFor={`w-${c.code}`} className="text-sm">
                    <span className="font-medium text-navy-900">{c.label}</span>
                    {!c.autoScored && <span className="block text-xs text-slate-500">You enter this score yourself</span>}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input id={`w-${c.code}`} type="number" inputMode="numeric" min={0} max={100} className="field-input !w-20 text-right" value={weights[c.code] ?? ''}
                      onChange={(e) => setWeights((w) => ({ ...w, [c.code]: e.target.value }))} />
                    <span className="text-sm text-slate-500" aria-hidden="true">%</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5">
              <p role="status" className={`text-sm font-semibold ${total === 100 ? 'text-emerald-700' : 'text-amber-700'}`}>
                Total: {total}%{total === 100 ? '' : total > 100 ? ` (${total - 100} too much)` : ` (${100 - total} to go)`}
              </p>
              <Button variant="ghost" className="!py-1 text-xs" onClick={() => setWeights(Object.fromEntries(Object.entries(DEFAULTS).map(([k, v]) => [k, String(v)])))}>Use defaults</Button>
            </div>
            {criteria.length > 0 && <p className="text-xs text-slate-500">Your own scores on individual candidates are kept when you change the weights.</p>}
          </>
        )}
      </form>
    </Modal>
  )
}
