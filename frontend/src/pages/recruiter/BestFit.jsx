import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Info, Send, ShieldCheck, Sparkles, UserSearch } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import Alert from '../../components/Alert'
import Button from '../../components/Button'
import EmptyState from '../../components/EmptyState'
import Switch from '../../components/Switch'
import { CardSkeleton } from '../../components/Skeleton'
import BestFitCard from '../../components/bestfit/BestFitCard'
import BulkInviteDialog from '../../components/bestfit/BulkInviteDialog'
import InviteDialog from '../../components/bestfit/InviteDialog'
import { ProfileModal } from './CandidateSearch'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { bestFitService } from '../../services/bestFitService'
import { parseApiError } from '../../services/api'
import { BULK_CHOICES, filterItems, MIN_SCORE_OPTIONS, pickTop } from '../../utils/bestFit'

/** The server answers 409 when the job is not published (or its deadline passed): that is a state of the page, not a failure. */
function load(jobId) {
  return bestFitService.get(jobId, { limit: 50 }).catch((e) => {
    const p = parseApiError(e)
    if (p.status === 409) return { closed: true, message: p.message }
    throw e
  })
}

function HowItWorks() {
  return (
    <section className="card mb-5 grid gap-4 p-5 md:grid-cols-2" aria-label="How the score works">
      <div>
        <h2 className="flex items-center gap-2 text-base font-semibold"><Sparkles className="h-4 w-4 text-sky-600" aria-hidden />How the score works</h2>
        <p className="mt-2 text-sm text-slate-600">
          Each student gets a score out of 100: <strong>70</strong> points for the required skills they have, <strong>20</strong> for the preferred skills
          and <strong>10</strong> for being eligible for this job. It is the same score the student sees on the job page. It is a guide for who to look at first,
          not a decision.
        </p>
      </div>
      <div>
        <h2 className="flex items-center gap-2 text-base font-semibold"><ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden />Privacy</h2>
        <p className="mt-2 text-sm text-slate-600">
          Only verified students who allow companies to find them are ranked. No email, phone or resume is shown: invite a student and they decide whether to apply.
          Each time you open this page it is recorded in the audit log.
        </p>
      </div>
    </section>
  )
}

