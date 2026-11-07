import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Companies from './Companies'

const h = vi.hoisted(() => ({ calls: [], items: [], total: 1, pages: 1, fail: null }))

vi.mock('../../services/jobService', () => ({
  studentJobService: {
    companies: async (p) => {
      h.calls.push(p)
      if (h.fail) throw h.fail
      return { items: h.items, page: p.page, size: 12, totalElements: h.total, totalPages: h.pages }
    },
  },
}))

const company = (id, name, over = {}) => ({ id, name, industry: 'Software', sizeRange: '51-200', headquarters: 'Hyderabad', website: 'https://acme.example', description: 'We build things.', openJobs: 2, ...over })
const renderPage = () => render(<MemoryRouter><Companies /></MemoryRouter>)

describe('Companies page', () => {
  beforeEach(() => { h.calls.length = 0; h.items = [company(1, 'Acme Corp'), company(2, 'Nimbus Labs', { openJobs: 0, industry: null })]; h.total = 2; h.pages = 1; h.fail = null })

  it('lists each company with its open roles and links to its page', async () => {
    renderPage()
    expect(await screen.findByRole('link', { name: 'Acme Corp' })).toHaveAttribute('href', '/student/companies/1')
    expect(screen.getByText('2 open')).toBeInTheDocument()
    expect(screen.getByText('0 open')).toBeInTheDocument()
    expect(screen.getByText('Industry not listed')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'View company' })).toHaveLength(2)
  })

  it('searches after a short pause and goes back to the first page', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Acme Corp')
    await user.type(screen.getByLabelText('Search'), 'nimbus')
    await waitFor(() => expect(h.calls.at(-1)).toMatchObject({ q: 'nimbus', page: 0 }), { timeout: 2000 })
  })

  it('pages through the directory', async () => {
    const user = userEvent.setup()
    h.pages = 3
    renderPage()
    await screen.findByText('Acme Corp')
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(h.calls.at(-1)).toMatchObject({ page: 1 }))
  })

  it('shows an empty state when nothing matches', async () => {
    h.items = []; h.total = 0; h.pages = 0
    renderPage()
    expect(await screen.findByText('No companies match')).toBeInTheDocument()
  })

  it('shows the server message when loading fails', async () => {
    h.fail = Object.assign(new Error('x'), { response: { status: 500, data: { message: 'Could not load companies.' } } })
    renderPage()
    expect(await screen.findByText('Could not load companies.')).toBeInTheDocument()
  })
})
