import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Building2, MapPin } from 'lucide-react'
import Avatar from '../../components/Avatar'
import PageHeader from '../../components/PageHeader'
import FilterBar from '../../components/FilterBar'
import EmptyState from '../../components/EmptyState'
import Badge from '../../components/Badge'
import Alert from '../../components/Alert'
import { CardSkeleton } from '../../components/Skeleton'
import useDebounce from '../../hooks/useDebounce'
import usePagedQuery from '../../hooks/usePagedQuery'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { studentJobService } from '../../services/jobService'

function CompanyCard({ company }) {
  return (
    <article className="card card-hover flex flex-col p-5">
      <div className="flex items-start gap-3">
        <Avatar name={company.name} size="lg" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold"><Link to={`/student/companies/${company.id}`} className="hover:underline">{company.name}</Link></h2>
          <p className="truncate text-sm text-slate-600">{company.industry || 'Industry not listed'}</p>
        </div>
        <Badge tone={company.openJobs > 0 ? 'success' : 'neutral'}>{company.openJobs} open</Badge>
      </div>
      {company.description && <p className="mt-3 line-clamp-3 text-sm text-slate-600">{company.description}</p>}
      <div className="mt-auto flex items-center justify-between pt-4 text-xs text-slate-500">
        <span className="flex items-center gap-1">{company.headquarters && <><MapPin className="h-3.5 w-3.5" aria-hidden />{company.headquarters}</>}</span>
        <Link to={`/student/companies/${company.id}`} className="font-semibold text-sky-600 hover:underline">View company</Link>
      </div>
    </article>
  )
}

/** Approved companies, so students can look at an employer before they look at its jobs. */
export default function Companies() {
  useDocumentTitle('Companies')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const q = useDebounce(search.trim(), 300)
  const { data, loading, error } = usePagedQuery(studentJobService.companies, { q, page, size: 12 })

  return (
    <>
      <PageHeader title="Companies" subtitle="Employers approved by the placement office, with the roles they have open right now." />
      <FilterBar search={search} onSearch={(v) => { setSearch(v); setPage(0) }} searchPlaceholder="Search by company or industry" />
      {error && <Alert tone="error" className="mb-4">{error}</Alert>}
      {loading && !data && <div role="status" aria-label="Loading" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"><CardSkeleton /><CardSkeleton /><CardSkeleton /></div>}
      {data && data.items.length === 0 && <EmptyState icon={Building2} title="No companies match" description="Try a different name or industry." />}
      {data && data.items.length > 0 && (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{data.items.map((c) => <CompanyCard key={c.id} company={c} />)}</div>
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
