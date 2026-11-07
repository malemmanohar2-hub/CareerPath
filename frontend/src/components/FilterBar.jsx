import { Search } from 'lucide-react'

/**
 * Search box plus any number of <select> filters. `filters`: [{ key, label, value, options:[{value,label}] }].
 * Pass hideSearch for lists that only have filters.
 */
export default function FilterBar({ search, onSearch, searchPlaceholder = 'Search...', filters = [], onFilter, hideSearch = false }) {
  return (
    <div className="mb-4 flex flex-wrap items-end gap-3">
      {!hideSearch && (
        <div className="min-w-[14rem] flex-1">
          <label htmlFor="filter-search" className="sr-only">Search</label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input id="filter-search" type="search" value={search} onChange={(e) => onSearch(e.target.value)}
              placeholder={searchPlaceholder} className="field-input pl-9" maxLength={100} />
          </div>
        </div>
      )}
      {filters.map((f) => (
        <div key={f.key}>
          <label htmlFor={`filter-${f.key}`} className="mb-1 block text-xs font-medium text-slate-500">{f.label}</label>
          <select id={`filter-${f.key}`} value={f.value} onChange={(e) => onFilter(f.key, e.target.value)} className="field-input !w-auto min-w-[9rem]">
            {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
      ))}
    </div>
  )
}
