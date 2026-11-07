import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, CheckCircle2, X } from 'lucide-react'
import Badge from './Badge'
import Button from './Button'
import DocumentList from './DocumentList'
import LoadState from './LoadState'
import { adminService } from '../services/adminService'
import { parseApiError } from '../services/api'
import { COMPANY_STATUS, domainMatchesWebsite, lookup } from '../utils/status'

/**
 * Full-screen-ish review panel for one company. `actions` decides which decisions the reviewer may take, e.g.
 * [{ key: 'APPROVE', label: 'Approve', variant: 'primary' }, { key: 'REJECT', label: 'Reject', variant: 'danger', needsReason: true }].
 * `onDecide(actionKey, remarks)` performs the API call; it should throw on failure so the error is shown here.
 */
export default function CompanyReviewModal({ company, recruiter, actions, onDecide, onClose }) {
  const [documents, setDocuments] = useState(null)
  const [error, setError] = useState(null)
  const [pending, setPending] = useState(null) // action awaiting a reason
  const [remarks, setRemarks] = useState('')
  const [remarkError, setRemarkError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState(null)

  useEffect(() => {
    let alive = true
    adminService.documents(company.id).then((d) => alive && setDocuments(d)).catch((e) => alive && setError(parseApiError(e).message))
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => { alive = false; document.removeEventListener('keydown', onKey) }
  }, [company.id, onClose])

  const status = lookup(COMPANY_STATUS, company.status)
  const domain = recruiter?.email ? recruiter.email.split('@')[1] : company.emailDomain
  const matches = domainMatchesWebsite(domain, company.website)

  const choose = (action) => {
    setFailure(null)
    setRemarkError(null)
    if (action.needsReason) { setPending(action); setRemarks(''); return }
    submit(action, '')
  }

  const submit = async (action, text) => {
    const value = text.trim()
    if (action.needsReason && !value) { setRemarkError('Please enter a reason. The recruiter will see it.'); return }
    if (/[<>]/.test(value)) { setRemarkError('Must not contain < or >.'); return }
    setBusy(true)
    try {
      await onDecide(action.key, value)
    } catch (e) {
      setFailure(parseApiError(e).message)
      setBusy(false)
    }
  }

  // Portal: page content is transformed by its entrance animation, which would otherwise trap this overlay inside the page.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-navy-950/50" onClick={onClose} aria-hidden />
      <div role="dialog" aria-modal="true" aria-label={`Review ${company.name}`} className="card relative max-h-[92vh] w-full max-w-3xl overflow-y-auto p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold">{company.name}</h2>
            <div className="mt-1"><Badge tone={status.tone}>{status.label}</Badge></div>
          </div>
          <button onClick={onClose} aria-label="Close review" className="text-slate-500 hover:text-slate-800"><X className="h-5 w-5" /></button>
        </div>

        <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
          <div><dt className="text-xs text-slate-500">Website</dt><dd className="font-medium">
            {company.website ? <a href={company.website} target="_blank" rel="noopener noreferrer" className="text-sky-600 hover:underline">{company.website}</a> : '-'}</dd></div>
          <div><dt className="text-xs text-slate-500">Registered e-mail domain</dt><dd className="font-medium">{company.emailDomain || domain || '-'}</dd></div>
          {recruiter && (
            <>
              <div><dt className="text-xs text-slate-500">Recruiter</dt><dd className="font-medium">{recruiter.fullName} &middot; {recruiter.designation}</dd></div>
              <div><dt className="text-xs text-slate-500">Recruiter e-mail</dt><dd className="font-medium">{recruiter.email}{' '}
                <Badge tone={recruiter.emailVerified ? 'success' : 'warning'}>{recruiter.emailVerified ? 'verified' : 'not verified'}</Badge></dd></div>
            </>
          )}
          {company.reviewRemarks && <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Last review note</dt><dd>{company.reviewRemarks}</dd></div>}
        </dl>

        <div className={`mt-5 flex items-start gap-2 rounded-xl border p-3 text-sm ${matches ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
          {matches ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
          <p>{matches ? 'The e-mail domain matches the company website.' : 'The e-mail domain does not obviously match the company website. Check the documents carefully.'}</p>
        </div>

        <h3 className="mt-6 text-sm font-semibold">Verification documents</h3>
        <div className="mt-2">
          <LoadState loading={!documents && !error} error={error}>
            {documents && <DocumentList documents={documents} loadBlob={(id, inline) => adminService.documentBlob(company.id, id, inline)} />}
          </LoadState>
        </div>

        {failure && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{failure}</p>}

        {pending ? (
          <form className="mt-6" onSubmit={(e) => { e.preventDefault(); submit(pending, remarks) }} noValidate>
            <label htmlFor="review-remarks" className="field-label">Reason for "{pending.label}"</label>
            <textarea id="review-remarks" rows={3} maxLength={500} value={remarks} onChange={(e) => setRemarks(e.target.value)} className="field-input resize-y" aria-invalid={remarkError ? 'true' : 'false'} />
            {remarkError && <p role="alert" className="field-error">{remarkError}</p>}
            <div className="mt-3 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setPending(null)} disabled={busy}>Back</Button>
              <Button type="submit" variant={pending.variant} loading={busy}>Confirm {pending.label.toLowerCase()}</Button>
            </div>
          </form>
        ) : (
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={onClose} disabled={busy}>Close</Button>
            {actions.map((a) => <Button key={a.key} variant={a.variant} loading={busy && !a.needsReason} onClick={() => choose(a)}>{a.label}</Button>)}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
