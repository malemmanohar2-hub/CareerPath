import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LiveNotificationsProvider, useLive } from './LiveNotifications'
import NotificationBell from './NotificationBell'
import useDocumentTitle from '../hooks/useDocumentTitle'
import { ALERTS_KEY } from '../utils/desktopAlerts'

const h = vi.hoisted(() => ({ polled: 0, items: [], read: [], listCalls: 0 }))

vi.mock('../services/notificationService', () => ({
  notificationService: {
    unreadCount: async () => h.polled,
    list: async () => { h.listCalls += 1; return { items: h.items, page: 0, size: 6, totalElements: h.items.length, totalPages: 1 } },
    markRead: async (id) => { h.read.push(id); return {} },
    markAllRead: async () => {},
  },
}))

class FakeSource {
  static all = []
  constructor() { this.listeners = {}; FakeSource.all.push(this) }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn) }
  close() {}
  emit(type, data) { (this.listeners[type] || []).forEach((fn) => fn({ data: JSON.stringify(data) })) }
}
const stream = () => FakeSource.all.at(-1)
const n = (id, over = {}) => ({ id, type: 'EXAM_ASSIGNED', title: `Exam ${id}`, message: `Message ${id}`, link: '/student/exams', read: false, createdAt: new Date().toISOString(), ...over })

function Probe() {
  const live = useLive()
  useDocumentTitle('Dashboard')
  return <output data-testid="probe">{String(live.connected)}|{String(live.unread)}</output>
}
function Where() { return <output data-testid="loc">{useLocation().pathname}</output> }

const mount = () => render(
  <MemoryRouter initialEntries={['/student']}>
    <Routes><Route path="*" element={<LiveNotificationsProvider><NotificationBell role="STUDENT" /><Probe /><Where /></LiveNotificationsProvider>} /></Routes>
  </MemoryRouter>,
)

const setup = async () => { const r = mount(); await act(async () => {}); return r } // lets the first poll settle

describe('live notifications', () => {
  beforeEach(() => { FakeSource.all = []; globalThis.EventSource = FakeSource; h.polled = 0; h.items = []; h.read = []; h.listCalls = 0; document.title = '' })
  afterEach(() => { delete globalThis.EventSource })

  it('reports the stream state through useLive', async () => {
    await setup()
    expect(screen.getByTestId('probe')).toHaveTextContent('false|null')
    act(() => stream().emit('ready', { unread: 4 }))
    expect(screen.getByTestId('probe')).toHaveTextContent('true|4')
  })

  it('useLive outside a provider says "not connected"', () => {
    function Alone() { return <output data-testid="alone">{String(useLive().connected)}</output> }
    render(<Alone />)
    expect(screen.getByTestId('alone')).toHaveTextContent('false')
  })

  it('shows the live dot and uses the live unread count on the bell', async () => {
    h.polled = 1
    await setup()
    expect(screen.queryByTestId('live-dot')).not.toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Notifications, 1 unread' })).toBeInTheDocument()
    act(() => stream().emit('ready', { unread: 3 }))
    expect(screen.getByRole('button', { name: 'Notifications, 3 unread, live' })).toBeInTheDocument()
    expect(screen.getByTestId('live-dot')).toBeInTheDocument()
    act(() => stream().emit('unread', { count: 7 }))
    expect(screen.getByRole('button', { name: 'Notifications, 7 unread, live' })).toBeInTheDocument()
  })

  it('goes back to the polled number when the stream drops', async () => {
    h.polled = 2
    await setup()
    await screen.findByRole('button', { name: 'Notifications, 2 unread' })
    act(() => stream().emit('ready', { unread: 5 }))
    expect(screen.getByRole('button', { name: /5 unread, live/ })).toBeInTheDocument()
    act(() => stream().onerror(new Event('error')))
    expect(screen.getByRole('button', { name: 'Notifications, 2 unread' })).toBeInTheDocument()
    expect(screen.queryByTestId('live-dot')).not.toBeInTheDocument()
  })

  it('shows a toast for each live notification and opens it: marks it read and navigates', async () => {
    const user = userEvent.setup()
    await setup()
    act(() => stream().emit('ready', { unread: 1 }))
    act(() => stream().emit('notification', n(21, { title: 'Exam assigned', message: 'Backend screening' })))
    const toast = await screen.findByTestId('live-toast')
    expect(within(toast).getByText('Exam assigned')).toBeInTheDocument()
    await user.click(within(toast).getByRole('button', { name: /^Exam assigned/ }))
    await waitFor(() => expect(h.read).toEqual([21]))
    expect(screen.getByTestId('loc')).toHaveTextContent('/student/exams')
    expect(screen.queryByTestId('live-toast')).not.toBeInTheDocument()
    expect(screen.getByTestId('probe')).toHaveTextContent('true|0')
  })

  it('does not show the same notification twice and keeps at most four', async () => {
    await setup()
    act(() => stream().emit('notification', n(1)))
    act(() => stream().emit('notification', n(1)))
    expect(screen.getAllByTestId('live-toast')).toHaveLength(1)
    for (let i = 2; i <= 7; i++) act(() => stream().emit('notification', n(i)))
    expect(screen.getAllByTestId('live-toast')).toHaveLength(4)
    expect(screen.getByText('Exam 7')).toBeInTheDocument()
  })

  it('reloads the open dropdown when a notification arrives', async () => {
    const user = userEvent.setup()
    await setup()
    act(() => stream().emit('ready', { unread: 0 }))
    await user.click(await screen.findByRole('button', { name: /Notifications/ }))
    await screen.findByText(/all caught up/i)
    const before = h.listCalls
    h.items = [n(30, { title: 'Fresh arrival' })]
    act(() => stream().emit('notification', n(30, { title: 'Fresh arrival' })))
    const dialog = screen.getByRole('dialog', { name: 'Notifications' })
    expect(await within(dialog).findByText('Fresh arrival')).toBeInTheDocument()
    expect(h.listCalls).toBeGreaterThan(before)
  })

  it('prefixes the tab title with the unread count while live', async () => {
    await setup()
    expect(document.title).toBe('Dashboard | CampusHire')
    act(() => stream().emit('ready', { unread: 3 }))
    expect(document.title).toBe('(3) Dashboard | CampusHire')
    act(() => stream().emit('unread', { count: 0 }))
    expect(document.title).toBe('Dashboard | CampusHire')
  })
})

