import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CornerDownLeft, LogOut, Search } from 'lucide-react'

/**
 * Ctrl/Cmd+K quick navigation. `items`: [{ label, to, icon, group }]. Only pages that exist are listed.
 * Arrow keys move, Enter opens, Escape closes. `onLogout` adds a "Log out" command.
 */
export default function CommandPalette({ open, onClose, items, onLogout }) {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const input = useRef(null)

  const commands = useMemo(() => {
    const all = [...items, ...(onLogout ? [{ label: 'Log out', icon: LogOut, group: 'Account', action: onLogout }] : [])]
    const q = query.trim().toLowerCase()
    return q ? all.filter((c) => c.label.toLowerCase().includes(q) || c.group?.toLowerCase().includes(q)) : all
  }, [items, onLogout, query])

  useEffect(() => { if (open) { setQuery(''); setActive(0); setTimeout(() => input.current?.focus(), 0) } }, [open])
  useEffect(() => { setActive(0) }, [query])

  if (!open) return null

  const run = (c) => {
    onClose()
    if (c.action) c.action()
    else navigate(c.to)
  }

  const onKeyDown = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose() }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, commands.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
    else if (e.key === 'Enter' && commands[active]) { e.preventDefault(); run(commands[active]) }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center p-4 pt-[12vh]" onKeyDown={onKeyDown}>
      <div className="absolute inset-0 animate-fade-in bg-navy-950/50 backdrop-blur-sm" onClick={onClose} aria-hidden />
      <div role="dialog" aria-modal="true" aria-label="Quick navigation" className="card relative w-full max-w-lg animate-pop-in overflow-hidden shadow-lift">
        <div className="flex items-center gap-3 border-b border-slate-100 px-4">
          <Search className="h-4 w-4 text-slate-400" aria-hidden />
          <input ref={input} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Jump to a page..." aria-label="Search pages"
            role="combobox" aria-expanded="true" aria-controls="cmd-list" aria-activedescendant={commands[active] ? `cmd-${active}` : undefined}
            className="h-12 flex-1 border-0 bg-transparent text-sm outline-none focus:ring-0" autoComplete="off" />
          <kbd className="rounded-md border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400">ESC</kbd>
        </div>
        <ul id="cmd-list" role="listbox" className="max-h-72 overflow-y-auto p-2">
          {commands.length === 0 && <li className="px-3 py-8 text-center text-sm text-slate-500">No matching pages</li>}
          {commands.map((c, i) => {
            const Icon = c.icon
            return (
              <li key={c.label} role="presentation">
                <button type="button" id={`cmd-${i}`} role="option" aria-selected={i === active} onMouseEnter={() => setActive(i)} onClick={() => run(c)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${i === active ? 'bg-sky-50 text-navy-900' : 'text-slate-700'}`}>
                  {Icon && <Icon className={`h-4 w-4 ${i === active ? 'text-sky-600' : 'text-slate-400'}`} aria-hidden />}
                  <span className="flex-1 font-medium">{c.label}</span>
                  <span className="text-xs text-slate-400">{c.group}</span>
                  {i === active && <CornerDownLeft className="h-3.5 w-3.5 text-sky-500" aria-hidden />}
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
