import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Drives, { formatYmd, toDriveBody } from './Drives'

const h = vi.hoisted(() => ({
  drives: [], jobs: [], attached: [], jobsTotal: null, calls: 0, created: [], updated: [], removed: [], setJobs: [], jobCalls: [], toasts: [],
  listFail: null, saveFail: null, removeFail: null, jobsFail: null, setJobsFail: null, hang: false,
}))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: (m) => h.toasts.push(['ok', m]), error: (m) => h.toasts.push(['err', m]), info: () => {} }) }))
vi.mock('../../services/phase9Service', () => ({
  driveService: {
    adminList: async () => {
      h.calls += 1
      if (h.hang) return new Promise(() => {})
      if (h.listFail) { const f = h.listFail; h.listFail = null; throw f }
      return h.drives
    },
    create: async (b) => { if (h.saveFail) throw h.saveFail; h.created.push(b); return { id: 99, ...b } },
    update: async (id, b) => { if (h.saveFail) throw h.saveFail; h.updated.push([id, b]); return { id, ...b } },
    remove: async (id) => { if (h.removeFail) throw h.removeFail; h.removed.push(id); return {} },
    jobIds: async () => { if (h.jobsFail) { const f = h.jobsFail; h.jobsFail = null; throw f } return h.attached },
    setJobs: async (id, ids) => { if (h.setJobsFail) throw h.setJobsFail; h.setJobs.push([id, ids]); return {} },
  },
}))
vi.mock('../../services/adminService', () => ({
  adminService: { jobs: async (p) => { h.jobCalls.push(p); return { items: h.jobs, page: 0, size: 100, totalElements: h.jobsTotal ?? h.jobs.length, totalPages: 1 } } },
}))

const apiError = (status, message, fieldErrors = []) => Object.assign(new Error('x'), { response: { status, data: { message, fieldErrors } } })
const drive = (over = {}) => ({
  id: 1, title: 'Winter Hiring 2026', description: 'Campus-wide drive for the winter batch.', startDate: '2026-12-01', endDate: '2026-12-05',
  status: 'PLANNED', jobs: 4, applications: 37, offersAccepted: 5, createdAt: '2026-10-01T09:00:00Z', ...over,
})
const job = (id, title, companyName, status = 'PUBLISHED') => ({ id, title, companyName, status })
const reset = () => {
  h.drives = [drive()]; h.jobs = []; h.attached = []; h.jobsTotal = null; h.calls = 0
  h.created.length = 0; h.updated.length = 0; h.removed.length = 0; h.setJobs.length = 0; h.jobCalls.length = 0; h.toasts.length = 0
  h.listFail = null; h.saveFail = null; h.removeFail = null; h.jobsFail = null; h.setJobsFail = null; h.hang = false
}
const openNew = async (user) => {
  await user.click(await screen.findByRole('button', { name: 'New drive' }))
  return screen.getByRole('dialog', { name: 'New drive' })
}
const fillValid = async (user, dialog, over = {}) => {
  await user.type(within(dialog).getByLabelText('Title'), over.title ?? 'Spring Drive')
  await user.type(within(dialog).getByLabelText('Start date'), over.start ?? '2027-03-01')
  await user.type(within(dialog).getByLabelText('End date'), over.end ?? '2027-03-04')
}

describe('helpers', () => {
  it('formatYmd shows the calendar date without a time-zone shift, and tolerates junk', () => {
    expect(formatYmd('2026-12-01')).toBe(new Date(2026, 11, 1).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }))
    expect(formatYmd('')).toBe('')
    expect(formatYmd('not a date')).toBe('')
  })
  it('toDriveBody trims and turns a blank description into null', () => {
    expect(toDriveBody({ title: ' T ', description: '   ', startDate: '2026-01-01', endDate: '2026-01-02', status: 'ONGOING' }))
      .toEqual({ title: 'T', description: null, startDate: '2026-01-01', endDate: '2026-01-02', status: 'ONGOING' })
  })
})