function BestFitPage({ jobId }) {
  const state = useAsync(() => load(jobId))
  const [minScore, setMinScore] = useState(0)
  const [hideIneligible, setHideIneligible] = useState(false)
  const [topN, setTopN] = useState(3)
  const [viewing, setViewing] = useState(null)
  const [inviting, setInviting] = useState(null)
  const [bulk, setBulk] = useState(null) // the people the bulk dialog will invite
  const [flipped, setFlipped] = useState({}) // profileId -> { alreadyInvited?, alreadyApplied? } after an invitation, without reloading

  const result = state.data
  useDocumentTitle(result?.jobTitle ? `Best fit · ${result.jobTitle}` : 'Best-fit candidates')

  const items = useMemo(
    () => (result?.items || []).map((i) => (flipped[i.profileId] ? { ...i, ...flipped[i.profileId] } : i)),
    [result, flipped],
  )
  const shown = useMemo(() => filterItems(items, { minScore, hideIneligible }), [items, minScore, hideIneligible])
  const picked = useMemo(() => pickTop(shown, topN), [shown, topN])

  const markDone = (item, kind) => setFlipped((f) => ({ ...f, [item.profileId]: kind === 'applied' ? { alreadyApplied: true } : { alreadyInvited: true } }))
  const jobTitle = result?.jobTitle || 'this role'

  const toolbar = (
    <section className="card mb-5 flex flex-wrap items-end gap-x-6 gap-y-4 p-4 sm:p-5" aria-label="Filters">
      <div>
        <label htmlFor="bf-min" className="field-label">Minimum score</label>
        <select id="bf-min" className="field-input" value={minScore} onChange={(e) => setMinScore(Number(e.target.value))}>
          {MIN_SCORE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
      <div className="flex items-center gap-3 pb-1">
        <Switch id="bf-hide" checked={hideIneligible} onChange={setHideIneligible} labelledBy="bf-hide-label" />
        <span id="bf-hide-label" className="text-sm font-medium text-slate-700">Hide students who are not eligible</span>
      </div>
      <div className="ml-auto flex flex-wrap items-end gap-2">
        <div>
          <label htmlFor="bf-top" className="field-label">Invite the top</label>
          <select id="bf-top" className="field-input" value={topN} onChange={(e) => setTopN(Number(e.target.value))}>
            {BULK_CHOICES.map((n) => <option key={n} value={n}>{n} students</option>)}
          </select>
        </div>
        <Button onClick={() => setBulk(picked)} disabled={picked.length === 0}
          aria-label={`Invite top ${topN} students`}><Send className="h-4 w-4" aria-hidden />Invite top {topN}</Button>
      </div>
    </section>
  )

  let body
  if (state.loading) {
    body = <div role="status" aria-label="Loading best-fit candidates" className="space-y-4"><CardSkeleton lines={4} /><CardSkeleton lines={4} /><CardSkeleton lines={4} /></div>
  } else if (state.error) {
    body = (
      <Alert tone="error" title="Best-fit candidates are not available">
        <p>{state.error}</p>
        <Button variant="secondary" className="mt-3 !py-1.5" onClick={state.reload}>Try again</Button>
      </Alert>
    )
  } else if (result?.closed) {
    body = (
      <EmptyState icon={Info} title="This job is not open for invitations"
        description={`${result.message} Publish the job (or reopen it with a later deadline), then come back.`}
        action={<Link to="/recruiter/jobs" className="btn btn-primary">Back to Manage jobs</Link>} />
    )
  } else if (result && result.items.length === 0) {
    body = (
      <>
        <EmptyState icon={UserSearch} title="No searchable students yet"
          description="There are no verified students who allow companies to find them right now. Check back after more students verify their enrolment." />
      </>
    )
  } else if (result) {
    body = (
      <>
        {toolbar}
        <p className="mb-3 text-sm text-slate-500" role="status">
          Showing {shown.length} of {items.length} ranked {items.length === 1 ? 'student' : 'students'}
          {result.scanned > items.length ? ` · ${result.scanned} searchable students looked at` : ''}
        </p>
        {shown.length === 0 ? (
          <EmptyState icon={UserSearch} title="No one matches these filters"
            description="Try lowering the minimum score or showing students who are not eligible."
            action={<Button variant="secondary" onClick={() => { setMinScore(0); setHideIneligible(false) }}>Reset filters</Button>} />
        ) : (
          <ol className="space-y-4" aria-label="Ranked candidates">
            {shown.map((i) => <li key={i.profileId}><BestFitCard item={i} rank={items.indexOf(i) + 1} onView={setViewing} onInvite={setInviting} /></li>)}
          </ol>
        )}
      </>
    )
  }

  return (
    <>
      <Link to="/recruiter/jobs" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-sky-600 hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden />Manage jobs</Link>
      <PageHeader title="Best-fit candidates" subtitle={result?.jobTitle ? `Students who fit "${result.jobTitle}" best, ranked.` : 'Students who fit this job best, ranked.'} />
      <HowItWorks />
      {body}

      {viewing && <ProfileModal candidate={viewing} onClose={() => setViewing(null)} onInvite={(c) => { setViewing(null); setInviting(items.find((i) => i.profileId === c.profileId) || c) }} />}
      {inviting && <InviteDialog item={inviting} jobId={jobId} jobTitle={jobTitle} onClose={() => setInviting(null)} onDone={markDone} />}
      {bulk && <BulkInviteDialog people={bulk} jobId={jobId} jobTitle={jobTitle} onClose={() => setBulk(null)} onSent={markDone} />}
    </>
  )
}

export default function BestFit() {
  const { id } = useParams()
  return <BestFitPage key={id} jobId={id} />
}
