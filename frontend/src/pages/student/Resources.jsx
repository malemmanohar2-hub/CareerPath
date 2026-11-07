import { useState } from 'react'
import { BookOpen, ExternalLink } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import FilterBar from '../../components/FilterBar'
import EmptyState from '../../components/EmptyState'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import { CardSkeleton } from '../../components/Skeleton'
import useDebounce from '../../hooks/useDebounce'
import usePagedQuery from '../../hooks/usePagedQuery'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { resourceService } from '../../services/phase9Service'
import { safeHref } from '../../utils/urls'

const PAGE_SIZE = 12

/** Friendly names for the server's resource categories. */
export const CATEGORY_LABELS = {
  GENERAL: 'General',
  APTITUDE: 'Aptitude',
  CODING: 'Coding practice',
  INTERVIEW: 'Interview preparation',
  RESUME: 'Resume and profile',
  COMPANY_PREP: 'Company preparation',
}
const CATEGORY_TONES = { GENERAL: 'neutral', APTITUDE: 'info', CODING: 'success', INTERVIEW: 'warning', RESUME: 'info', COMPANY_PREP: 'neutral' }
const TABS = [{ value: '', label: 'All' }, ...Object.entries(CATEGORY_LABELS).map(([value, label]) => ({ value, label }))]
const categoryLabel = (c) => CATEGORY_LABELS[c] || c || 'General'

function ResourceCard({ r }) {
  const href = safeHref(r.url)
  return (
    <article className="card flex h-full w-full flex-col p-5" aria-label={r.title}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-base font-semibold text-navy-900">{r.title}</h3>
        <Badge tone={CATEGORY_TONES[r.category] || 'neutral'}>{categoryLabel(r.category)}</Badge>
      </div>
      {r.description && <p className="mt-2 text-sm text-slate-600">{r.description}</p>}
      <div className="mt-auto pt-4">
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer" className="btn btn-secondary !px-3 !py-1.5" aria-label={`Open ${r.title} (opens in a new tab)`}>
            Open <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
        ) : (
          <span className="text-xs text-slate-500">No link available</span>
        )}
      </div>
    </article>
  )
}

export default function StudentResources() {
  useDocumentTitle('Placement resources')
  const [category, setCategory] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const q = useDebounce(search.trim(), 300)
  const params = { page, size: PAGE_SIZE }
  if (category) params.category = category
  if (q) params.q = q
  const { data, loading, error, reload } = usePagedQuery(resourceService.list, params)
  const items = data?.items || []

  return (
    <>
      <PageHeader title="Placement resources" subtitle="Practice material, guides and links chosen by the placement office to help you prepare." />

      <div role="group" aria-label="Category" className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => {
          const on = category === t.value
          return (
            <button key={t.value || 'all'} type="button" aria-pressed={on} onClick={() => { setCategory(t.value); setPage(0) }}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${on ? 'border-sky-500 bg-sky-100 text-sky-800' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>
              {t.label}
            </button>
          )
        })}
      </div>
      <FilterBar search={search} onSearch={(v) => { setSearch(v); setPage(0) }} searchPlaceholder="Search resources" />

      {error ? (
        <Alert tone="error" title="Could not load resources">
          <p>{error}</p>
          <Button variant="secondary" className="mt-3 !py-1.5" onClick={reload}>Try again</Button>
        </Alert>
      ) : loading && !data ? (
        <div role="status" aria-label="Loading" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"><CardSkeleton /><CardSkeleton /><CardSkeleton /></div>
      ) : items.length === 0 ? (
        <EmptyState icon={BookOpen} title="No resources found"
          description={category || q ? 'Nothing matches your search. Try another category or different words.' : 'The placement office has not added any resources yet. Check back soon.'} />
      ) : (
        <div aria-busy={loading || undefined}>
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {items.map((r) => <li key={r.id} className="flex"><ResourceCard r={r} /></li>)}
          </ul>
          {data.totalPages > 1 && (
            <nav aria-label="Pagination" className="mt-5 flex items-center justify-between text-sm">
              <span className="text-slate-500">Page {data.page + 1} of {data.totalPages}</span>
              <div className="flex gap-2">
                <Button variant="secondary" className="!py-1.5" disabled={data.page === 0} onClick={() => setPage(data.page - 1)}>Previous</Button>
                <Button variant="secondary" className="!py-1.5" disabled={data.page + 1 >= data.totalPages} onClick={() => setPage(data.page + 1)}>Next</Button>
              </div>
            </nav>
          )}
        </div>
      )}
    </>
  )
}