describe('live notifications: desktop alerts', () => {
  const shown = []
  class FakeNotification {
    static permission = 'granted'
    constructor(title, options) { this.title = title; this.options = options; this.close = vi.fn(); shown.push(this) }
  }
  const hide = (hidden) => Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })

  beforeEach(() => {
    FakeSource.all = []; globalThis.EventSource = FakeSource; h.polled = 0; h.items = []; h.read = []; h.listCalls = 0
    shown.length = 0
    vi.stubGlobal('Notification', FakeNotification)
    localStorage.setItem(ALERTS_KEY, '1')
    hide(true)
  })
  afterEach(() => { delete globalThis.EventSource; vi.unstubAllGlobals(); delete document.hidden; localStorage.clear() })

  it('shows an OS notification for a live notification while the tab is hidden, and clicking it opens the link', async () => {
    await setup()
    act(() => stream().emit('notification', n(5, { title: 'Exam assigned', message: 'Backend screening', link: '/student/exams' })))
    expect(shown).toHaveLength(1)
    expect(shown[0].title).toBe('Exam assigned')
    expect(shown[0].options).toMatchObject({ body: 'Backend screening', tag: '5' })
    expect(screen.getByTestId('loc')).toHaveTextContent('/student')
    vi.spyOn(window, 'focus').mockImplementation(() => {})
    act(() => shown[0].onclick())
    expect(screen.getByTestId('loc')).toHaveTextContent('/student/exams')
    expect(shown[0].close).toHaveBeenCalled()
  })

  it('does not show one while the tab is visible (the in-app toast is enough), and still shows the toast', async () => {
    hide(false)
    await setup()
    act(() => stream().emit('notification', n(6)))
    expect(shown).toHaveLength(0)
    expect(screen.getAllByTestId('live-toast')).toHaveLength(1)
  })

  it('does not show one when the person has not opted in', async () => {
    localStorage.removeItem(ALERTS_KEY)
    await setup()
    act(() => stream().emit('notification', n(7)))
    expect(shown).toHaveLength(0)
  })

  it('shows each notification once even if the server sends it twice', async () => {
    await setup()
    act(() => stream().emit('notification', n(8)))
    act(() => stream().emit('notification', n(8)))
    expect(shown).toHaveLength(1)
  })
})

