import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AnnouncementsPanel from './AnnouncementsPanel'

const h = vi.hoisted(() => ({ items: [], fail: false, calls: 0 }))
vi.mock('../services/phase9Service', () => ({
  announcementService: { mine: async () => { h.calls += 1; if (h.fail) throw new Error('boom'); return h.items } },
}))

const hoursAgo = (n) => new Date(Date.now() - n * 3600000).toISOString()
const make = (id, over = {}) => ({ id, title: `Notice ${id}`, body: `Body of notice ${id}`, audience: 'ALL', pinned: false, expiresAt: null, createdAt: hoursAgo(id), expired: false, ...over })

describe('AnnouncementsPanel', () => {
  beforeEach(() => { h.items = []; h.fail = false; h.calls = 0 })

  it('lists announcements with their text and relative time', async () => {
    h.items = [make(2)]
    render(<AnnouncementsPanel />)
    expect(await screen.findByRole('heading', { name: 'Announcements' })).toBeInTheDocument()
    expect(screen.getByText('Notice 2')).toBeInTheDocument()
    expect(screen.getByText('Body of notice 2')).toBeInTheDocument()
    expect(screen.getByText('2 h ago')).toBeInTheDocument()
  })

  it('marks pinned announcements with text, not only an icon', async () => {
    h.items = [make(1, { pinned: true }), make(2)]
    render(<AnnouncementsPanel />)
    await screen.findByText('Notice 1')
    const pinned = screen.getByText('Notice 1').closest('li')
    const other = screen.getByText('Notice 2').closest('li')
    expect(within(pinned).getByText('Pinned')).toBeInTheDocument()
    expect(within(other).queryByText('Pinned')).not.toBeInTheDocument()
  })

  it('shows markup in an announcement as plain text', async () => {
    h.items = [make(1, { body: '<script>alert(1)</script>hello' })]
    const { container } = render(<AnnouncementsPanel />)
    expect(await screen.findByText('<script>alert(1)</script>hello')).toBeInTheDocument()
    expect(container.querySelector('script')).toBeNull()
  })

  it('collapses to three and expands with "Show all (N)"', async () => {
    h.items = [1, 2, 3, 4, 5].map((i) => make(i))
    const user = userEvent.setup()
    render(<AnnouncementsPanel />)
    await screen.findByText('Notice 1')
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    expect(screen.queryByText('Notice 4')).not.toBeInTheDocument()

    const toggle = screen.getByRole('button', { name: 'Show all (5)' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    expect(screen.getAllByRole('listitem')).toHaveLength(5)
    expect(screen.getByRole('button', { name: 'Show fewer' })).toHaveAttribute('aria-expanded', 'true')

    await user.click(screen.getByRole('button', { name: 'Show fewer' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
  })

  it('has no toggle when there are three or fewer', async () => {
    h.items = [make(1), make(2), make(3)]
    render(<AnnouncementsPanel />)
    await screen.findByText('Notice 3')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('renders nothing while loading and when there are no announcements', async () => {
    const { container } = render(<AnnouncementsPanel />)
    expect(container).toBeEmptyDOMElement() // still loading
    await waitFor(() => expect(h.calls).toBe(1))
    await Promise.resolve()
    expect(container).toBeEmptyDOMElement()
  })

  it('fails silently', async () => {
    h.fail = true
    const { container } = render(<AnnouncementsPanel />)
    await waitFor(() => expect(h.calls).toBe(1))
    await Promise.resolve()
    expect(container).toBeEmptyDOMElement()
  })
})
