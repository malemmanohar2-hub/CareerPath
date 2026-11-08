import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Award, CalendarDays, CheckCircle2, Clock, Copy, Download, ExternalLink, Handshake, Hourglass, MapPin, Scale, Wallet, XCircle } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatCard from '../../components/StatCard'
import LoadState from '../../components/LoadState'
import EmptyState from '../../components/EmptyState'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import Avatar from '../../components/Avatar'
import Confetti from '../../components/Confetti'
import OfferComparison from '../../components/OfferComparison'
import { ConfirmDialog } from '../../components/Modal'
import { useAuth } from '../../context/AuthContext'
import { MIN_COMPARE, openOffers } from '../../utils/offerCompare'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { offerService } from '../../services/offerService'
import { certificateService } from '../../services/certificateService'
import { parseApiError } from '../../services/api'
import { OFFER_STATUS, lookup } from '../../utils/status'
import { formatDate, saveBlob } from '../../utils/files'
import { formatPackage, offerTimeLeft } from '../../utils/dates'
import { certificatePath, verifyUrl } from '../../utils/certificate'

const COPY = {
  accept: { title: 'Accept this offer?', confirm: 'Accept offer', danger: false,
    message: 'You will be marked as placed and the company will be told. This is final, so make sure this is the offer you want.' },
  decline: { title: 'Decline this offer?', confirm: 'Decline offer', danger: true,
    message: 'The company will be told you declined. This is final and cannot be undone.' },
}

function Fact({ icon: Icon, label, children }) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500"><Icon className="h-4 w-4" aria-hidden="true" /></span>
      <div><dt className="text-xs text-slate-500">{label}</dt><dd className="text-sm font-semibold text-navy-900">{children}</dd></div>
    </div>
  )
}

const VIEWS = {
  waiting: (o) => o.status === 'PUBLISHED' && o.allowedActions?.length > 0,
  accepted: (o) => o.status === 'ACCEPTED',
  closed: (o) => ['DECLINED', 'EXPIRED', 'WITHDRAWN'].includes(o.status),
}

