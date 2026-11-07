import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, ClipboardCheck, FileText, Hourglass, Lock } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatCard from '../../components/StatCard'
import DataTable from '../../components/DataTable'
import FilterBar from '../../components/FilterBar'
import EmptyState from '../../components/EmptyState'
import Badge from '../../components/Badge'
import LoadState from '../../components/LoadState'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { adminExamService } from '../../services/examService'
import { EXAM_STATUS, appeared, appearedPercent, fmtMinutes } from '../../utils/recruiterExams'
import { lookup } from '../../utils/status'
import { formatDateTime } from '../../utils/dates'

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)

const FILTERS = {
  DRAFT: (e) => e.status === 'DRAFT',
  PUBLISHED: (e) => e.status === 'PUBLISHED',
  CLOSED: (e) => e.status === 'CLOSED',
  PENDING: (e) => e.status === 'PUBLISHED' && num(e.stats?.notStarted) > 0,
}

/** Placement office view: every company's online exams and how many candidates have appeared. Read only. */
export default function AdminExams() {
  useDocumentTitle('Online exams')
  const { data, loading, error, reload } = useAsync(adminExamService.list)
  const [filter, setFilter] = useState('')
  const [search, setSearch] = useState('')

  const exams = useMemo(() => (Array.isArray(data) ? data : []), [data])
  const count = (key) => exams.filter(FILTERS[key]).length
  const waiting = exams.filter(FILTERS.PUBLISHED).reduce((sum, e) => sum + num(e.stats?.notStarted), 0)
  const pick = (key) => setFilter((f) => (f === key ? '' : key))
  const needle = search.trim().toLowerCase()
  const shown = exams
    .filter((e) => !filter || FILTERS[filter](e))
    .filter((e) => !needle || [e.title, e.jobTitle, e.companyName].some((v) => (v || '').toLowerCase().includes(needle)))

  const columns = [
    { key: 'exam', header: 'Exam', render: (e) => (<div className="min-w-[12rem]"><p className="font-medium text-navy-900">{e.title}</p><p className="text-xs text-slate-500">{e.jobTitle} · {e.companyName}</p></div>) },
    { key: 'status', header: 'Status', render: (e) => { const s = lookup(EXAM_STATUS, e.status); return <Badge tone={s.tone}>{s.label}</Badge> } },
    { key: 'window', header: 'Window', render: (e) => (<div><p>{formatDateTime(e.opensAt)}</p><p className="text-xs text-slate-500">to {formatDateTime(e.closesAt)} · {fmtMinutes(e.durationMinutes)}</p></div>) },
    {
      key: 'appeared', header: 'Appeared', render: (e) => {
        const pct = appearedPercent(e.stats)
        return (
          <div className="min-w-[8rem]">
            <p className="font-medium text-navy-900">{appeared(e.stats)} of {num(e.stats?.assigned)}</p>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label={`${e.title} appeared`} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-sky-500" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )
      },
    },
    { key: 'passed', header: 'Passed', render: (e) => (<div><p className="font-medium text-navy-900">{num(e.stats?.passed)}</p>{num(e.stats?.absent) > 0 && <p className="text-xs text-slate-500">{num(e.stats.absent)} absent</p>}</div>) },
    { key: 'actions', header: '', render: (e) => (e.status === 'DRAFT' ? <span className="text-xs text-slate-400">Not published</span>
      : <Link to={`/admin/exams/${e.id}`} className="btn btn-secondary !px-3 !py-1.5" aria-label={`View results of ${e.title}`}>View results</Link>) },
  ]

  return (
    <>
      <PageHeader title="Online exams" subtitle="Every company's online assessments and how many of the shortlisted candidates have appeared." />
      <LoadState loading={loading && !data} error={!data && error} onRetry={reload}>
        <section aria-label="Exam summary" className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard icon={CheckCircle2} label="Live" value={count('PUBLISHED')} tone="green" onClick={() => pick('PUBLISHED')} active={filter === 'PUBLISHED'} />
          <StatCard icon={Lock} label="Closed" value={count('CLOSED')} tone="navy" onClick={() => pick('CLOSED')} active={filter === 'CLOSED'} />
          <StatCard icon={FileText} label="Drafts" value={count('DRAFT')} tone="amber" onClick={() => pick('DRAFT')} active={filter === 'DRAFT'} />
          <StatCard icon={Hourglass} label="Yet to appear" value={waiting} tone="violet" hint="Candidates who have not started" onClick={() => pick('PENDING')} active={filter === 'PENDING'} />
        </section>
        <FilterBar search={search} onSearch={setSearch} searchPlaceholder="Search by exam, job or company" />
        <DataTable columns={columns} rows={shown}
          empty={<EmptyState icon={ClipboardCheck} title={exams.length === 0 ? 'No online exams yet' : 'No exams match'}
            description={exams.length === 0 ? 'When a recruiter publishes an exam for a job, it appears here.' : 'Try another card or search.'} />} />
      </LoadState>
    </>
  )
}
