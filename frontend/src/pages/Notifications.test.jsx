import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Notifications from './Notifications'

const h = vi.hoisted(() => ({ pages: [], calls: [], read: [], readAll: 0 }))

vi.mock('../services/notificationService', () => ({
  notificationService: {
    list: async (p) => { h.calls.push(p); return h.pages[p.page] || { items: [], page: p.page, totalPages: 1 } },
    markRead: async (id) => { h.read.push(id); return {} },
    markAllRead: async () => { h.readAll += 1 },
  },
}))

const n = (id, title, read = false, link = '/student/interviews') => ({ id, type: 'X', title, message: `${title} details`, link, read, createdAt: new Date().toISOString() })
function Where() { return <output data-testid="loc">{useLocation().pathname}</output> }
const renderPage = () => render(<MemoryRouter initialEntries={['/student/notifications']}><Routes><Route path="*" element={<><Notifications /><Where /></>} /></Routes></MemoryRouter>)

describe('Notifications page', () => {
  beforeEach(() => { h.pages = []; h.calls.length = 0; h.read.length = 0; h.readAll = 0 })

  it('shows an empty state', async () => {
    renderPage()
    expect(await screen.findByText('No notifications yet')).toBeInTheDocument()
  })

  it('lists notifications and marks unread ones for screen readers', async () => {
    h.pages = [{ items: [n(1, 'Interview scheduled', false), n(2, 'Welcome', true)], page: 0, totalPages: 1 }]
    renderPage()
    expect(await screen.findByText('Interview scheduled')).toBeInTheDocument()
    expect(screen.getByText('(unread)')).toBeInTheDocument()
    expect(screen.getByText('Welcome details')).toBeInTheDocument()
  })

  it('opening one marks it read and goes to its page', async () => {
    h.pages = [{ items: [n(5, 'Interview scheduled', false, '/student/interviews')], page: 0, totalPages: 1 }]
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByText('Interview scheduled'))
    await waitFor(() => expect(h.read).toEqual([5]))
    expect(screen.getByTestId('loc')).toHaveTextContent('/student/interviews')
  })

  it('switches to the unread tab and re-queries', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('No notifications yet')
    await user.click(screen.getByRole('tab', { name: 'Unread' }))
    await waitFor(() => expect(h.calls.at(-1)).toMatchObject({ unreadOnly: true, page: 0 }))
    expect(await screen.findByText('Nothing unread')).toBeInTheDocument()
  })

  it('loads more pages on request', async () => {
    h.pages = [
      { items: [n(1, 'First')], page: 0, totalPages: 2 },
      { items: [n(2, 'Second')], page: 1, totalPages: 2 },
    ]
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('First')
    await user.click(screen.getByRole('button', { name: 'Load more' }))
    expect(await screen.findByText('Second')).toBeInTheDocument()
    expect(screen.getByText('First')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument()
  })

  it('marks all as read', async () => {
    h.pages = [{ items: [n(1, 'A'), n(2, 'B')], page: 0, totalPages: 1 }]
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('A details')
    await user.click(screen.getByRole('button', { name: /Mark all as read/ }))
    await waitFor(() => expect(h.readAll).toBe(1))
  })
})
