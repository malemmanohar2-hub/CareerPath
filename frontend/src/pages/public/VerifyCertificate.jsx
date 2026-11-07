import { Link, useParams } from 'react-router-dom'
import { BadgeCheck, Copy, ExternalLink, ShieldAlert } from 'lucide-react'
import Logo from '../../components/Logo'
import Button from '../../components/Button'
import Spinner from '../../components/Spinner'
import useCertificateLookup from '../../hooks/useCertificateLookup'
import useNoIndex from '../../hooks/useNoIndex'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { FAILURE_COPY, certificatePath, verifyUrl } from '../../utils/certificate'
import { formatDate } from '../../utils/files'

function Row({ label, children }) {
  return (
    <div className="flex flex-col gap-0.5 py-3 sm:flex-row sm:items-baseline sm:gap-4">
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500 sm:w-32 sm:shrink-0">{label}</dt>
      <dd className="min-w-0 break-words text-sm font-semibold text-navy-900">{children}</dd>
    </div>
  )
}

/** Public verification result at /verify/:code. Shows only the minimal public fields; nothing here needs a sign-in. */
export default function VerifyCertificate() {
  const { code } = useParams()
  useNoIndex()
  useDocumentTitle('Verify certificate')
  const toast = useToast()
  const { state, certificate: c, retry } = useCertificateLookup(code)

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(verifyUrl(code))
      toast.success('Link copied.')
    } catch {
      toast.error('Could not copy the link. Copy it from the address bar instead.')
    }
  }

  return (
    <div className="cert-screen flex min-h-screen flex-col items-center px-4 py-8">
      <Link to="/" aria-label="CampusHire home" className="mb-8"><Logo /></Link>
      <main className="w-full max-w-lg">
        {state === 'loading' && (
          <div role="status" className="card flex items-center justify-center gap-3 p-10 text-sm text-slate-500"><Spinner className="h-5 w-5 text-navy-600" /> Checking this certificate...</div>
        )}

        {state === 'valid' && (
          <section className="card animate-pop-in overflow-hidden" aria-labelledby="valid-h">
            <div className="flex items-center gap-3 border-b border-emerald-200 bg-emerald-50 px-6 py-5">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-600"><BadgeCheck className="h-7 w-7" aria-hidden /></span>
              <div>
                <h1 id="valid-h" className="text-lg font-bold text-emerald-800">Valid certificate</h1>
                <p className="text-sm text-emerald-700">Issued through CampusHire and still in good standing.</p>
              </div>
            </div>
            <dl className="divide-y divide-slate-100 px-6">
              <Row label="Student">{c.studentName}</Row>
              <Row label="College">{c.college}</Row>
              <Row label="Department">{c.department}</Row>
              <Row label="Company">{c.company}</Row>
              <Row label="Role">{c.role}</Row>
              <Row label="Issued on">{formatDate(c.issuedAt)}</Row>
              <Row label="Code"><span className="font-mono text-xs">{code}</span></Row>
            </dl>
            <div className="flex flex-wrap gap-2 px-6 pb-6 pt-2">
              <Link to={certificatePath(code)} className="btn btn-primary"><ExternalLink className="h-4 w-4" aria-hidden /> View certificate</Link>
              <Button variant="secondary" onClick={copyLink}><Copy className="h-4 w-4" aria-hidden /> Copy link</Button>
            </div>
          </section>
        )}

        {state !== 'loading' && state !== 'valid' && (
          <section role="alert" className="card animate-pop-in overflow-hidden" aria-labelledby="invalid-h">
            <div className="flex items-center gap-3 border-b border-red-200 bg-red-50 px-6 py-5">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-red-100 text-red-600"><ShieldAlert className="h-7 w-7" aria-hidden /></span>
              <h1 id="invalid-h" className="text-lg font-bold text-red-800">{FAILURE_COPY[state].title}</h1>
            </div>
            <div className="px-6 py-5">
              <p className="text-sm text-slate-600">{FAILURE_COPY[state].text}</p>
              {state !== 'invalid' && <Button className="mt-4" variant="secondary" onClick={retry}>Try again</Button>}
            </div>
          </section>
        )}
        <p className="mt-6 text-center text-xs text-slate-500">CampusHire only shows the name, college, department, company, role and issue date. Salary, contact details and other personal data are never part of a certificate check.</p>
      </main>
    </div>
  )
}