describe('Drives page: list', () => {
  beforeEach(reset)

  it('shows each drive with a friendly status, its dates and the three numbers', async () => {
    h.drives = [
      drive(),
      drive({ id: 2, title: 'Summer Internships', status: 'ONGOING', jobs: 2, applications: 10, offersAccepted: 0 }),
      drive({ id: 3, title: 'Old Drive', status: 'COMPLETED' }),
      drive({ id: 4, title: 'Called Off', status: 'CANCELLED' }),
    ]
    render(<Drives />)
    const row = await screen.findByRole('row', { name: /Winter Hiring 2026/ })
    expect(within(row).getByText('Planned')).toBeInTheDocument()
    expect(within(row).getByText(/Campus-wide drive/)).toBeInTheDocument()
    expect(within(row).getByText(`${formatYmd('2026-12-01')} to ${formatYmd('2026-12-05')}`)).toBeInTheDocument()
    const cells = within(row).getAllByRole('cell')
    expect(cells.slice(3, 6).map((c) => c.textContent)).toEqual(['4', '37', '5'])
    expect(screen.getByRole('columnheader', { name: 'Offers accepted' })).toHaveAttribute('scope', 'col')
    expect(within(screen.getByRole('row', { name: /Summer Internships/ })).getByText('Ongoing')).toBeInTheDocument()
    expect(within(screen.getByRole('row', { name: /Old Drive/ })).getByText('Completed')).toBeInTheDocument()
    expect(within(screen.getByRole('row', { name: /Called Off/ })).getByText('Cancelled')).toBeInTheDocument()
  })

  it('shows loading, then the empty state', async () => {
    h.hang = true
    const { unmount } = render(<Drives />)
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
    unmount()
    h.hang = false
    h.drives = []
    render(<Drives />)
    expect(await screen.findByText('No drives yet')).toBeInTheDocument()
  })

  it('shows the error with a working retry', async () => {
    h.listFail = apiError(500, 'Drives are unavailable.')
    const user = userEvent.setup()
    render(<Drives />)
    expect(await screen.findByText('Drives are unavailable.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Winter Hiring 2026')).toBeInTheDocument()
  })
})

