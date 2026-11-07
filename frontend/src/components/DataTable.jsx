import { TableSkeleton } from './Skeleton'
import EmptyState from './EmptyState'

/**
 * Generic table. columns: [{ key, header, render?(row), className? }]. Shows loading and empty states,
 * scrolls horizontally on small screens. Pagination is driven by the parent via {page,totalPages,onPage}.
 */
export default function DataTable({ columns, rows, loading, rowKey = 'id', empty, pagination }) {
  if (loading) {
    return <div role="status" aria-label="Loading"><TableSkeleton /></div>
  }
  if (!rows?.length) return empty || <EmptyState title="Nothing here yet" />

  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>{columns.map((c) => <th key={c.key} scope="col" className="px-4 py-3 font-semibold">{c.header}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row) => (
              <tr key={row[rowKey]} className="hover:bg-slate-50/70">
                {columns.map((c) => (
                  <td key={c.key} className={`px-4 py-3 ${c.className || ''}`}>{c.render ? c.render(row) : row[c.key]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm">
          <span className="text-slate-500">Page {pagination.page + 1} of {pagination.totalPages}</span>
          <div className="flex gap-2">
            <button className="btn btn-secondary !py-1.5" disabled={pagination.page === 0} onClick={() => pagination.onPage(pagination.page - 1)}>Previous</button>
            <button className="btn btn-secondary !py-1.5" disabled={pagination.page + 1 >= pagination.totalPages} onClick={() => pagination.onPage(pagination.page + 1)}>Next</button>
          </div>
        </div>
      )}
    </div>
  )
}
