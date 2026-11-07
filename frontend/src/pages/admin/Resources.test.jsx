import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Resources, { RESOURCE_CATEGORIES, toResourceBody } from './Resources'

const h = vi.hoisted(() => ({
  rows: [], totalPages: 1, calls: [], created: [], updated: [], removed: [], toasts: [],
  listFail: null, saveFail: null, removeFail: null, hang: false,
}))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: (m) => h.toasts.push(['ok', m]), error: (m) => h.toasts.push(['err', m]), info: () => {} }) }))
vi.mock('../../services/phase9Service', () => ({
  resourceService: {
    list: async (p) => {
      h.calls.push(p)
      if (h.hang) return new Promise(() => {})
      if (h.listFail) { const f = h.listFail; h.listFail = null; throw f }
      return { items: h.rows, page: p.page, size: 20, totalElements: h.rows.length, totalPages: h.totalPages }
    },
    create: async (b) => { if (h.saveFail) throw h.saveFail; h.created.push(b); return { id: 99, ...b } },
    update: async (id, b) => { if (h.saveFail) throw h.saveFail; h.updated.push([id, b]); return { id, ...b } },
    remove: async (id) => { if (h.removeFail) throw h.removeFail; h.removed.push(id); return {} },
  },
}))

const apiError = (status, message, fieldErrors = []) => Object.assign(new Error('x'), { response: { status, data: { message, fieldErrors } } })
const res = (over = {}) => ({
  id: 1, title: 'Aptitude practice set', description: 'Quant and logic questions.', url: 'https://practice.example.com/aptitude', category: 'APTITUDE',
  createdAt: '2026-09-20T10:00:00Z', ...over,
})
const reset = () => {
  h.rows = [res()]; h.totalPages = 1; h.calls.length = 0; h.created.length = 0; h.updated.length = 0; h.removed.length = 0; h.toasts.length = 0
  h.listFail = null; h.saveFail = null; h.removeFail = null; h.hang = false
}
const last = () => h.calls.at(-1)
const openAdd = async (user) => {
  await user.click(await screen.findByRole('button', { name: 'Add resource' }))
  return screen.getByRole('dialog', { name: 'Add resource' })
}
const fillValid = async (user, dialog, over = {}) => {
  await user.type(within(dialog).getByLabelText('Title'), over.title ?? 'LeetCode')
  await user.type(within(dialog).getByLabelText('Link'), over.url ?? 'https://leetcode.com')
}

describe('helpers', () => {
  it('exports the categories with friendly labels', () => {
    expect(RESOURCE_CATEGORIES.map((c) => c.value)).toEqual(['GENERAL', 'APTITUDE', 'CODING', 'INTERVIEW', 'RESUME', 'COMPANY_PREP'])
    expect(RESOURCE_CATEGORIES.find((c) => c.value === 'COMPANY_PREP').label).toBe('Company prep')
  })
  it('toResourceBody trims and nulls a blank description', () => {
    expect(toResourceBody({ title: ' T ', description: '  ', url: ' https://a.io ', category: 'CODING' })).toEqual({ title: 'T', description: null, url: 'https://a.io', category: 'CODING' })
  })
})

