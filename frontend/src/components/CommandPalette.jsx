import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { AlertCircle, CornerDownLeft, History, LogOut, Search, X } from 'lucide-react'
import Spinner from './Spinner'
import useLiveSearch, { MIN_CHARS } from '../hooks/useLiveSearch'
import { highlightParts, rankItems } from '../utils/search'

const PAGE_CAP_WHILE_SEARCHING = 8
const pageFields = (c) => [c.label, ...(c.keywords || []).map((text) => ({ text, weight: 0.7 })), { text: c.group, weight: 0.5 }]

/** The matched part of a result, wrapped in <mark>. */
function Highlight({ text, query }) {
  return highlightParts(text, query).map((p, i) => (p.match
    ? <mark key={i} className="rounded-sm bg-sky-100 text-navy-900">{p.text}</mark>
    : <span key={i}>{p.text}</span>))
}

function SkeletonRows() {
  return (
    <div className="space-y-1.5 px-3 py-1.5" aria-hidden>
      {[62, 44].map((w) => (
        <div key={w} className="flex items-center gap-3">
          <div className="skeleton h-4 w-4 rounded" />
          <div className="skeleton h-3.5 rounded" style={{ width: `${w}%` }} />
        </div>
      ))}
    </div>
  )
}

/**
 * Ctrl/Cmd+K smart search and quick navigation.
 *  - `items`: pages [{ label, to, icon, group }]; `quickActions`: [{ label, icon, to | action, keywords }];
 *    `recent`: [{ to, label }] shown while the box is empty; `searchSources`: live sources (see services/searchService.js).
 *  - `onSelect({ to, label })` fires when a page or record is opened (the layout keeps the "Recent" list from it).
 * Arrow keys move, Enter opens, Escape closes. `onLogout` adds a "Log out" command.
 */