/** The placement certificates the student already has, each one openable and shareable. Nothing is shown when there are none or the list cannot load. */
function MyCertificates({ certificates }) {
  const toast = useToast()
  const copy = async (c) => {
    try { await navigator.clipboard.writeText(c.verifyUrl || verifyUrl(c.code)); toast.success('Verification link copied.') } catch { toast.error('Could not copy the link.') }
  }
  if (!Array.isArray(certificates) || certificates.length === 0) return null
  return (
    <section className="mb-6" aria-labelledby="certs-h">
      <h2 id="certs-h" className="mb-3 flex items-center gap-2 text-base font-semibold"><Award className="h-4 w-4 text-amber-500" aria-hidden /> My certificates</h2>
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {certificates.map((c) => (
          <li key={c.code} className="card flex flex-wrap items-center gap-3 p-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-100 to-amber-50 text-amber-600"><Award className="h-5 w-5" aria-hidden /></span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-navy-900">{c.role} at {c.company}</p>
              <p className="text-xs text-slate-500">Issued {formatDate(c.issuedAt)} &middot; code {c.code}</p>
            </div>
            <div className="flex gap-1.5">
              <Link to={certificatePath(c.code)} className="btn btn-secondary !px-3 !py-1.5" aria-label={`Open the certificate for ${c.company}`}><ExternalLink className="h-4 w-4" aria-hidden /> Open</Link>
              <Button variant="ghost" className="!px-3 !py-1.5" onClick={() => copy(c)} aria-label={`Copy the verification link for ${c.company}`}><Copy className="h-4 w-4" aria-hidden /></Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default function StudentOffers() {
  useDocumentTitle('My offers')
  const toast = useToast()
  const navigate = useNavigate()
  const { data, loading, error, reload } = useAsync(offerService.studentList)
  const certs = useAsync(() => certificateService.mine()) // an extra: no list is shown if it fails
  const [certBusy, setCertBusy] = useState(null) // id of the offer whose certificate is being created
  const [pending, setPending] = useState(null) // { offer, kind: 'accept' | 'decline' }
  const [busy, setBusy] = useState(false)
  const [fileError, setFileError] = useState(null)
  const [view, setView] = useState('all') // set by clicking a summary card
  const [celebrate, setCelebrate] = useState(false)
  const { user } = useAuth()
  const [comparing, setComparing] = useState(false)
  const compareButton = useRef(null)
  const comparable = openOffers(data) // published and not past their deadline
  const canCompare = comparable.length >= MIN_COMPARE
  useEffect(() => { if (comparing && !canCompare) setComparing(false) }, [comparing, canCompare])
  const closeCompare = () => { setComparing(false); compareButton.current?.focus() }

  const answer = async () => {
    setBusy(true)
    try {
      await offerService.respond(pending.offer.id, pending.kind === 'accept')
      toast.success(pending.kind === 'accept' ? 'Congratulations! You accepted the offer.' : 'You declined the offer.')
      if (pending.kind === 'accept') setCelebrate(true)
    } catch (e) {
      toast.error(parseApiError(e).message)
    } finally {
      setBusy(false)
      setPending(null)
      reload()
    }
  }

  const download = async (o) => {
    setFileError(null)
    try { saveBlob(await offerService.studentSummary(o.id), `offer-${o.companyName.replace(/\s+/g, '-')}.pdf`) } catch (e) { setFileError(parseApiError(e).message) }
  }

  const openCertificate = async (o) => {
    setCertBusy(o.id)
    try {
      const cert = await certificateService.create(o.id) // creates the credential, or returns the one that exists
      if (!cert?.code) throw new Error('no code')
      navigate(certificatePath(cert.code))
    } catch (e) {
      toast.error(e?.response ? parseApiError(e).message : 'Could not prepare your certificate. Please try again.')
      setCertBusy(null)
    }
  }

  const copy = pending && COPY[pending.kind]
  const pick = (v) => setView((cur) => (cur === v ? 'all' : v))
  const shown = view === 'all' ? data : data?.filter(VIEWS[view])
  const open = data?.some((o) => o.allowedActions.length > 0)
  const stats = Array.isArray(data) && data.length > 0 ? {
    total: data.length,
    waiting: data.filter(VIEWS.waiting).length,
    accepted: data.filter(VIEWS.accepted).length,
    closed: data.filter(VIEWS.closed).length,
  } : null

  return (
    <>
      <PageHeader title="My offers" subtitle="Offers from companies appear here. Read the terms carefully before you answer."
        actions={canCompare && (
          <button ref={compareButton} type="button" className="btn btn-primary" aria-expanded={comparing} aria-controls="offer-compare" onClick={() => (comparing ? closeCompare() : setComparing(true))}>
            <Scale className="h-4 w-4" aria-hidden="true" />{comparing ? 'Hide comparison' : 'Compare offers'}
          </button>
        )} />
      {stats && (
        <section aria-label="Offer summary" className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard icon={Handshake} label="Offers received" value={stats.total} tone="blue" onClick={() => setView('all')} />
          <StatCard icon={Hourglass} label="Waiting for your answer" value={stats.waiting} tone="amber" onClick={() => pick('waiting')} active={view === 'waiting'} />
          <StatCard icon={CheckCircle2} label="Accepted" value={stats.accepted} tone="green" onClick={() => pick('accepted')} active={view === 'accepted'} />
          <StatCard icon={XCircle} label="Declined, expired or withdrawn" value={stats.closed} tone="rose" onClick={() => pick('closed')} active={view === 'closed'} />
        </section>
      )}
      <MyCertificates certificates={certs.data} />
      <LoadState loading={loading} error={error} onRetry={reload}>
        {fileError && <Alert tone="error" className="mb-4">{fileError}</Alert>}
        {open && <Alert tone="info" className="mb-4">You have an offer waiting for your answer. Accepting marks you as placed.</Alert>}
        {comparing && canCompare && (
          <OfferComparison key={user?.id ?? user?.email ?? 'me'} offers={comparable} userId={user?.id ?? user?.email} onClose={closeCompare}
            onAnswer={(offer, kind) => setPending({ offer, kind })} />
        )}
        {comparable.length === 1 && (
          <p className="card mb-4 flex items-start gap-2.5 p-4 text-sm text-slate-600" data-testid="compare-teaser">
            <Scale className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" aria-hidden="true" />
            <span>You have one open offer. When a second one arrives, a <strong>Compare offers</strong> button appears here to line them up side by side and weigh what matters to you.</span>
          </p>
        )}
        {data?.length === 0 ? (
          <EmptyState icon={Handshake} title="No offers yet" description="When a company selects you and makes an offer, it will show up here and you will get a notification. Once you have two or more open offers, you can compare them side by side."
            action={<Link to="/student/applications" className="btn btn-primary">See my applications</Link>} />
        ) : (
          <div className="space-y-5">
            {shown?.length === 0 && <p className="card p-6 text-center text-sm text-slate-500">No offers in this group. Click the card again to see everything.</p>}
            {shown?.map((o) => {
              const s = lookup(OFFER_STATUS, o.status)
              const left = o.status === 'PUBLISHED' && o.validUntil ? offerTimeLeft(o.validUntil) : null
              const expired = left === 'Expired'
              return (
                <article key={o.id} className="card card-hover p-6" aria-label={`Offer from ${o.companyName}`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5">
                      <Avatar name={o.companyName} size="lg" />
                      <div>
                        <h2 className="text-lg font-semibold text-navy-900">{o.designation}</h2>
                        <p className="text-sm text-slate-500">{o.companyName} &middot; {o.jobTitle}</p>
                      </div>
                    </div>
                    <Badge tone={expired ? 'warning' : s.tone}>{expired ? 'Expired' : s.label}</Badge>
                  </div>

                  <dl className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <Fact icon={Wallet} label="Package">{formatPackage(o.packageLpa)}</Fact>
                    <Fact icon={CalendarDays} label="Joining date">{o.joiningDate ? formatDate(o.joiningDate) : 'To be confirmed'}</Fact>
                    <Fact icon={MapPin} label="Location">{o.location || 'To be confirmed'}</Fact>
                    <Fact icon={Clock} label="Respond by">{o.validUntil ? <>{formatDate(o.validUntil)}{left && <span className={`ml-1.5 text-xs font-medium ${expired ? 'text-red-600' : 'text-amber-600'}`}>({left})</span>}</> : 'No deadline'}</Fact>
                  </dl>

                  {o.terms && (
                    <div className="mt-5 rounded-xl bg-slate-50 p-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Terms and notes</h3>
                      <p className="mt-1.5 whitespace-pre-line text-sm text-slate-700">{o.terms}</p>
                    </div>
                  )}

                  {o.status === 'ACCEPTED' && <Alert tone="success" className="mt-5">You accepted this offer on {formatDate(o.respondedAt)}. You are marked as placed.</Alert>}
                  {o.status === 'DECLINED' && <p className="mt-5 text-sm text-slate-500">You declined this offer on {formatDate(o.respondedAt)}.</p>}
                  {o.status === 'WITHDRAWN' && <Alert tone="warning" className="mt-5">The company has withdrawn this offer. Contact the placement office if you have questions.</Alert>}
                  {(o.status === 'EXPIRED' || expired) && <Alert tone="warning" className="mt-5">This offer was not answered in time. Contact the company if you are still interested.</Alert>}

                  <div className="mt-5 flex flex-wrap items-center gap-2">
                    {o.allowedActions.includes('ACCEPT') && <Button onClick={() => setPending({ offer: o, kind: 'accept' })}>Accept offer</Button>}
                    {o.allowedActions.includes('DECLINE') && <Button variant="secondary" className="!text-red-600" onClick={() => setPending({ offer: o, kind: 'decline' })}>Decline</Button>}
                    {o.status === 'ACCEPTED' && (
                      <Button variant="secondary" loading={certBusy === o.id} onClick={() => openCertificate(o)} aria-label={`Placement certificate for ${o.companyName}`}><Award className="h-4 w-4" aria-hidden="true" />Placement certificate</Button>
                    )}
                    <Button variant="ghost" onClick={() => download(o)} aria-label={`Download a summary of the offer from ${o.companyName}`}><Download className="h-4 w-4" aria-hidden="true" />Download summary</Button>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </LoadState>
      {celebrate && <Confetti onDone={() => setCelebrate(false)} />}
      <ConfirmDialog open={!!pending} danger={copy?.danger} title={copy?.title} confirmLabel={copy?.confirm} loading={busy}
        message={pending && `${pending.offer.designation} at ${pending.offer.companyName}, ${formatPackage(pending.offer.packageLpa)}. ${copy.message}`}
        onConfirm={answer} onClose={() => setPending(null)} />
    </>
  )
}
