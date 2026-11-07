import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import NotificationBell from './NotificationBell'

const h = vi.hoisted(() => ({ count: 0, items: [], read: [], readAll: 0, countCalls: 0, failCount: false }))

vi.mock('../services/notificationService', () => ({
  notificationService: {
    unreadCount: async () => { h.countCalls += 1; if (h.failCount) throw new Error('offline'); return h.count },
    list: async () => ({ items: h.items, page: 0, size: 6, totalElements: h.items.length, totalPages: 1 }),
    markRead: async (id) => { h.read.push(id); return {} },
    markAllRead: async () => { h.readAll += 1 },
  },
}))

const n = (id, title, read = false, link = '/student/applications') => ({ id, type: 'X', title, message: `${title} message`, link, read, createdAt: new Date().toISOString() })

function Where() { return <output data-testid="loc">{useLocation().pathname}</output> }
const setup = () => render(
  <MemoryRouter initialEntries={['/student']}>
    <Routes><Route path="*" element={<><NotificationBell role="STUDENT" /><Where /></>} /></Routes>
  </MemoryRouter>,
)

describe('NotificationBell', () => {
  beforeEach(() => { h.count = 0; h.items = []; h.read.length = 0; h.readAll = 0; h.countCalls = 0; h.failCount = false })

  it('shows no badge when nothing is unread', async () => {
    setup()
    await waitFor(() => expect(h.countCalls).toBeGreaterThan(0))
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument()
    expect(screen.queryByText('3')).not.toBeInTheDocument()
  })

  it('shows the unread count on the bell and in its accessible name', async () => {
    h.count = 3
    setup()
    expect(await screen.findByRole('button', { name: 'Notifications, 3 unread' })).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
  })

  it('caps the badge at 9+', async () => {
    h.count = 42
    setup()
    expect(await screen.findByText('9+')).toBeInTheDocument()
  })

  it('survives a failing poll without breaking the page', async () => {
    h.failCount = true
    setup()
    await waitFor(() => expect(h.countCalls).toBeGreaterThan(0))
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument()
  })

  it('opens a dropdown with the latest notifications and a link to the full page', async () => {
    h.count = 1
    h.items = [n(1, 'Interview scheduled', false), n(2, 'Application received', true)]
    const user = userEvent.setup()
    setup()
    await user.click(await screen.findByRole('button', { name: /Notifications/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Notifications' })
    expect(await within(dialog).findByText('Interview scheduled')).toBeInTheDocument()
    expect(within(dialog).getByText('Application received')).toBeInTheDocument()
    expect(within(dialog).getByRole('link', { name: 'View all notifications' })).toHaveAttribute('href', '/student/notifications')
  })

  it('shows an all-caught-up state when empty', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(await screen.findByRole('button', { name: 'Notifications' }))
    expect(await screen.findByText(/all caught up/i)).toBeInTheDocument()
  })

  it('marks an unread item read, lowers the badge and opens its page', async () => {
    h.count = 1
    h.items = [n(7, 'Shortlisted!', false, '/student/applications')]
    const user = userEvent.setup()
    setup()
    await user.click(await screen.findByRole('button', { name: /Notifications/ }))
    await user.click(await screen.findByText('Shortlisted!'))
    await waitFor(() => expect(h.read).toEqual([7]))
    expect(screen.getByTestId('loc')).toHaveTextContent('/student/applications')
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument() // badge cleared
  })

  it('does not call mark-read for an item that is already read', async () => {
    h.items = [n(8, 'Old news', true, '/student')]
    const user = userEvent.setup()
    setup()
    await user.click(await screen.findByRole('button', { name: 'Notifications' }))
    await user.click(await screen.findByText('Old news'))
    expect(h.read).toHaveLength(0)
  })

  it('marks everything read', async () => {
    h.count = 2
    h.items = [n(1, 'A', false), n(2, 'B', false)]
    const user = userEvent.setup()
    setup()
    await user.click(await screen.findByRole('button', { name: /Notifications/ }))
    await user.click(await screen.findByRole('button', { name: /Mark all read/ }))
    await waitFor(() => expect(h.readAll).toBe(1))
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument()
  })

  it('closes on Escape', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(await screen.findByRole('button', { name: 'Notifications' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
