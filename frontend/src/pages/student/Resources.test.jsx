import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import StudentResources from './Resources'

const h = vi.hoisted(() => ({ calls: [], items: [], pages: 1, error: null }))
vi.mock('../../services/phase9Service', () => ({
  resourceService: {
    list: async (p) => {
      h.calls.push(p)
      if (h.error) throw h.error
      return { items: h.items, page: p.page, size: 12, totalElements: h.items.length, totalPages: h.pages }
    },
  },
}))

const apiError = (status, message) => Object.assign(new Error(message), { response: { status, data: { message } } })
const res = (id, over = {}) => ({ id, title: `Resource ${id}`, description: `About resource ${id}`, url: `https://example.com/${id}`, category: 'CODING', createdAt: '2026-10-01T00:00:00Z', ...over })
const last = () => h.calls.at(-1)

beforeEach(() => { h.calls.length = 0; h.items = [res(1)]; h.pages = 1; h.error = null })

describe('Student resources page', () => {
  it('shows each resource with its title, description, category and an Open link', async () => {
    h.items = [res(1), res(2, { category: 'COMPANY_PREP' })]
    render(<StudentResources />)
    const card = await screen.findByRole('article', { name: 'Resource 1' })
    expect(within(card).getByText('About resource 1')).toBeInTheDocument()
    expect(within(card).getByText('Coding practice')).toBeInTheDocument()
    expect(within(screen.getByRole('article', { name: 'Resource 2' })).getByText('Company preparation')).toBeInTheDocument()
    const open = within(card).getByRole('link', { name: 'Open Resource 1 (opens in a new tab)' })
    expect(open).toHaveAttribute('href', 'https://example.com/1')
    expect(open).toHaveAttribute('target', '_blank')
    expect(open).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('asks for the first page of everything to begin with', async () => {
    render(<StudentResources />)
    await screen.findByRole('article', { name: 'Resource 1' })
    expect(h.calls).toEqual([{ page: 0, size: 12 }])
  })

  it('offers All and the six categories with friendly names, All being pressed at first', async () => {
    render(<StudentResources />)
    await screen.findByRole('article', { name: 'Resource 1' })
    const group = screen.getByRole('group', { name: 'Category' })
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(
      ['All', 'General', 'Aptitude', 'Coding practice', 'Interview preparation', 'Resume and profile', 'Company preparation'])
    expect(within(group).getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('filters by category using the server value and goes back to page one', async () => {
    h.pages = 3
    const user = userEvent.setup()
    render(<StudentResources />)
    await screen.findByText('Page 1 of 3')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(last()).toEqual({ page: 1, size: 12 }))
    await user.click(screen.getByRole('button', { name: 'Interview preparation' }))
    await waitFor(() => expect(last()).toEqual({ category: 'INTERVIEW', page: 0, size: 12 }))
    expect(screen.getByRole('button', { name: 'Interview preparation' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'false')
    await user.click(screen.getByRole('button', { name: 'All' }))
    await waitFor(() => expect(last()).toEqual({ page: 0, size: 12 }))
  })

  it('searches after a short pause, not on every keystroke', async () => {
    const user = userEvent.setup()
    render(<StudentResources />)
    await screen.findByRole('article', { name: 'Resource 1' })
    await user.type(screen.getByRole('searchbox'), 'dsa')
    await waitFor(() => expect(last()).toEqual({ q: 'dsa', page: 0, size: 12 }))
    expect(h.calls.filter((p) => p.q).map((p) => p.q)).toEqual(['dsa'])
  })

  it('pages with Previous and Next', async () => {
    h.pages = 2
    const user = userEvent.setup()
    render(<StudentResources />)
    await screen.findByText('Page 1 of 2')
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await screen.findByText('Page 2 of 2')
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
    expect(last().page).toBe(1)
  })

  it('only turns http(s) URLs into links', async () => {
    h.items = [
      res(1, { url: 'javascript:alert(1)' }),
      res(2, { url: 'data:text/html,<script>alert(1)</script>' }),
      res(3, { url: 'ftp://files.example.com/x' }),
      res(4, { url: null }),
      res(5, { url: 'http://plain.example.com/guide' }),
    ]
    const { container } = render(<StudentResources />)
    await screen.findByRole('article', { name: 'Resource 1' })
    for (const id of [1, 2, 3, 4]) {
      const card = screen.getByRole('article', { name: `Resource ${id}` })
      expect(within(card).queryByRole('link')).not.toBeInTheDocument()
      expect(within(card).getByText('No link available')).toBeInTheDocument()
    }
    expect(within(screen.getByRole('article', { name: 'Resource 5' })).getByRole('link')).toHaveAttribute('href', 'http://plain.example.com/guide')
    expect(container.querySelectorAll('a')).toHaveLength(1)
  })

  it('shows an unknown category as it came', async () => {
    h.items = [res(1, { category: 'NEW_THING' })]
    render(<StudentResources />)
    expect(await screen.findByText('NEW_THING')).toBeInTheDocument()
  })

  it('says so when there are no resources at all', async () => {
    h.items = []
    render(<StudentResources />)
    expect(await screen.findByText('No resources found')).toBeInTheDocument()
    expect(screen.getByText(/has not added any resources yet/)).toBeInTheDocument()
  })

  it('says so when nothing matches the filter', async () => {
    const user = userEvent.setup()
    render(<StudentResources />)
    await screen.findByRole('article', { name: 'Resource 1' })
    h.items = []
    await user.click(screen.getByRole('button', { name: 'Aptitude' }))
    expect(await screen.findByText(/Nothing matches your search/)).toBeInTheDocument()
  })

  it('shows the error and recovers on retry', async () => {
    h.error = apiError(500, 'Resources are unavailable right now.')
    const user = userEvent.setup()
    render(<StudentResources />)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Resources are unavailable right now.')
    h.error = null
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('article', { name: 'Resource 1' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
