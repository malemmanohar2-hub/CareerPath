import { useCallback, useEffect, useMemo, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { LogOut, Menu, Search, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { useTheme } from '../context/ThemeContext'
import { NAV_GROUPS } from '../utils/navigation'
import { getQuickActions } from '../utils/quickActions'
import { searchSourcesFor } from '../services/searchService'
import useRecentItems from '../hooks/useRecentItems'
import BackToTop from '../components/BackToTop'
import Logo from '../components/Logo'
import UserMenu from '../components/UserMenu'
import NotificationBell from '../components/NotificationBell'
import { ThemeToggle } from '../components/ThemeToggle'
import CommandPalette from '../components/CommandPalette'
import SiteBanner from '../components/SiteBanner'
import { LiveNotificationsProvider } from '../components/LiveNotifications'
import { AssistantProvider, useAssistantPanel } from '../components/assistant/AssistantProvider'
import AssistantLauncher from '../components/assistant/AssistantLauncher'
import AssistantPanel from '../components/assistant/AssistantPanel'

function SidebarItem({ entry, onNavigate }) {
  const Icon = entry.icon
  const base = 'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium'
  if (!entry.ready) {
    return (
      <li>
        <span aria-disabled="true" title={`Available in build phase ${entry.phase}`} className={`${base} cursor-not-allowed text-navy-400/80`}>
          <Icon className="h-[18px] w-[18px]" aria-hidden />
          <span className="flex-1">{entry.label}</span>
          <span className="rounded-md bg-white/5 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-navy-300">Soon</span>
        </span>
      </li>
    )
  }
  return (
    <li>
      <NavLink
        to={entry.to}
        end={entry.end ?? entry.to.split('/').length === 2}
        onClick={onNavigate}
        className={({ isActive }) =>
          `${base} transition-all ${isActive ? 'bg-gradient-to-r from-white/15 to-white/5 text-white shadow-inner' : 'text-navy-100 hover:bg-white/5 hover:text-white'}`}
      >
        {({ isActive }) => (
          <>
            {isActive && <span className="absolute -left-3 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-sky-400" aria-hidden />}
            <Icon className={`h-[18px] w-[18px] transition-colors ${isActive ? 'text-sky-300' : 'text-navy-300 group-hover:text-sky-200'}`} aria-hidden />
            {entry.label}
          </>
        )}
      </NavLink>
    </li>
  )
}

function DashboardShell() {
  const { user, logout } = useAuth()
  const assistant = useAssistantPanel()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [palette, setPalette] = useState(false)
  const groups = NAV_GROUPS[user.role] || []

  const handleLogout = useCallback(async () => {
    try {
      await logout()
    } catch {
      toast.error('Could not reach the server, but you have been signed out on this device.')
    }
    navigate('/login', { replace: true })
  }, [logout, navigate, toast])

  useEffect(() => { setOpen(false) }, [location.pathname])
  useEffect(() => {
    const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p) } }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const paletteItems = useMemo(
    () => groups.flatMap((g) => g.items.filter((i) => i.ready).map((i) => ({ label: i.label, to: i.to, icon: i.icon, group: g.title }))),
    [groups],
  )
  const { resolved, toggle: toggleTheme } = useTheme()
  const assistantEnabled = assistant.enabled
  const openAssistant = assistant.open
  const quickActions = useMemo(
    () => getQuickActions(user.role, { assistant: { enabled: assistantEnabled, open: openAssistant }, theme: { dark: resolved === 'dark', toggle: toggleTheme } }),
    [user.role, assistantEnabled, openAssistant, resolved, toggleTheme],
  )
  const searchSources = useMemo(() => searchSourcesFor(user.role), [user.role])
  const shortcut = useMemo(() => (typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '') ? '⌘ K' : 'Ctrl K'), [])
  const pageLabels = useMemo(() => new Map(paletteItems.map((i) => [i.to, i.label])), [paletteItems])
  const { recent, remember } = useRecentItems(user.id ?? user.email, location.pathname, pageLabels)

  const sidebar = (
    <div className="flex h-full flex-col bg-brand-gradient">
      <div className="flex h-16 shrink-0 items-center justify-between px-5">
        <Logo light />
        <button className="text-navy-200 lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X className="h-5 w-5" /></button>
      </div>
      <nav aria-label="Main navigation" className="sidebar-scroll flex-1 overflow-y-auto px-3 pb-4 pt-1">
        {groups.map((g) => (
          <div key={g.title} className="mb-4">
            <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-navy-300/70">{g.title}</p>
            <ul className="space-y-0.5">{g.items.map((e) => <SidebarItem key={e.label} entry={e} onNavigate={() => setOpen(false)} />)}</ul>
          </div>
        ))}
      </nav>
      <div className="shrink-0 border-t border-white/10 p-3">
        <button onClick={handleLogout} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-navy-100 transition-colors hover:bg-white/5 hover:text-white">
          <LogOut className="h-[18px] w-[18px]" aria-hidden /> Logout
        </button>
      </div>
    </div>
  )

  return (
    <LiveNotificationsProvider enabled={!!user}>
    <div className="min-h-screen lg:pl-64">
      <a href="#main" className="sr-only z-[70] rounded-lg bg-white px-4 py-2 text-sm font-semibold text-navy-800 shadow-lift focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">{sidebar}</aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 animate-fade-in bg-navy-950/60" onClick={() => setOpen(false)} aria-hidden />
          <aside className="relative h-full w-72 max-w-[85vw] animate-fade-in">{sidebar}</aside>
        </div>
      )}

      <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-200/70 bg-white/80 px-4 backdrop-blur-md sm:px-6">
        <div className="flex items-center gap-2">
          <button className="rounded-lg p-2 text-navy-800 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu className="h-5 w-5" /></button>
          <button type="button" onClick={() => setPalette(true)} aria-label={`Search CampusHire (${shortcut})`} aria-haspopup="dialog"
            className="group hidden w-52 items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 py-2 pl-3 pr-2 text-sm text-slate-500 shadow-sm transition-all hover:border-sky-300 hover:bg-white hover:text-slate-700 hover:shadow-card sm:flex lg:w-72">
            <Search className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-sky-600" aria-hidden />
            <span className="flex-1 truncate text-left">Search...</span>
            <kbd className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-400">{shortcut}</kbd>
          </button>
          <button onClick={() => setPalette(true)} aria-label="Search CampusHire" aria-haspopup="dialog" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 sm:hidden"><Search className="h-5 w-5" /></button>
        </div>
        <div className="flex items-center gap-1">
          <ThemeToggle className="hidden sm:inline-flex" />
          <NotificationBell role={user.role} />
          <UserMenu user={user} onLogout={handleLogout} />
        </div>
      </header>

      <SiteBanner />
      <main id="main" key={location.pathname} tabIndex={-1} className="page-enter mx-auto max-w-6xl px-4 py-6 focus:outline-none focus-visible:ring-0 sm:px-6 sm:py-8"><Outlet /></main>
      <CommandPalette open={palette} onClose={() => setPalette(false)} items={paletteItems} quickActions={quickActions} recent={recent}
        searchSources={searchSources} onSelect={remember} onLogout={handleLogout} />
      <BackToTop />
      <AssistantLauncher />
      <AssistantPanel />
    </div>
    </LiveNotificationsProvider>
  )
}

/** Every signed-in role's shell. Students also get the CampusHire Assistant (launcher, panel, Ctrl+/); other roles get nothing extra. */
export default function DashboardLayout() {
  return (
    <AssistantProvider>
      <DashboardShell />
    </AssistantProvider>
  )
}