export default function CommandPalette({ open, onClose, items = [], quickActions = [], recent = [], searchSources = [], onSelect, onLogout }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const uid = useId()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const input = useRef(null)
  const restoreFocus = useRef(true)

  const q = query.trim()
  const live = useLiveSearch(searchSources, query, { enabled: open })

  const sections = useMemo(() => {
    const iconFor = (to) => items.find((i) => i.to === to)?.icon || quickActions.find((i) => i.to === to)?.icon || History
    const pages = items.map((c) => ({ ...c, id: `page-${c.to ?? c.label}`, meta: c.group }))
    const actions = quickActions.map((c) => ({ ...c, id: `qa-${c.label}` }))
    const account = onLogout ? [{ id: 'logout', label: 'Log out', icon: LogOut, group: 'Account', action: onLogout, keywords: ['sign out', 'logout'] }] : []
    const out = []

    if (!q) {
      const recents = recent.filter((r) => r.to !== pathname).map((r) => ({ id: `recent-${r.to}`, label: r.label, to: r.to, icon: iconFor(r.to) }))
      if (recents.length) out.push({ id: 'recent', title: 'Recent', items: recents.slice(0, 5) })
      if (actions.length) out.push({ id: 'quick', title: 'Quick actions', items: actions })
      if (pages.length) out.push({ id: 'pages', title: 'Pages', items: pages })
      if (account.length) out.push({ id: 'account', title: 'Account', items: account })
      return out
    }

    const matchedActions = rankItems(q, actions, pageFields)
    const matchedPages = rankItems(q, pages, pageFields)
    const matchedAccount = rankItems(q, account, pageFields)
    if (matchedActions.length) out.push({ id: 'quick', title: 'Quick actions', items: matchedActions })
    if (matchedPages.length) out.push({ id: 'pages', title: 'Pages', items: live.active ? matchedPages.slice(0, PAGE_CAP_WHILE_SEARCHING) : matchedPages })
    if (matchedAccount.length) out.push({ id: 'account', title: 'Account', items: matchedAccount })
    for (const g of live.groups) {
      if (g.status === 'idle') continue
      if (g.status === 'done' && g.items.length === 0) continue
      out.push({
        id: `live-${g.key}`, title: g.label, live: true, status: g.status,
        items: g.items.map((r) => ({ ...r, icon: g.icon, live: true })),
      })
    }
    return out
  }, [items, quickActions, recent, onLogout, q, pathname, live.active, live.groups])

  const flat = useMemo(() => sections.flatMap((s) => s.items), [sections])
  const loading = live.groups.some((g) => g.status === 'loading')
  const failed = live.groups.some((g) => g.status === 'error')
  const current = Math.min(active, flat.length - 1)

  useEffect(() => {
    if (!open) return undefined
    const previous = document.activeElement
    restoreFocus.current = true
    setQuery('')
    setActive(0)
    const t = setTimeout(() => input.current?.focus(), 0)
    return () => {
      clearTimeout(t)
      if (restoreFocus.current && previous && previous !== document.body && document.contains(previous)) previous.focus?.()
    }
  }, [open])
  useEffect(() => { setActive(0) }, [query])
  useEffect(() => {
    if (open && current >= 0) document.getElementById(`${uid}-opt-${current}`)?.scrollIntoView?.({ block: 'nearest' })
  }, [open, current, uid])

  if (!open) return null

  const run = (c) => {
    restoreFocus.current = false // the target (a page, or the assistant panel) takes the focus
    onClose()
    if (c.action) { c.action(); return }
    onSelect?.({ to: c.to, label: c.label })
    navigate(c.to)
  }

  const onKeyDown = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose() }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive(Math.min(current + 1, flat.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(Math.max(current - 1, 0)) }
    else if (e.key === 'Enter' && !e.nativeEvent?.isComposing && flat[current]) { e.preventDefault(); run(flat[current]) }
    else if (e.key === 'Tab') { e.preventDefault(); input.current?.focus() } // the box is the only stop: the list is driven by the arrow keys
  }

  const tooShort = q.length > 0 && q.length < MIN_CHARS && searchSources.length > 0
  const empty = q && flat.length === 0 && !loading
  let n = -1

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center p-4 pt-[10vh] sm:pt-[12vh]" onKeyDown={onKeyDown}>
      <div className="absolute inset-0 animate-fade-in bg-navy-950/50 backdrop-blur-sm" onClick={onClose} aria-hidden />
      <div role="dialog" aria-modal="true" aria-label="Quick navigation" className="card relative flex w-full max-w-xl animate-pop-in flex-col overflow-hidden shadow-lift">
        <div className="flex items-center gap-3 border-b border-slate-100 px-4">
          <Search className="h-4 w-4 shrink-0 text-sky-600" aria-hidden />
          <input ref={input} value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder={searchSources.length ? 'Search jobs, people, pages and actions...' : 'Jump to a page...'} aria-label="Search"
            role="combobox" aria-expanded="true" aria-controls={`${uid}-list`} aria-autocomplete="list" aria-activedescendant={flat[current] ? `${uid}-opt-${current}` : undefined}
            className="h-12 min-w-0 flex-1 border-0 bg-transparent text-sm outline-none focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0" autoComplete="off" spellCheck={false} />
          {loading && <Spinner className="h-4 w-4 shrink-0 text-sky-500" />}
          {query && (
            <button type="button" onClick={() => { setQuery(''); input.current?.focus() }} aria-label="Clear search" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
          <kbd className="hidden rounded-md border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 sm:inline">ESC</kbd>
        </div>

        <div role="status" aria-live="polite" className="sr-only">
          {live.active ? (loading ? 'Searching...' : `${flat.length} ${flat.length === 1 ? 'result' : 'results'}`) : ''}
        </div>

        <div id={`${uid}-list`} role="listbox" aria-label="Results" className="max-h-[min(26rem,52vh)] overflow-y-auto overscroll-contain p-2">
          {sections.map((s) => (
            <div key={s.id} role="group" aria-labelledby={`${uid}-h-${s.id}`} className="mb-1 last:mb-0">
              <div id={`${uid}-h-${s.id}`} className="flex items-center gap-2 px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {s.title}
                {s.live && s.status === 'loading' && <Spinner className="h-3 w-3" />}
              </div>
              {s.live && s.status === 'loading' && <SkeletonRows />}
              {s.live && s.status === 'error' && (
                <p className="flex items-center gap-2 px-3 py-2 text-xs text-slate-500"><AlertCircle className="h-3.5 w-3.5 text-amber-600" aria-hidden /> Could not load these results right now.</p>
              )}
              {s.items.map((c) => {
                n += 1
                const i = n
                const Icon = c.icon
                const on = i === current
                return (
                  <button key={c.id} type="button" id={`${uid}-opt-${i}`} role="option" aria-selected={on} tabIndex={-1}
                    onMouseMove={() => { if (!on) setActive(i) }} onClick={() => run(c)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors ${on ? 'bg-sky-50 text-navy-900' : 'text-slate-700'}`}>
                    {Icon && <Icon className={`h-4 w-4 shrink-0 ${on ? 'text-sky-600' : 'text-slate-400'}`} aria-hidden />}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{c.live ? <Highlight text={c.label} query={q} /> : c.label}</span>
                      {c.sub && <span className="block truncate text-xs text-slate-500"><Highlight text={c.sub} query={q} /></span>}
                    </span>
                    {c.meta && <span className="hidden shrink-0 text-xs text-slate-400 sm:inline">{c.meta}</span>}
                    {on && <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-sky-500" aria-hidden />}
                  </button>
                )
              })}
            </div>
          ))}

          {tooShort && flat.length > 0 && <p className="px-3 pb-1 pt-2 text-xs text-slate-400">Keep typing to search jobs, companies and people.</p>}
          {empty && (
            <div className="px-3 py-8 text-center">
              <p className="text-sm font-medium text-slate-700">No results for &ldquo;{q}&rdquo;</p>
              <p className="mt-1 text-xs text-slate-500">
                {failed ? 'Some searches could not be loaded. Pages and actions still work, so try another word.' : 'Check the spelling or try fewer words.'}
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-slate-100 bg-slate-50 px-4 py-2 text-[11px] text-slate-500">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1"><kbd className="rounded border border-slate-200 bg-white px-1 py-px font-semibold">↑</kbd><kbd className="rounded border border-slate-200 bg-white px-1 py-px font-semibold">↓</kbd> to move</span>
            <span aria-hidden>·</span>
            <span className="inline-flex items-center gap-1"><kbd className="rounded border border-slate-200 bg-white px-1 py-px font-semibold">↵</kbd> to open</span>
            <span aria-hidden>·</span>
            <span className="inline-flex items-center gap-1"><kbd className="rounded border border-slate-200 bg-white px-1 py-px font-semibold">esc</kbd> to close</span>
          </span>
        </div>
      </div>
    </div>
  )
}
