import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Award, CalendarClock, ClipboardList, Columns3, List, ListChecks, Scale, SlidersHorizontal } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatCard from '../../components/StatCard'
import DataTable from '../../components/DataTable'
import FilterBar from '../../components/FilterBar'
import EmptyState from '../../components/EmptyState'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import Avatar from '../../components/Avatar'
import ScoreBar from '../../components/ScoreBar'
import { TableSkeleton } from '../../components/Skeleton'
import StatusModal from '../../components/StatusModal'
import CriteriaModal from '../../components/CriteriaModal'
import ReasonDialog from '../../components/ReasonDialog'
import InterviewFormModal from '../../components/InterviewFormModal'
import PipelineBoard from '../../components/PipelineBoard'
import useAsync from '../../hooks/useAsync'
import useDebounce from '../../hooks/useDebounce'
import usePagedQuery from '../../hooks/usePagedQuery'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { applicantService } from '../../services/interviewService'
import { reviewService } from '../../services/reviewService'
import { jobService } from '../../services/jobService'
import { analyticsService } from '../../services/phase9Service'
import { parseApiError } from '../../services/api'
import { APPLICATION_STATUS, lookup } from '../../utils/status'
import { formatDate } from '../../utils/files'
import { applyOverrides, readView, saveView } from '../../utils/pipeline'

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)

const SCHEDULABLE = ['SHORTLISTED', 'ASSESSMENT', 'TECHNICAL_INTERVIEW', 'HR_INTERVIEW']
const STATUS_OPTIONS = [{ value: '', label: 'All statuses' }, ...Object.entries(APPLICATION_STATUS).map(([value, s]) => ({ value, label: s.label }))]
const SORT_OPTIONS = [{ value: '', label: 'Newest first' }, { value: 'match', label: 'Best match first' }]

