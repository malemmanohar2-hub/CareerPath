import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DashboardLayout from './DashboardLayout'

const h = vi.hoisted(() => ({ user: null, chat: vi.fn() }))
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: h.user, logout: vi.fn() }) }))
vi.mock('../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: () => {}, info: () => {} }) }))
vi.mock('../components/UserMenu', () => ({ default: () => <div>user menu</div> }))
vi.mock('../components/NotificationBell', () => ({ default: () => <div>bell</div> }))
vi.mock('../components/SiteBanner', () => ({ default: () => null }))
vi.mock('../components/LiveNotifications', () => ({ LiveNotificationsProvider: ({ children }) => children, useLive: () => ({ unread: 0, connected: false }) }))
vi.mock('../services/assistantService', () => ({
  assistantService: { status: async () => ({ mode: 'AI', dailyLimit: 100, usedToday: 0 }), chat: (...a) => h.chat(...a) },
}))

const renderAt = (path) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes><Route element={<DashboardLayout />}><Route path="*" element={<p>page body</p>} /></Route></Routes>
  </MemoryRouter>,
)

beforeEach(() => { localStorage.clear(); h.chat.mockReset().mockImplementation(() => new Promise(() => {})) })

describe('DashboardLayout and the assistant', () => {
  it('gives a student the launcher, and the launcher opens the assistant dialog', async () => {
    h.user = { id: 1, fullName: 'Asha Rao', role: 'STUDENT' }
    renderAt('/student/practice')
    const u = userEvent.setup()
    await u.click(screen.getByRole('button', { name: 'Ask the assistant' }))
    const dialog = await screen.findByRole('dialog', { name: 'CampusHire Assistant' })
    await u.click(within(dialog).getAllByRole('button').find((b) => /time and work/i.test(b.textContent)))
    expect(h.chat.mock.calls[0][0]).toMatchObject({ page: 'practice', includeProfile: true })
  })

  it('lists "Ask the assistant" in the command palette for students, and it opens the panel', async () => {
    h.user = { id: 1, fullName: 'Asha Rao', role: 'STUDENT' }
    renderAt('/student')
    const u = userEvent.setup()
    await u.keyboard('{Control>}k{/Control}')
    const palette = await screen.findByRole('dialog', { name: 'Quick navigation' })
    await u.click(within(palette).getByRole('option', { name: /Ask the assistant/ }))
    expect(await screen.findByRole('dialog', { name: 'CampusHire Assistant' })).toBeInTheDocument()
  })

  it.each(['RECRUITER', 'ADMIN'])('does not give a %s a launcher, a palette entry or a shortcut', async (role) => {
    h.user = { id: 2, fullName: 'Someone', role }
    renderAt(role === 'ADMIN' ? '/admin' : '/recruiter')
    const u = userEvent.setup()
    expect(screen.queryByRole('button', { name: 'Ask the assistant' })).not.toBeInTheDocument()
    await u.keyboard('{Control>}/{/Control}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await u.keyboard('{Control>}k{/Control}')
    const palette = await screen.findByRole('dialog', { name: 'Quick navigation' })
    expect(within(palette).queryByRole('option', { name: /Ask the assistant/ })).not.toBeInTheDocument()
  })

  it('has a visible Search button with the shortcut hint that opens the smart search, with role quick actions', async () => {
    h.user = { id: 2, fullName: 'Hr', role: 'RECRUITER' }
    renderAt('/recruiter')
    const u = userEvent.setup()
    const button = screen.getByRole('button', { name: /^Search CampusHire \(/ })
    expect(button).toHaveTextContent(/Search/)
    expect(button).toHaveTextContent(/K/)
    await u.click(button)
    const palette = await screen.findByRole('dialog', { name: 'Quick navigation' })
    const actions = within(palette).getByRole('group', { name: 'Quick actions' })
    for (const name of [/Post a job/, /New exam/, /Review applications/]) expect(within(actions).getByRole('option', { name })).toBeInTheDocument()
  })

  it('remembers visited pages per user for the Recent group', async () => {
    h.user = { id: 7, fullName: 'Asha Rao', role: 'STUDENT' }
    renderAt('/student/practice')
    await waitFor(() => expect(JSON.parse(localStorage.getItem('ch_recent_7'))).toEqual([{ to: '/student/practice', label: 'Practice' }]))
  })

  it('shows the Resume Builder in the student sidebar, in the My profile group', () => {
    h.user = { id: 1, fullName: 'Asha Rao', role: 'STUDENT' }
    renderAt('/student/resume/builder')
    const nav = screen.getAllByRole('navigation', { name: 'Main navigation' })[0]
    const link = within(nav).getByRole('link', { name: 'Resume Builder' })
    expect(link).toHaveAttribute('href', '/student/resume/builder')
    expect(link).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'My Resume' })).not.toHaveAttribute('aria-current')
  })
})