describe('Resources page: list', () => {
  beforeEach(reset)

  it('shows title, description, friendly category and added date', async () => {
    h.rows = [res(), res({ id: 2, title: 'Prep for Acme', category: 'COMPANY_PREP', description: null })]
    render(<Resources />)
    const row = await screen.findByRole('row', { name: /Aptitude practice set/ })
    expect(within(row).getByText('Quant and logic questions.')).toBeInTheDocument()
    expect(within(row).getByText('Aptitude')).toBeInTheDocument()
    expect(within(screen.getByRole('row', { name: /Prep for Acme/ })).getByText('Company prep')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Category' })).toHaveAttribute('scope', 'col')
  })

  it('renders http(s) links as external anchors that open safely in a new tab', async () => {
    h.rows = [res({ id: 1, url: 'https://practice.example.com/aptitude' }), res({ id: 2, title: 'Plain http', url: 'http://old.example.com/x' })]
    render(<Resources />)
    const a = await screen.findByRole('link', { name: /Aptitude practice set/ })
    expect(a).toHaveAttribute('href', 'https://practice.example.com/aptitude')
    expect(a).toHaveAttribute('target', '_blank')
    expect(a).toHaveAttribute('rel', 'noopener noreferrer')
    expect(a).toHaveAccessibleName('Aptitude practice set (opens in a new tab)')
    expect(screen.getByRole('link', { name: /Plain http/ })).toHaveAttribute('href', 'http://old.example.com/x')
  })

  it.each([['javascript:alert(1)'], ['data:text/html,<b>x</b>'], ['ftp://files.example.com/a'], ['//evil.example.com'], ['not a url']])('shows %s as plain text, never as a link', async (url) => {
    h.rows = [res({ title: 'Odd one', url })]
    render(<Resources />)
    const row = await screen.findByRole('row', { name: /Odd one/ })
    expect(within(row).queryByRole('link')).not.toBeInTheDocument()
    expect(row.querySelector('a')).toBeNull()
    expect(within(row).getByText(/not a web link/)).toBeInTheDocument()
    expect(row).toHaveTextContent(url)
  })

  it('loads with no filters, then filters by category and search (debounced), resetting to page 1', async () => {
    h.totalPages = 3
    const user = userEvent.setup()
    render(<Resources />)
    await screen.findByText('Page 1 of 3')
    expect(h.calls[0]).toEqual({ category: '', q: '', page: 0, size: 20 })
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(last().page).toBe(1))
    await user.selectOptions(screen.getByLabelText('Category'), 'CODING')
    await waitFor(() => expect(last()).toEqual({ category: 'CODING', q: '', page: 0, size: 20 }))
    const before = h.calls.length
    await user.type(screen.getByRole('searchbox'), ' dsa ')
    expect(h.calls.length).toBe(before)
    await waitFor(() => expect(last()).toEqual({ category: 'CODING', q: 'dsa', page: 0, size: 20 }))
  })

  it('offers all categories in the filter', async () => {
    render(<Resources />)
    const select = await screen.findByLabelText('Category')
    expect(within(select).getAllByRole('option')).toHaveLength(RESOURCE_CATEGORIES.length + 1)
    expect(within(select).getByRole('option', { name: 'All categories' })).toHaveValue('')
  })

  it('distinguishes an empty library from an empty search', async () => {
    h.rows = []
    const user = userEvent.setup()
    render(<Resources />)
    expect(await screen.findByText('No resources yet')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Category'), 'RESUME')
    expect(await screen.findByText('No matching resources')).toBeInTheDocument()
  })

  it('shows a loading state', () => {
    h.hang = true
    render(<Resources />)
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
  })

  it('shows the error with retry', async () => {
    h.listFail = apiError(500, 'Resources are unavailable.')
    const user = userEvent.setup()
    render(<Resources />)
    expect(await screen.findByText('Resources are unavailable.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Aptitude practice set')).toBeInTheDocument()
  })
})

describe('Resources page: add', () => {
  beforeEach(reset)

  it('starts with the General category and requires a title and a link', async () => {
    const user = userEvent.setup()
    render(<Resources />)
    const dialog = await openAdd(user)
    expect(within(dialog).getByLabelText('Category')).toHaveValue('GENERAL')
    await user.click(within(dialog).getByRole('button', { name: 'Add resource' }))
    expect(await within(dialog).findByText('Enter a title')).toBeInTheDocument()
    expect(within(dialog).getByText('Enter the link')).toBeInTheDocument()
    expect(h.created).toHaveLength(0)
  })

  it.each([['example.com'], ['ftp://files.example.com'], ['javascript:alert(1)'], ['https://exa mple.com'], ['https://a.com/<b>'], ['https://a.com/>']])('rejects the link %s', async (url) => {
    const user = userEvent.setup()
    render(<Resources />)
    const dialog = await openAdd(user)
    await user.type(within(dialog).getByLabelText('Title'), 'Thing')
    fireEvent.change(within(dialog).getByLabelText('Link'), { target: { value: url } })
    await user.click(within(dialog).getByRole('button', { name: 'Add resource' }))
    expect(await within(dialog).findByText('Must start with http:// or https://')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Link')).toHaveAccessibleDescription('Must start with http:// or https://')
    expect(h.created).toHaveLength(0)
  })

  it.each([['http://example.com'], ['https://example.com/a/b?x=1#top']])('accepts the link %s', async (url) => {
    const user = userEvent.setup()
    render(<Resources />)
    const dialog = await openAdd(user)
    await fillValid(user, dialog, { url })
    await user.click(within(dialog).getByRole('button', { name: 'Add resource' }))
    await waitFor(() => expect(h.created).toHaveLength(1))
    expect(h.created[0].url).toBe(url)
  })

  it('enforces length limits and rejects < and > in text', async () => {
    const user = userEvent.setup()
    render(<Resources />)
    const dialog = await openAdd(user)
    fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: 'a'.repeat(151) } })
    fireEvent.change(within(dialog).getByLabelText('Link'), { target: { value: `https://a.com/${'b'.repeat(250)}` } })
    fireEvent.change(within(dialog).getByLabelText('Description (optional)'), { target: { value: 'c'.repeat(2001) } })
    await user.click(within(dialog).getByRole('button', { name: 'Add resource' }))
    expect(await within(dialog).findByText('At most 150 characters')).toBeInTheDocument()
    expect(within(dialog).getByText('At most 255 characters')).toBeInTheDocument()
    expect(within(dialog).getByText('At most 2000 characters')).toBeInTheDocument()
    fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: '<b>x</b>' } })
    fireEvent.change(within(dialog).getByLabelText('Link'), { target: { value: 'https://a.com' } })
    fireEvent.change(within(dialog).getByLabelText('Description (optional)'), { target: { value: 'x > y' } })
    await user.click(within(dialog).getByRole('button', { name: 'Add resource' }))
    expect(await within(dialog).findAllByText('Must not contain < or >')).toHaveLength(2)
    expect(h.created).toHaveLength(0)
  })

  it('sends the exact body (null description), closes, toasts and reloads', async () => {
    const user = userEvent.setup()
    render(<Resources />)
    const dialog = await openAdd(user)
    await fillValid(user, dialog, { title: '  LeetCode ', url: 'https://leetcode.com/problemset' })
    await user.selectOptions(within(dialog).getByLabelText('Category'), 'CODING')
    await screen.findByText('Aptitude practice set')
    const before = h.calls.length
    await user.click(within(dialog).getByRole('button', { name: 'Add resource' }))
    await waitFor(() => expect(h.created).toHaveLength(1))
    expect(h.created[0]).toEqual({ title: 'LeetCode', description: null, url: 'https://leetcode.com/problemset', category: 'CODING' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(h.toasts).toContainEqual(['ok', 'Resource added.'])
    await waitFor(() => expect(h.calls.length).toBeGreaterThan(before))
  })

  it('sends a description when given', async () => {
    const user = userEvent.setup()
    render(<Resources />)
    const dialog = await openAdd(user)
    await fillValid(user, dialog)
    await user.type(within(dialog).getByLabelText('Description (optional)'), 'Daily practice.')
    await user.click(within(dialog).getByRole('button', { name: 'Add resource' }))
    await waitFor(() => expect(h.created).toHaveLength(1))
    expect(h.created[0].description).toBe('Daily practice.')
  })

  it('maps server field errors and keeps the dialog open', async () => {
    h.saveFail = apiError(400, 'Validation failed', [{ field: 'url', message: 'This link is already listed' }])
    const user = userEvent.setup()
    render(<Resources />)
    const dialog = await openAdd(user)
    await fillValid(user, dialog)
    await user.click(within(dialog).getByRole('button', { name: 'Add resource' }))
    await within(dialog).findByText('This link is already listed')
    expect(within(dialog).getByLabelText('Link')).toHaveAccessibleDescription('This link is already listed')
    expect(screen.getByRole('dialog', { name: 'Add resource' })).toBeInTheDocument()
  })

  it('shows a general server error as a banner', async () => {
    h.saveFail = apiError(500, 'Could not save right now.')
    const user = userEvent.setup()
    render(<Resources />)
    const dialog = await openAdd(user)
    await fillValid(user, dialog)
    await user.click(within(dialog).getByRole('button', { name: 'Add resource' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Could not save right now.')
  })
})

describe('Resources page: edit and delete', () => {
  beforeEach(reset)

  it('prefills the form and saves through update', async () => {
    const user = userEvent.setup()
    render(<Resources />)
    await user.click(await screen.findByRole('button', { name: 'Edit Aptitude practice set' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit resource' })
    expect(within(dialog).getByLabelText('Title')).toHaveValue('Aptitude practice set')
    expect(within(dialog).getByLabelText('Link')).toHaveValue('https://practice.example.com/aptitude')
    expect(within(dialog).getByLabelText('Category')).toHaveValue('APTITUDE')
    expect(within(dialog).getByLabelText('Description (optional)')).toHaveValue('Quant and logic questions.')
    await user.selectOptions(within(dialog).getByLabelText('Category'), 'INTERVIEW')
    await user.clear(within(dialog).getByLabelText('Description (optional)'))
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(h.updated).toHaveLength(1))
    expect(h.updated[0]).toEqual([1, { title: 'Aptitude practice set', description: null, url: 'https://practice.example.com/aptitude', category: 'INTERVIEW' }])
    expect(h.created).toHaveLength(0)
    expect(h.toasts).toContainEqual(['ok', 'Resource updated.'])
  })

  it('asks before deleting and sends nothing when cancelled', async () => {
    const user = userEvent.setup()
    render(<Resources />)
    await user.click(await screen.findByRole('button', { name: 'Delete Aptitude practice set' }))
    const dialog = screen.getByRole('dialog', { name: 'Delete this resource?' })
    expect(within(dialog).getByText(/no longer be shown to students/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(h.removed).toHaveLength(0)
  })

  it('deletes after confirmation, toasts and reloads', async () => {
    const user = userEvent.setup()
    render(<Resources />)
    await user.click(await screen.findByRole('button', { name: 'Delete Aptitude practice set' }))
    const before = h.calls.length
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete resource' }))
    await waitFor(() => expect(h.removed).toEqual([1]))
    expect(h.toasts).toContainEqual(['ok', 'Resource deleted.'])
    await waitFor(() => expect(h.calls.length).toBeGreaterThan(before))
  })

  it('reports a failed delete with the server message', async () => {
    h.removeFail = apiError(404, 'That resource no longer exists.')
    const user = userEvent.setup()
    render(<Resources />)
    await user.click(await screen.findByRole('button', { name: 'Delete Aptitude practice set' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete resource' }))
    await waitFor(() => expect(h.toasts).toContainEqual(['err', 'That resource no longer exists.']))
  })
})