export default function Applications({ initialStatus = '', title = 'Applications',
  subtitle = 'Everyone who applied to your jobs. Review candidates, shortlist in bulk and schedule interviews.' }) {
  useDocumentTitle(title)
  const toast = useToast()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState({ status: initialStatus, jobId: '', sort: '' })
  const [page, setPage] = useState(0)
  const [view, setView] = useState(readView) // 'list' | 'board', remembered between visits
  const q = useDebounce(search.trim(), 300)
  // Sorting by match only makes sense for one job, because the criteria belong to a job.
  const sort = filters.jobId ? filters.sort : ''
  const { data, loading, error, reload } = usePagedQuery(applicantService.list, { q, status: filters.status, jobId: filters.jobId, sort, page, size: view === 'board' ? 50 : 20 })
  const jobs = useAsync(() => jobService.list({ size: 100 }))
  // The cards are an extra: while loading, or if this fails, the page shows no cards and works as before.
  const stats = useAsync(() => analyticsService.recruiter()).data
  const [moving, setMoving] = useState(null)
  const [scheduling, setScheduling] = useState(null)
  const [criteriaFor, setCriteriaFor] = useState(false)
  const [selected, setSelected] = useState(new Map())
  const [rejecting, setRejecting] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkNote, setBulkNote] = useState(null)
  const [overrides, setOverrides] = useState({}) // board moves in flight: { applicationId: newStatus }
  const [boardReject, setBoardReject] = useState(null) // the row waiting for a rejection reason

  // A different set of rows means the old selection no longer makes sense.
  useEffect(() => { setSelected(new Map()) }, [q, filters.status, filters.jobId, filters.sort, page, view])

  const jobList = jobs.data?.items || []
  const jobOptions = [{ value: '', label: 'All jobs' }, ...jobList.map((j) => ({ value: String(j.id), label: j.title }))]
  const chosenJob = jobList.find((j) => String(j.id) === filters.jobId)
  const rows = data?.items || []
  const ids = [...selected.keys()]
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.applicationId))
  const someOnPage = rows.some((r) => selected.has(r.applicationId))
  const sameJob = new Set([...selected.values()].map((r) => r.jobId)).size <= 1
  const canCompare = ids.length >= 2 && ids.length <= 4 && sameJob
  const compareHint = ids.length < 2 ? 'Select at least 2 candidates' : ids.length > 4 ? 'Compare up to 4 candidates at a time' : !sameJob ? 'Candidates must be for the same job' : 'Compare side by side'

  const chooseView = (next) => { setView(next); saveView(next); setPage(0) }
  const boardRows = useMemo(() => applyOverrides(rows, overrides), [rows, overrides])

  /** Moves one card. The card jumps at once; if the server refuses it jumps back and the reason is shown. */
  const moveCard = async (row, target, remarks = '') => {
    setOverrides((o) => ({ ...o, [row.applicationId]: target }))
    try {
      await applicantService.changeStatus(row.applicationId, target, remarks)
      toast.success(`${row.studentName} moved to ${lookup(APPLICATION_STATUS, target).label}.`)
      await reload()
    } catch (err) {
      toast.error(parseApiError(err).message)
    } finally {
      setOverrides((o) => { const next = { ...o }; delete next[row.applicationId]; return next })
    }
  }
  // Rejecting always needs feedback the student will read, so that one move asks first.
  const requestMove = (row, target) => (target === 'REJECTED' ? setBoardReject(row) : moveCard(row, target))

  const showStatus = (status) => { setFilters((f) => ({ ...f, status })); setPage(0) }
  const toggle = (r) => setSelected((prev) => { const next = new Map(prev); if (next.has(r.applicationId)) next.delete(r.applicationId); else next.set(r.applicationId, r); return next })
  const toggleAll = () => setSelected((prev) => { const next = new Map(prev); if (allOnPage) rows.forEach((r) => next.delete(r.applicationId)); else rows.forEach((r) => next.set(r.applicationId, r)); return next })

  const runBulk = async (status, remarks) => {
    setBulkBusy(true)
    setBulkNote(null)
    try {
      const result = await reviewService.bulkStatus(ids, status, remarks)
      const label = lookup(APPLICATION_STATUS, status).label.toLowerCase()
      if (result.succeeded > 0) toast.success(`${result.succeeded} ${result.succeeded === 1 ? 'candidate' : 'candidates'} moved to ${label}.`)
      if (result.failed > 0) {
        const failures = result.items.filter((i) => !i.ok).map((i) => `${selected.get(i.applicationId)?.studentName || `Application ${i.applicationId}`}: ${i.message}`)
        setBulkNote(failures)
      }
      setSelected(new Map())
      setRejecting(false)
      reload()
    } catch (err) {
      toast.error(parseApiError(err).message)
    } finally {
      setBulkBusy(false)
    }
  }

  const columns = [
    { key: 'select', className: 'w-10',
      header: <input type="checkbox" aria-label="Select all candidates on this page" checked={allOnPage} onChange={toggleAll}
        ref={(el) => { if (el) el.indeterminate = someOnPage && !allOnPage }} className="h-4 w-4 rounded border-slate-300" />,
      render: (r) => <input type="checkbox" aria-label={`Select ${r.studentName}`} checked={selected.has(r.applicationId)} onChange={() => toggle(r)} className="h-4 w-4 rounded border-slate-300" /> },
    { key: 'candidate', header: 'Candidate', render: (r) => (
      <div className="flex items-center gap-3"><Avatar name={r.studentName} size="sm" rounded="full" />
        <div><Link to={`/recruiter/applications/${r.applicationId}`} className="font-medium text-navy-900 hover:underline">{r.studentName}</Link><p className="text-xs text-slate-500">{r.studentEmail}</p></div></div>) },
    ...(sort === 'match' ? [{ key: 'match', header: 'Match', render: (r) => <ScoreBar score={r.matchScore ?? null} label={`${r.studentName} match score`} compact /> }] : []),
    { key: 'job', header: 'Job', render: (r) => r.jobTitle },
    { key: 'academics', header: 'Academics', render: (r) => (<div><p>{r.department}</p><p className="text-xs text-slate-500">{r.cgpa != null ? `CGPA ${r.cgpa}` : 'CGPA n/a'}{r.graduationYear ? ` · ${r.graduationYear}` : ''}</p></div>) },
    { key: 'applied', header: 'Applied', render: (r) => (<div><p>{formatDate(r.appliedAt)}</p><p className="text-xs text-slate-500">resume v{r.resumeVersion}</p></div>) },
    { key: 'status', header: 'Status', render: (r) => { const s = lookup(APPLICATION_STATUS, r.status); return <Badge tone={s.tone}>{s.label}</Badge> } },
    { key: 'actions', header: 'Actions', render: (r) => (
      <div className="flex flex-wrap gap-1.5">
        <Link to={`/recruiter/applications/${r.applicationId}`} className="btn btn-secondary !px-3 !py-1.5" aria-label={`Review ${r.studentName}`}>Review</Link>
        {r.allowedActions.length > 0 && <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => setMoving(r)} aria-label={`Update status of ${r.studentName}`}>Update status</Button>}
        {SCHEDULABLE.includes(r.status) && <Button className="!px-3 !py-1.5" onClick={() => setScheduling(r)} aria-label={`Schedule interview for ${r.studentName}`}>Schedule interview</Button>}
      </div>) },
  ]

  return (
    <>
      <PageHeader title={title} subtitle={subtitle}
        actions={chosenJob && <Button variant="secondary" onClick={() => setCriteriaFor(true)}><SlidersHorizontal className="h-4 w-4" aria-hidden="true" />Scoring criteria</Button>} />
      {stats && typeof stats === 'object' && (
        <section aria-label="Application summary" className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard icon={ClipboardList} label="Applications" value={num(stats.applications)} tone="blue" onClick={() => showStatus('')} />
          <StatCard to="/recruiter/shortlisted" icon={ListChecks} label="Shortlisted" value={num(stats.shortlisted)} tone="violet"
            hint={stats.shortlistRate != null && Number.isFinite(Number(stats.shortlistRate)) ? `${Math.round(Number(stats.shortlistRate) * 10) / 10}% of applicants` : undefined} />
          <StatCard to="/recruiter/interviews" icon={CalendarClock} label="Interviews coming up" value={num(stats.interviewsUpcoming)} tone="amber" />
          <StatCard icon={Award} label="Hires" value={num(stats.hires)} tone="green" onClick={() => showStatus('OFFER_ACCEPTED')} active={filters.status === 'OFFER_ACCEPTED'} />
        </section>
      )}
      <FilterBar search={search} onSearch={(v) => { setSearch(v); setPage(0) }} searchPlaceholder="Search by candidate, email or job"
        filters={[
          { key: 'status', label: 'Status', value: filters.status, options: STATUS_OPTIONS },
          { key: 'jobId', label: 'Job', value: filters.jobId, options: jobOptions },
          { key: 'sort', label: 'Sort', value: filters.sort, options: SORT_OPTIONS },
        ]}
        onFilter={(k, v) => { setFilters((f) => ({ ...f, [k]: v })); setPage(0) }} />
      {filters.sort === 'match' && !filters.jobId && <Alert tone="info" className="mb-4">Choose a job to sort its applicants by match, because the scoring criteria belong to a job.</Alert>}
      {error && <Alert tone="error" className="mb-4">{error}</Alert>}
      {bulkNote && (
        <Alert tone="warning" className="mb-4" title="Some candidates could not be updated">
          <ul className="list-disc pl-5">{bulkNote.map((n) => <li key={n}>{n}</li>)}</ul>
          <Button variant="ghost" className="mt-2 !py-1 text-xs" onClick={() => setBulkNote(null)}>Dismiss</Button>
        </Alert>
      )}
      {view === 'list' && ids.length > 0 && (
        <div role="region" aria-label="Bulk actions" className="card mb-4 flex flex-wrap items-center gap-2 border-sky-200 p-3">
          <p className="mr-2 text-sm font-semibold text-navy-900">{ids.length} selected</p>
          <Button className="!px-3 !py-1.5" loading={bulkBusy} onClick={() => runBulk('SHORTLISTED')}>Shortlist</Button>
          <Button variant="secondary" className="!px-3 !py-1.5" disabled={bulkBusy} onClick={() => runBulk('UNDER_REVIEW')}>Mark under review</Button>
          <Button variant="danger" className="!px-3 !py-1.5" disabled={bulkBusy} onClick={() => setRejecting(true)}>Reject…</Button>
          <Button variant="secondary" className="!px-3 !py-1.5" disabled={!canCompare || bulkBusy} title={compareHint} aria-label={`Compare selected candidates. ${compareHint}`}
            onClick={() => navigate(`/recruiter/applications/compare?ids=${ids.join(',')}`)}><Scale className="h-4 w-4" aria-hidden="true" />Compare</Button>
          <Button variant="ghost" className="ml-auto !px-3 !py-1.5" onClick={() => setSelected(new Map())}>Clear selection</Button>
        </div>
      )}
      <div role="group" aria-label="View" className="mb-4 inline-flex gap-1 rounded-xl bg-slate-100 p-1">
        {[['list', 'List', List], ['board', 'Board', Columns3]].map(([value, label, Icon]) => (
          <button key={value} type="button" aria-pressed={view === value} onClick={() => chooseView(value)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors ${view === value ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500 hover:text-navy-800'}`}>
            <Icon className="h-4 w-4" aria-hidden="true" />{label}
          </button>
        ))}
      </div>
      {view === 'board' ? (
        loading && !data ? <div role="status" aria-label="Loading"><TableSkeleton /></div>
          : rows.length === 0 ? <EmptyState icon={ClipboardList} title="No applications yet" description="Applications appear here when students apply to your published jobs." />
          : (
            <>
              <p className="mb-3 text-xs text-slate-500">Drag a card to the next stage, or use "Move to…" on a card. Only moves allowed from the card's current stage are offered.</p>
              <PipelineBoard rows={boardRows} onMove={requestMove} />
              {data && data.totalPages > 1 && (
                <div className="mt-3 flex items-center justify-between text-sm">
                  <span className="text-slate-500">Page {data.page + 1} of {data.totalPages}</span>
                  <div className="flex gap-2">
                    <Button variant="secondary" className="!py-1.5" disabled={data.page === 0} onClick={() => setPage(data.page - 1)}>Previous</Button>
                    <Button variant="secondary" className="!py-1.5" disabled={data.page + 1 >= data.totalPages} onClick={() => setPage(data.page + 1)}>Next</Button>
                  </div>
                </div>
              )}
            </>
          )
      ) : (
        <DataTable columns={columns} rows={data?.items} loading={loading && !data} rowKey="applicationId"
          empty={<EmptyState icon={ClipboardList} title="No applications yet" description="Applications appear here when students apply to your published jobs." />}
          pagination={data && { page: data.page, totalPages: data.totalPages, onPage: setPage }} />
      )}
      {moving && <StatusModal row={moving} onClose={() => setMoving(null)} onSaved={reload} />}
      <InterviewFormModal open={!!scheduling} application={scheduling} onClose={() => setScheduling(null)} onSaved={reload} />
      {criteriaFor && chosenJob && <CriteriaModal jobId={chosenJob.id} jobTitle={chosenJob.title} onClose={() => setCriteriaFor(false)} onSaved={reload} />}
      <ReasonDialog open={!!boardReject} danger title={`Reject ${boardReject?.studentName || 'candidate'}`}
        message="The student will see this feedback." label="Feedback for the student" confirmLabel="Reject"
        onConfirm={(text) => { const row = boardReject; setBoardReject(null); moveCard(row, 'REJECTED', text) }} onClose={() => setBoardReject(null)} />
      <ReasonDialog open={rejecting} danger busy={bulkBusy} title={`Reject ${ids.length} ${ids.length === 1 ? 'candidate' : 'candidates'}`}
        message="Every selected student will see this feedback." label="Feedback for the students" confirmLabel={`Reject ${ids.length}`}
        onConfirm={(text) => runBulk('REJECTED', text)} onClose={() => setRejecting(false)} />
    </>
  )
}
