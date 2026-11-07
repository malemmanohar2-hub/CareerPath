import { Link, useParams } from 'react-router-dom'
import { Copy, Printer, ShieldAlert } from 'lucide-react'
import Logo from '../../components/Logo'
import CertificateSeal from '../../components/CertificateSeal'
import Button from '../../components/Button'
import Spinner from '../../components/Spinner'
import useCertificateLookup from '../../hooks/useCertificateLookup'
import useNoIndex from '../../hooks/useNoIndex'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { FAILURE_COPY, roleAtCompany, studiesAt, verifyPath, verifyUrl } from '../../utils/certificate'
import { formatDate } from '../../utils/files'

/** The certificate sheet itself. All colours live in styles/index.css (.cert-*) so dark mode and print never recolour it. */
export function CertificateSheet({ certificate: c, code }) {
  const url = verifyUrl(code)
  return (
    <article className="cert-paper" aria-label={`Placement certificate for ${c.studentName}`}>
      <div className="cert-frame" aria-hidden="true" />
      <div className="cert-body">
        <div className="cert-brand"><Logo /></div>
        <p className="cert-kicker">Certificate of placement</p>
        <p className="cert-lead">This is to certify that</p>
        <h1 className="cert-name">{c.studentName}</h1>
        <p className="cert-study">{studiesAt(c)}</p>
        <p className="cert-lead cert-lead-2">has been selected, and has accepted the offer, for the position of</p>
        <p className="cert-role">{roleAtCompany(c)}</p>
        <div className="cert-foot">
          <div className="cert-meta">
            <p><span>Issued on</span> {formatDate(c.issuedAt)}</p>
            <p><span>Certificate code</span> <b>{code}</b></p>
            <p><span>Verify at</span> <b className="cert-url">{url}</b></p>
          </div>
          <CertificateSeal className="cert-seal" />
          <div className="cert-sign">
            <span className="cert-line" />
            <p>Training &amp; Placement Office</p>
          </div>
        </div>
      </div>
    </article>
  )
}

/** Public, print-ready placement certificate at /certificate/:code. It shows only what the public verify endpoint returns. */
export default function Certificate() {
  const { code } = useParams()
  useNoIndex()
  useDocumentTitle('Placement certificate')
  const toast = useToast()
  const { state, certificate, retry } = useCertificateLookup(code)

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(verifyUrl(code))
      toast.success('Verification link copied.')
    } catch {
      toast.error('Could not copy the link. Copy it from the address on the certificate instead.')
    }
  }

  return (
    <div className="cert-screen min-h-screen">
      <div className="no-print mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4">
        <Link to="/" aria-label="CampusHire home"><Logo /></Link>
        {state === 'valid' && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={copyLink}><Copy className="h-4 w-4" aria-hidden /> Copy link</Button>
            <Button onClick={() => window.print()}><Printer className="h-4 w-4" aria-hidden /> Print / Save as PDF</Button>
          </div>
        )}
      </div>

      <main className="mx-auto max-w-5xl px-4 pb-10">
        {state === 'loading' && <div role="status" className="flex items-center justify-center gap-3 py-24 text-sm text-slate-500"><Spinner className="h-5 w-5 text-navy-600" /> Loading your certificate...</div>}
        {state === 'valid' && (
          <>
            <div className="cert-scroll"><CertificateSheet certificate={certificate} code={code} /></div>
            <p className="no-print mt-4 text-center text-xs text-slate-500">
              Tip: in the print window choose &ldquo;Save as PDF&rdquo;, paper size A4, landscape, and turn headers and footers off.
              Anyone can check this certificate at <Link className="font-semibold text-sky-600 hover:underline" to={verifyPath(code)}>{verifyUrl(code)}</Link>.
            </p>
          </>
        )}
        {state !== 'loading' && state !== 'valid' && (
          <div role="alert" className="card mx-auto mt-8 max-w-lg p-8 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-100 text-red-600"><ShieldAlert className="h-7 w-7" aria-hidden /></span>
            <h1 className="mt-4 text-xl font-bold">{FAILURE_COPY[state].title}</h1>
            <p className="mt-2 text-sm text-slate-600">{FAILURE_COPY[state].text}</p>
            {state !== 'invalid' && <Button className="mt-5" variant="secondary" onClick={retry}>Try again</Button>}
          </div>
        )}
      </main>
    </div>
  )
}