describe('Drives page: create', () => {
  beforeEach(reset)

  it('requires a title and both dates', async () => {
    const user = userEvent.setup()
    render(<Drives />)
    const dialog = await openNew(user)
    expect(within(dialog).getByLabelText('Status')).toHaveValue('PLANNED')
    await user.click(within(dialog).getByRole('button', { name: 'Create drive' }))
    expect(await within(dialog).findByText('Enter a title')).toBeInTheDocument()
    expect(within(dialog).getByText('Choose the start date')).toBeInTheDocument()
    expect(within(dialog).getByText('Choose the end date')).toBeInTheDocument()
    expect(h.created).toHaveLength(0)
  })

  it('limits the title to 150 and the description to 3000 characters', async () => {
    const user = userEvent.setup()
    render(<Drives />)
    const dialog = await openNew(user)
    fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: 'a'.repeat(151) } })
    fireEvent.change(within(dialog).getByLabelText('Description (optional)'), { target: { value: 'b'.repeat(3001) } })
    await user.click(within(dialog).getByRole('button', { name: 'Create drive' }))
    expect(await within(dialog).findByText('At most 150 characters')).toBeInTheDocument()
    expect(within(dialog).getByText('At most 3000 characters')).toBeInTheDocument()
    expect(h.created).toHaveLength(0)
  })

  it('rejects < and > in the title and description', async () => {
    const user = userEvent.setup()
    render(<Drives />)
    const dialog = await openNew(user)
    await fillValid(user, dialog, { title: '<b>Drive</b>' })
    await user.type(within(dialog).getByLabelText('Description (optional)'), 'a > b')
    await user.click(within(dialog).getByRole('button', { name: 'Create drive' }))
    expect(await within(dialog).findAllByText('Must not contain < or >')).toHaveLength(2)
    expect(h.created).toHaveLength(0)
  })

  it('shows the date-order error under End date and clears it when the dates are fixed', async () => {
    const user = userEvent.setup()
    render(<Drives />)
    const dialog = await openNew(user)
    await fillValid(user, dialog, { start: '2027-03-10', end: '2027-03-04' })
    await user.click(within(dialog).getByRole('button', { name: 'Create drive' }))
    await within(dialog).findByText('The end date cannot be before the start date')
    expect(within(dialog).getByLabelText('End date')).toHaveAccessibleDescription('The end date cannot be before the start date')
    expect(within(dialog).getByLabelText('Start date')).toHaveAccessibleDescription('')
    expect(h.created).toHaveLength(0)
    // moving the start date earlier fixes the end date's error without touching End date
    const start = within(dialog).getByLabelText('Start date')
    await user.clear(start)
    await user.type(start, '2027-03-01')
    await waitFor(() => expect(within(dialog).queryByText('The end date cannot be before the start date')).not.toBeInTheDocument())
  })

  it('accepts a one-day drive (end equal to start)', async () => {
    const user = userEvent.setup()
    render(<Drives />)
    const dialog = await openNew(user)
    await fillValid(user, dialog, { start: '2027-03-04', end: '2027-03-04' })
    await user.click(within(dialog).getByRole('button', { name: 'Create drive' }))
    await waitFor(() => expect(h.created).toHaveLength(1))
  })

  it('sends the exact body with a null description, closes, toasts and reloads', async () => {
    const user = userEvent.setup()
    render(<Drives />)
    const dialog = await openNew(user)
    await fillValid(user, dialog, { title: '  Spring Drive ' })
    await user.selectOptions(within(dialog).getByLabelText('Status'), 'ONGOING')
    await screen.findByText('Winter Hiring 2026')
    const before = h.calls
    await user.click(within(dialog).getByRole('button', { name: 'Create drive' }))
    await waitFor(() => expect(h.created).toHaveLength(1))
    expect(h.created[0]).toEqual({ title: 'Spring Drive', description: null, startDate: '2027-03-01', endDate: '2027-03-04', status: 'ONGOING' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(h.toasts).toContainEqual(['ok', 'Drive created.'])
    await waitFor(() => expect(h.calls).toBeGreaterThan(before))
  })

  it('sends a description when given', async () => {
    const user = userEvent.setup()
    render(<Drives />)
    const dialog = await openNew(user)
    await fillValid(user, dialog)
    await user.type(within(dialog).getByLabelText('Description (optional)'), 'Open to all branches.')
    await user.click(within(dialog).getByRole('button', { name: 'Create drive' }))
    await waitFor(() => expect(h.created).toHaveLength(1))
    expect(h.created[0].description).toBe('Open to all branches.')
  })

  it('maps server field errors onto the fields', async () => {
    h.saveFail = apiError(400, 'Validation failed', [{ field: 'endDate', message: 'Drives cannot run longer than 60 days' }])
    const user = userEvent.setup()
    render(<Drives />)
    const dialog = await openNew(user)
    await fillValid(user, dialog)
    await user.click(within(dialog).getByRole('button', { name: 'Create drive' }))
    await within(dialog).findByText('Drives cannot run longer than 60 days')
    expect(within(dialog).getByLabelText('End date')).toHaveAccessibleDescription('Drives cannot run longer than 60 days')
    expect(screen.getByRole('dialog', { name: 'New drive' })).toBeInTheDocument()
  })

  it('shows a general server error as a banner', async () => {
    h.saveFail = apiError(409, 'A drive with this title already exists.')
    const user = userEvent.setup()
    render(<Drives />)
    const dialog = await openNew(user)
    await fillValid(user, dialog)
    await user.click(within(dialog).getByRole('button', { name: 'Create drive' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('A drive with this title already exists.')
  })
})

describe('Drives page: edit and delete', () => {
  beforeEach(reset)

  it('prefills the form and saves through update', async () => {
    const user = userEvent.setup()
    render(<Drives />)
    await user.click(await screen.findByRole('button', { name: 'Edit Winter Hiring 2026' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit drive' })
    expect(within(dialog).getByLabelText('Title')).toHaveValue('Winter Hiring 2026')
    expect(within(dialog).getByLabelText('Description (optional)')).toHaveValue('Campus-wide drive for the winter batch.')
    expect(within(dialog).getByLabelText('Start date')).toHaveValue('2026-12-01')
    expect(within(dialog).getByLabelText('End date')).toHaveValue('2026-12-05')
    expect(within(dialog).getByLabelText('Status')).toHaveValue('PLANNED')
    await user.selectOptions(within(dialog).getByLabelText('Status'), 'CANCELLED')
    await user.clear(within(dialog).getByLabelText('Description (optional)'))
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(h.updated).toHaveLength(1))
    expect(h.updated[0]).toEqual([1, { title: 'Winter Hiring 2026', description: null, startDate: '2026-12-01', endDate: '2026-12-05', status: 'CANCELLED' }])
    expect(h.created).toHaveLength(0)
    expect(h.toasts).toContainEqual(['ok', 'Drive updated.'])
  })

  it('says the jobs are kept, and sends nothing when the delete is cancelled', async () => {
    const user = userEvent.setup()
    render(<Drives />)
    await user.click(await screen.findByRole('button', { name: 'Delete Winter Hiring 2026' }))
    const dialog = screen.getByRole('dialog', { name: 'Delete this drive?' })
    expect(within(dialog).getByText(/jobs attached to it are kept/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(h.removed).toHaveLength(0)
  })

  it('deletes after confirmation, then toasts and reloads', async () => {
    const user = userEvent.setup()
    render(<Drives />)
    await user.click(await screen.findByRole('button', { name: 'Delete Winter Hiring 2026' }))
    const before = h.calls
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete drive' }))
    await waitFor(() => expect(h.removed).toEqual([1]))
    expect(h.toasts).toContainEqual(['ok', 'Drive deleted. Its jobs were kept.'])
    await waitFor(() => expect(h.calls).toBeGreaterThan(before))
  })

  it('reports a failed delete with the server message', async () => {
    h.removeFail = apiError(409, 'This drive cannot be deleted right now.')
    const user = userEvent.setup()
    render(<Drives />)
    await user.click(await screen.findByRole('button', { name: 'Delete Winter Hiring 2026' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete drive' }))
    await waitFor(() => expect(h.toasts).toContainEqual(['err', 'This drive cannot be deleted right now.']))
  })
})

describe('Drives page: manage jobs', () => {
  beforeEach(() => {
    reset()
    h.jobs = [job(10, 'Backend Engineer', 'Acme Corp'), job(11, 'Data Analyst', 'Globex', 'CLOSED'), job(12, 'QA Intern', 'Acme Corp', 'DRAFT')]
    h.attached = [11]
  })
  const openManage = async (user) => {
    await user.click(await screen.findByRole('button', { name: 'Manage jobs for Winter Hiring 2026' }))
    const dialog = screen.getByRole('dialog', { name: 'Manage jobs · Winter Hiring 2026' })
    await within(dialog).findByLabelText(/Backend Engineer/)
    return dialog
  }

  it('lists jobs with company and status, ticks the attached ones and counts them', async () => {
    const user = userEvent.setup()
    render(<Drives />)
    const dialog = await openManage(user)
    expect(h.jobCalls).toEqual([{ size: 100 }])
    expect(within(dialog).getByRole('checkbox', { name: /Data Analyst/ })).toBeChecked()
    expect(within(dialog).getByRole('checkbox', { name: /Backend Engineer/ })).not.toBeChecked()
    expect(within(dialog).getByRole('checkbox', { name: /Data Analyst Globex Closed/ })).toBeInTheDocument()
    expect(within(dialog).getByRole('checkbox', { name: /Backend Engineer Acme Corp Published/ })).toBeInTheDocument()
    expect(within(dialog).getByRole('checkbox', { name: /QA Intern Acme Corp Draft/ })).toBeInTheDocument()
    expect(within(dialog).getByText('1 selected')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('checkbox', { name: /Backend Engineer/ }))
    expect(within(dialog).getByText('2 selected')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('checkbox', { name: /Data Analyst/ }))
    await user.click(within(dialog).getByRole('checkbox', { name: /Data Analyst/ }))
    expect(within(dialog).getByText('2 selected')).toBeInTheDocument()
  })

  it('filters the list by job title or company on the client, keeping the selection', async () => {
    const user = userEvent.setup()
    render(<Drives />)
    const dialog = await openManage(user)
    await user.type(within(dialog).getByLabelText('Search jobs'), 'acme')
    expect(within(dialog).getAllByRole('checkbox')).toHaveLength(2)
    expect(within(dialog).queryByRole('checkbox', { name: /Data Analyst/ })).not.toBeInTheDocument()
    expect(within(dialog).getByText('1 selected')).toBeInTheDocument()
    await user.clear(within(dialog).getByLabelText('Search jobs'))
    await user.type(within(dialog).getByLabelText('Search jobs'), 'analyst')
    expect(within(dialog).getAllByRole('checkbox')).toHaveLength(1)
    await user.clear(within(dialog).getByLabelText('Search jobs'))
    await user.type(within(dialog).getByLabelText('Search jobs'), 'zzz')
    expect(within(dialog).getByText('No jobs match your search.')).toBeInTheDocument()
  })

  it('saves the chosen ids, including attached jobs that are hidden by the search', async () => {
    const user = userEvent.setup()
    render(<Drives />)
    const dialog = await openManage(user)
    await user.type(within(dialog).getByLabelText('Search jobs'), 'backend')
    await user.click(within(dialog).getByRole('checkbox', { name: /Backend Engineer/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Save jobs' }))
    await waitFor(() => expect(h.setJobs).toHaveLength(1))
    expect(h.setJobs[0]).toEqual([1, [10, 11]])
    expect(h.toasts).toContainEqual(['ok', 'Jobs updated for Winter Hiring 2026.'])
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('can detach every job', async () => {
    const user = userEvent.setup()
    render(<Drives />)
    const dialog = await openManage(user)
    await user.click(within(dialog).getByRole('checkbox', { name: /Data Analyst/ }))
    expect(within(dialog).getByText('0 selected')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Save jobs' }))
    await waitFor(() => expect(h.setJobs).toEqual([[1, []]]))
  })

  it('sends nothing when cancelled', async () => {
    const user = userEvent.setup()
    render(<Drives />)
    const dialog = await openManage(user)
    await user.click(within(dialog).getByRole('checkbox', { name: /Backend Engineer/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(h.setJobs).toHaveLength(0)
  })

  it('shows a server error in the dialog and keeps the choices', async () => {
    h.setJobsFail = apiError(400, 'Some jobs no longer exist.')
    const user = userEvent.setup()
    render(<Drives />)
    const dialog = await openManage(user)
    await user.click(within(dialog).getByRole('checkbox', { name: /Backend Engineer/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Save jobs' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Some jobs no longer exist.')
    expect(within(dialog).getByRole('checkbox', { name: /Backend Engineer/ })).toBeChecked()
  })

  it('shows a load error with retry and cannot be saved meanwhile', async () => {
    h.jobsFail = apiError(500, 'Could not read the drive jobs.')
    const user = userEvent.setup()
    render(<Drives />)
    await user.click(await screen.findByRole('button', { name: 'Manage jobs for Winter Hiring 2026' }))
    const dialog = screen.getByRole('dialog')
    expect(await within(dialog).findByText('Could not read the drive jobs.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Save jobs' })).toBeDisabled()
    await user.click(within(dialog).getByRole('button', { name: 'Try again' }))
    expect(await within(dialog).findByRole('checkbox', { name: /Backend Engineer/ })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Save jobs' })).toBeEnabled()
  })

  it('says so when there are more jobs than the list holds', async () => {
    h.jobsTotal = 250
    const user = userEvent.setup()
    render(<Drives />)
    const dialog = await openManage(user)
    expect(within(dialog).getByText(/Showing the first 3 of 250 jobs/)).toBeInTheDocument()
  })
})
