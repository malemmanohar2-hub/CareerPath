import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, LogOut, MonitorDown, Settings } from 'lucide-react'
import Avatar from './Avatar'
import { ThemeSwitch } from './ThemeToggle'
import useInstallPrompt from '../hooks/useInstallPrompt'
import { ROLE_LABEL } from '../utils/constants'
import { SETTINGS_PATH } from '../utils/navigation'

/** Avatar button with an account dropdown. Closes on outside click and Escape. */
export default function UserMenu({ user, onLogout }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const { canInstall, install } = useInstallPrompt() // true only while the browser is offering to install CampusHire as an app

  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}
        className="flex items-center gap-2.5 rounded-xl p-1.5 pr-2.5 transition-colors hover:bg-slate-100">
        <Avatar name={user.fullName} size="sm" rounded="full" />
        <span className="hidden text-left sm:block">
          <span className="block text-sm font-semibold leading-tight text-navy-900">{user.fullName}</span>
          <span className="block text-xs text-slate-500">{ROLE_LABEL[user.role]}</span>
        </span>
        <ChevronDown className={`hidden h-4 w-4 text-slate-400 transition-transform sm:block ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {open && (
        <div role="menu" className="card absolute right-0 z-40 mt-2 w-60 animate-pop-in p-1.5 shadow-lift">
          <div className="px-3 py-2.5">
            <p className="truncate text-sm font-semibold text-navy-900">{user.fullName}</p>
            <p className="truncate text-xs text-slate-500">{user.email}</p>
          </div>
          <div className="my-1 border-t border-slate-100" />
          <div className="px-2 py-1.5"><ThemeSwitch /></div>
          <div className="my-1 border-t border-slate-100" />
          <Link role="menuitem" to={SETTINGS_PATH[user.role]} onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"><Settings className="h-4 w-4 text-slate-400" aria-hidden /> Account settings</Link>
          {canInstall && (
            <button role="menuitem" type="button" onClick={() => { setOpen(false); install() }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"><MonitorDown className="h-4 w-4 text-slate-400" aria-hidden /> Install app</button>
          )}
          <button role="menuitem" type="button" onClick={() => { setOpen(false); onLogout() }}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50"><LogOut className="h-4 w-4" aria-hidden /> Log out</button>
        </div>
      )}
    </div>
  )
}
