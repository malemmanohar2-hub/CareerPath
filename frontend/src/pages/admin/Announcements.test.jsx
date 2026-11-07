import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Announcements, { preview, toAnnouncementBody } from './Announcements'

const h = vi.hoisted(() => ({
  rows: [], totalPages: 1, calls: [], created: [], updated: [], removed: [], toasts: [],
  listFail: null, saveFail: null, removeFail: null, hang: false,
}))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: (m) => h.toasts.push(['ok', m]), error: (m) => h.toasts.push(['err', m]), info: () => {} }) }))
vi.mock('../../services/phase9Service', () => ({
  announcementService: {
    adminList: async (p) => {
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
const pad = (n) => String(n).padStart(2, '0')
const localValue = (days, hh = 10) => { const d = new Date(Date.now() + days * 86400000); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(hh)}:00` }
const note = (over = {}) => ({
  id: 1, title: 'Campus drive on Friday', body: 'All final-year students should report to the main hall by 9 AM.', audience: 'STUDENTS', pinned: false,
  expiresAt: null, expired: false, createdAt: '2026-10-01T09:30:00Z', ...over,
})
const openNew = async (user) => {
  await user.click(await screen.findByRole('button', { name: 'New announcement' }))
  return screen.getByRole('dialog', { name: 'New announcement' })
}
const fill = async (user, dialog, { title = 'Holiday notice', body = 'Office is closed on Monday.' } = {}) => {
  if (title) await user.type(within(dialog).getByLabelText('Title'), title)
  if (body) await user.type(within(dialog).getByLabelText('Message'), body)
}

describe('helpers', () => {
  it('preview collapses whitespace and cuts long text with an ellipsis', () => {
    expect(preview('  a \n\n b ')).toBe('a b')
    expect(preview('x'.repeat(30), 10)).toBe(`${'x'.repeat(10)}…`)
    expect(preview(null)).toBe('')
  })
  it('toAnnouncementBody trims, and turns a blank expiry into null', () => {
    expect(toAnnouncementBody({ title: ' T ', body: ' B ', audience: 'ALL', pinned: undefined, expiresAt: '' }))
      .toEqual({ title: 'T', body: 'B', audience: 'ALL', pinned: false, expiresAt: null })
  })
})

describe('Announcements page: list', () => {
  beforeEach(() => {
    h.rows = [note()]; h.totalPages = 1; h.calls.length = 0; h.created.length = 0; h.updated.length = 0; h.removed.length = 0; h.toasts.length = 0
    h.listFail = null; h.saveFail = null; h.removeFail = null; h.hang = false
  })

  it('shows each notice with title, preview, audience and expiry state in words', async () => {
    h.rows = [
      note({ id: 1, title: 'Pinned update', pinned: true, audience: 'ALL' }),
      note({ id: 2, title: 'Old notice', audience: 'RECRUITERS', expired: true, expiresAt: '2026-09-01T10:00:00Z' }),
      note({ id: 3, title: 'Soon gone', audience: 'STUDENTS', expiresAt: '2030-01-01T10:00:00Z' }),
    ]
    render(<Announcements />)
    const pinned = await screen.findByRole('row', { name: /Pinned update/ })
    expect(within(pinned).getByText('Pinned')).toBeInTheDocument()
    expect(within(pinned).getByText('Everyone')).toBeInTheDocument()
    expect(within(pinned).getByText('Never')).toBeInTheDocument()
    expect(within(pinned).getByText(/report to the main hall/)).toBeInTheDocument()
    const old = screen.getByRole('row', { name: /Old notice/ })
    expect(within(old).getByText('Recruiters')).toBeInTheDocument()
    expect(within(old).getByText('Expired')).toBeInTheDocument()
    const soon = screen.getByRole('row', { name: /Soon gone/ })
    expect(within(soon).getByText('Students')).toBeInTheDocument()
    expect(within(soon).queryByText('Expired')).not.toBeInTheDocument()
    expect(within(soon).queryByText('Pinned')).not.toBeInTheDocument()
    expect(h.calls[0]).toEqual({ page: 0, size: 20 })
  })

  it('shows a loading state, then an empty state with a way to start', async () => {
    h.hang = true
    const { unmount } = render(<Announcements />)
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
    unmount()
    h.hang = false
    h.rows = []
    render(<Announcements />)
    expect(await screen.findByText('No announcements yet')).toBeInTheDocument()
  })

  it('shows the error with a retry that loads again', async () => {
    h.listFail = apiError(500, 'The server is having trouble.')
    const user = userEvent.setup()
    render(<Announcements />)
    expect(await screen.findByText('The server is having trouble.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Campus drive on Friday')).toBeInTheDocument()
    expect(screen.queryByText('The server is having trouble.')).not.toBeInTheDocument()
  })

  it('pages through the list', async () => {
    h.totalPages = 3
    const user = userEvent.setup()
    render(<Announcements />)
    await screen.findByText('Page 1 of 3')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await screen.findByText('Page 2 of 3')
    expect(h.calls.at(-1)).toEqual({ page: 1, size: 20 })
  })
})

describe('Announcements page: create', () => {
  beforeEach(() => {
    h.rows = []; h.totalPages = 1; h.calls.length = 0; h.created.length = 0; h.updated.length = 0; h.removed.length = 0; h.toasts.length = 0
    h.listFail = null; h.saveFail = null; h.removeFail = null; h.hang = false
  })

  it('explains that publishing notifies the audience and starts with sensible defaults', async () => {
    const user = userEvent.setup()
    render(<Announcements />)
    const dialog = await openNew(user)
    expect(within(dialog).getByText(/sends an in-app notification/)).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Audience')).toHaveValue('ALL')
    expect(within(dialog).getByRole('checkbox', { name: /Pin to the top/ })).not.toBeChecked()
    expect(within(dialog).getByRole('option', { name: 'Everyone' })).toBeInTheDocument()
    expect(within(dialog).getByRole('option', { name: 'Students' })).toBeInTheDocument()
    expect(within(dialog).getByRole('option', { name: 'Recruiters' })).toBeInTheDocument()
  })

  it('requires a title and a message, including when they are only spaces', async () => {
    const user = userEvent.setup()
    render(<Announcements />)
    const dialog = await openNew(user)
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }))
    expect(await within(dialog).findByText('Enter a title')).toBeInTheDocument()
    expect(within(dialog).getByText('Enter the message')).toBeInTheDocument()
    await user.type(within(dialog).getByLabelText('Title'), '   ')
    await user.type(within(dialog).getByLabelText('Message'), '   ')
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }))
    expect(await within(dialog).findByText('Enter a title')).toBeInTheDocument()
    expect(within(dialog).getByText('Enter the message')).toBeInTheDocument()
    expect(h.created).toHaveLength(0)
  })

  it('enforces the 150 character title limit and the 4000 character message limit', async () => {
    const user = userEvent.setup()
    render(<Announcements />)
    const dialog = await openNew(user)
    fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: 'a'.repeat(151) } })
    fireEvent.change(within(dialog).getByLabelText('Message'), { target: { value: 'b'.repeat(4001) } })
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }))
    expect(await within(dialog).findAllByText('At most 150 characters')).toHaveLength(1)
    expect(within(dialog).getByText('At most 4000 characters')).toBeInTheDocument()
    expect(h.created).toHaveLength(0)
  })

  it('accepts exactly 150 and 4000 characters', async () => {
    const user = userEvent.setup()
    render(<Announcements />)
    const dialog = await openNew(user)
    fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: 'a'.repeat(150) } })
    fireEvent.change(within(dialog).getByLabelText('Message'), { target: { value: 'b'.repeat(4000) } })
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }))
    await waitFor(() => expect(h.created).toHaveLength(1))
  })

  it('rejects < and > in the title and the message', async () => {
    const user = userEvent.setup()
    render(<Announcements />)
    const dialog = await openNew(user)
    await fill(user, dialog, { title: 'Hi <b>there</b>', body: '1 > 0' })
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }))
    expect(await within(dialog).findAllByText('Must not contain < or >')).toHaveLength(2)
    expect(h.created).toHaveLength(0)
  })

  it('rejects an expiry time that is not in the future', async () => {
    const user = userEvent.setup()
    render(<Announcements />)
    const dialog = await openNew(user)
    await fill(user, dialog)
    await user.type(within(dialog).getByLabelText('Expires at (optional)'), '2020-01-01T10:00')
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }))
    expect(await within(dialog).findByText('Choose a time in the future')).toBeInTheDocument()
    expect(h.created).toHaveLength(0)
  })

  it('sends nulls and defaults for the optional fields, then closes, toasts and reloads', async () => {
    const user = userEvent.setup()
    render(<Announcements />)
    const dialog = await openNew(user)
    await fill(user, dialog, { title: '  Holiday notice ', body: ' Office is closed on Monday. ' })
    const callsBefore = h.calls.length
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }))
    await waitFor(() => expect(h.created).toHaveLength(1))
    expect(h.created[0]).toEqual({ title: 'Holiday notice', body: 'Office is closed on Monday.', audience: 'ALL', pinned: false, expiresAt: null })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(h.toasts).toContainEqual(['ok', 'Announcement published. The audience has been notified.'])
    await waitFor(() => expect(h.calls.length).toBeGreaterThan(callsBefore))
  })

  it('sends the audience, the pinned flag and an ISO expiry', async () => {
    const user = userEvent.setup()
    render(<Announcements />)
    const dialog = await openNew(user)
    await fill(user, dialog)
    await user.selectOptions(within(dialog).getByLabelText('Audience'), 'RECRUITERS')
    await user.click(within(dialog).getByRole('checkbox', { name: /Pin to the top/ }))
    const when = localValue(5)
    await user.type(within(dialog).getByLabelText('Expires at (optional)'), when)
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }))
    await waitFor(() => expect(h.created).toHaveLength(1))
    expect(h.created[0]).toEqual({ title: 'Holiday notice', body: 'Office is closed on Monday.', audience: 'RECRUITERS', pinned: true, expiresAt: new Date(when).toISOString() })
  })

  it('maps server field errors onto the fields and keeps the dialog open', async () => {
    h.saveFail = apiError(400, 'Validation failed', [{ field: 'title', message: 'Title already used this week' }])
    const user = userEvent.setup()
    render(<Announcements />)
    const dialog = await openNew(user)
    await fill(user, dialog)
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }))
    const msg = await within(dialog).findByText('Title already used this week')
    expect(within(dialog).getByLabelText('Title')).toHaveAccessibleDescription('Title already used this week')
    expect(msg).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'New announcement' })).toBeInTheDocument()
  })

  it('shows a general server error as a banner in the dialog', async () => {
    h.saveFail = apiError(500, 'Could not save right now.')
    const user = userEvent.setup()
    render(<Announcements />)
    const dialog = await openNew(user)
    await fill(user, dialog)
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Could not save right now.')
    expect(h.toasts).toHaveLength(0)
  })
})

describe('Announcements page: edit and delete', () => {
  beforeEach(() => {
    h.rows = [note({ id: 7, title: 'Resume workshop', body: 'Bring a printed copy.', audience: 'STUDENTS', pinned: true, expiresAt: '2030-06-01T10:00:00Z' })]
    h.totalPages = 1; h.calls.length = 0; h.created.length = 0; h.updated.length = 0; h.removed.length = 0; h.toasts.length = 0
    h.listFail = null; h.saveFail = null; h.removeFail = null; h.hang = false
  })

  it('prefills the form, says editing does not notify again, and saves through update', async () => {
    const user = userEvent.setup()
    render(<Announcements />)
    await user.click(await screen.findByRole('button', { name: 'Edit Resume workshop' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit announcement' })
    expect(within(dialog).getByLabelText('Title')).toHaveValue('Resume workshop')
    expect(within(dialog).getByLabelText('Message')).toHaveValue('Bring a printed copy.')
    expect(within(dialog).getByLabelText('Audience')).toHaveValue('STUDENTS')
    expect(within(dialog).getByRole('checkbox', { name: /Pin to the top/ })).toBeChecked()
    expect(within(dialog).getByLabelText('Expires at (optional)')).not.toHaveValue('')
    expect(within(dialog).getByText(/does not send another notification/)).toBeInTheDocument()
    const title = within(dialog).getByLabelText('Title')
    await user.clear(title)
    await user.type(title, 'Resume workshop (moved)')
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(h.updated).toHaveLength(1))
    expect(h.updated[0][0]).toBe(7)
    expect(h.updated[0][1]).toMatchObject({ title: 'Resume workshop (moved)', body: 'Bring a printed copy.', audience: 'STUDENTS', pinned: true })
    expect(h.updated[0][1].expiresAt).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/)
    expect(h.created).toHaveLength(0)
    expect(h.toasts).toContainEqual(['ok', 'Announcement updated.'])
  })

  it('clearing the expiry sends null', async () => {
    const user = userEvent.setup()
    render(<Announcements />)
    await user.click(await screen.findByRole('button', { name: 'Edit Resume workshop' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit announcement' })
    await user.clear(within(dialog).getByLabelText('Expires at (optional)'))
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(h.updated).toHaveLength(1))
    expect(h.updated[0][1].expiresAt).toBeNull()
  })

  it('asks before deleting and sends nothing when cancelled', async () => {
    const user = userEvent.setup()
    render(<Announcements />)
    await user.click(await screen.findByRole('button', { name: 'Delete Resume workshop' }))
    const dialog = screen.getByRole('dialog', { name: 'Delete this announcement?' })
    expect(within(dialog).getByText(/Resume workshop/)).toBeInTheDocument()
    expect(h.removed).toHaveLength(0)
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(h.removed).toHaveLength(0)
  })

  it('deletes after confirmation, toasts and reloads', async () => {
    const user = userEvent.setup()
    render(<Announcements />)
    await user.click(await screen.findByRole('button', { name: 'Delete Resume workshop' }))
    const before = h.calls.length
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete announcement' }))
    await waitFor(() => expect(h.removed).toEqual([7]))
    expect(h.toasts).toContainEqual(['ok', 'Announcement deleted.'])
    await waitFor(() => expect(h.calls.length).toBeGreaterThan(before))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('reports a failed delete with the server message', async () => {
    h.removeFail = apiError(404, 'That announcement no longer exists.')
    const user = userEvent.setup()
    render(<Announcements />)
    await user.click(await screen.findByRole('button', { name: 'Delete Resume workshop' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete announcement' }))
    await waitFor(() => expect(h.toasts).toContainEqual(['err', 'That announcement no longer exists.']))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
