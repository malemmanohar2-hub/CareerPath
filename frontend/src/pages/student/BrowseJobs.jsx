import { useState } from 'react'
import { Briefcase } from 'lucide-react'
import JobCard from '../../components/JobCard'
import PageHeader from '../../components/PageHeader'
import FilterBar from '../../components/FilterBar'
import EmptyState from '../../components/EmptyState'
import Alert from '../../components/Alert'
import { CardSkeleton } from '../../components/Skeleton'
import useDebounce from '../../hooks/useDebounce'
import usePagedQuery from '../../hooks/usePagedQuery'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { studentJobService } from '../../services/jobService'
import { JOB_TYPES, WORK_MODES } from '../../utils/status'

const TYPE_OPTIONS = [{ value: '', label: 'All types' }, ...JOB_TYPES]
const MODE_OPTIONS = [{ value: '', label: 'All modes' }, ...WORK_MODES]
const SORT_OPTIONS = [{ value: '', label: 'Closing soonest' }, { value: 'newest', label: 'Newest first' }, { value: 'salary', label: 'Highest salary' }]
const SALARY_OPTIONS = [{ value: '', label: 'Any salary' }, ...[3, 5, 8, 12, 20].map((n) => ({ value: String(n), label: `${n}+ LPA` }))]
const POSTED_OPTIONS = [{ value: '', label: 'Any time' }, { value: '1', label: 'Last 24 hours' }, { value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }]
const NO_FILTERS = { type: '', mode: '', sort: '', minSalary: '', postedWithinDays: '' }

export default function BrowseJobs() {
  useDocumentTitle('Browse jobs')
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState(NO_FILTERS)
  const [page, setPage] = useState(0)
  const q = useDebounce(search.trim(), 300)
  const { data, loading, error } = usePagedQuery(studentJobService.browse, { q, ...filters, page, size: 12 })
  const filtered = !!q || Object.entries(filters).some(([k, v]) => k !== 'sort' && v)

  return (
    <>
      <PageHeader title="Browse jobs" subtitle="Open positions from verified companies. Eligibility is checked for you on the server." />
      <FilterBar
        search={search} onSearch={(v) => { setSearch(v); setPage(0) }} searchPlaceholder="Search by title, company or location"
        filters={[
          { key: 'type', label: 'Type', value: filters.type, options: TYPE_OPTIONS },
          { key: 'mode', label: 'Work mode', value: filters.mode, options: MODE_OPTIONS },
          { key: 'minSalary', label: 'Salary', value: filters.minSalary, options: SALARY_OPTIONS },
          { key: 'postedWithinDays', label: 'Posted', value: filters.postedWithinDays, options: POSTED_OPTIONS },
          { key: 'sort', label: 'Sort by', value: filters.sort, options: SORT_OPTIONS },
        ]}
        onFilter={(k, v) => { setFilters((f) => ({ ...f, [k]: v })); setPage(0) }}
      />
      {data && data.items.length > 0 && (
        <p className="-mt-2 mb-4 flex items-center gap-3 text-sm text-slate-500" aria-live="polite">
          <span>{data.totalElements} {data.totalElements === 1 ? 'job' : 'jobs'} found</span>
          {filtered && <button type="button" className="font-semibold text-sky-600 hover:underline" onClick={() => { setFilters(NO_FILTERS); setSearch(''); setPage(0) }}>Clear filters</button>}
        </p>
      )}
      {error && <Alert tone="error" className="mb-4">{error}</Alert>}
      {loading && !data && <div role="status" aria-label="Loading" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"><CardSkeleton /><CardSkeleton /><CardSkeleton /></div>}
      {data && data.items.length === 0 && (
        <EmptyState icon={Briefcase} title="No open jobs match" description="Try a different search, or check back soon as companies publish new roles."
          action={filtered && <button type="button" className="btn btn-secondary" onClick={() => { setFilters(NO_FILTERS); setSearch(''); setPage(0) }}>Clear filters</button>} />
      )}
      {data && data.items.length > 0 && (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{data.items.map((v) => <JobCard key={v.job.id} view={v} />)}</div>
          {data.totalPages > 1 && (
            <div className="mt-6 flex items-center justify-between text-sm">
              <span className="text-slate-500">Page {data.page + 1} of {data.totalPages}</span>
              <div className="flex gap-2">
                <button className="btn btn-secondary !py-1.5" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
                <button className="btn btn-secondary !py-1.5" disabled={page + 1 >= data.totalPages} onClick={() => setPage(page + 1)}>Next</button>
              </div>
            </div>
          )}
        </>
      )}
    </>
  )
}
