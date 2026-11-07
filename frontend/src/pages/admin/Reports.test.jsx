import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Reports, { downloadErrorMessage, reportFilename } from './Reports'

const h = vi.hoisted(() => ({
  types: [], typesFail: null, typesCalls: 0,
  downloads: [], downloadFail: null, gate: null, blob: null,
  saved: [], toasts: [],
}))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: (m) => h.toasts.push(['ok', m]), error: (m) => h.toasts.push(['err', m]), info: (m) => h.toasts.push(['info', m]) }) }))
vi.mock('../../utils/files', async (orig) => ({ ...(await orig()), saveBlob: (blob, name) => { h.saved.push([blob, name]) } }))
vi.mock('../../services/phase9Service', () => ({
  reportService: {
    types: async () => { h.typesCalls += 1; if (h.typesFail) throw h.typesFail; return h.types },
    download: async (type, format, params) => {
      h.downloads.push({ type, format, params })
      if (h.gate) await h.gate
      if (h.downloadFail) throw h.downloadFail
      return h.blob
    },
  },
}))

const TYPES = [
  { key: 'students', label: 'Students', description: 'Every student with profile and placement status.' },
  { key: 'placed-students', label: 'Placed students', description: 'Students who accepted an offer.' },
  { key: 'department-summary', label: 'Department summary', description: 'Placement rate per department.' },
  { key: 'companies', label: 'Companies', description: 'Approved companies and their hiring.' },
  { key: 'jobs', label: 'Jobs', description: 'Every published job.' },
  { key: 'applications', label: 'Applications', description: 'All applications and their status.' },
  { key: 'offers', label: 'Offers', description: 'Offers and how students answered.' },
]
const region = (name) => screen.getByRole('region', { name })
const failure = (status, data) => Object.assign(new Error('x'), { response: { status, data } })

beforeEach(() => {
  h.types = TYPES; h.typesFail = null; h.typesCalls = 0
  h.downloads.length = 0; h.downloadFail = null; h.gate = null; h.blob = new Blob(['data'], { type: 'text/csv' })
  h.saved.length = 0; h.toasts.length = 0
})
afterEach(() => vi.useRealTimers())

describe('reportFilename', () => {
  it('uses the UTC date, so late evening in UTC is still that day', () => {
    expect(reportFilename('students', 'xlsx', new Date('2026-11-30T23:30:00Z'))).toBe('campushire-students-20261130.xlsx')
    expect(reportFilename('placed-students', 'pdf', new Date('2026-01-05T00:00:00Z'))).toBe('campushire-placed-students-20260105.pdf')
  })
})

describe('downloadErrorMessage', () => {
  it('reads the message out of a JSON blob', async () => {
    expect(await downloadErrorMessage(failure(400, new Blob([JSON.stringify({ message: 'Too many rows' })])))).toBe('Too many rows')
  })
  it('falls back to a generic message for a blob that is not JSON', async () => {
    expect(await downloadErrorMessage(failure(500, new Blob(['<html>oops</html>'])))).toBe('The report could not be created. Please try again.')
  })
  it('falls back when the JSON has no message', async () => {
    expect(await downloadErrorMessage(failure(500, new Blob(['{"status":500}'])))).toBe('The report could not be created. Please try again.')
  })
  it('uses the normal API error for plain JSON bodies and network failures', async () => {
    expect(await downloadErrorMessage(failure(403, { message: 'Only the placement office can export.' }))).toBe('Only the placement office can export.')
    expect(await downloadErrorMessage(new Error('Network Error'))).toMatch(/Cannot reach the server/)
  })
})

describe('Reports page', () => {
  it('shows a card per report with its description and Excel, CSV and PDF buttons', async () => {
    render(<Reports />)
    expect(await screen.findByRole('heading', { name: 'Reports', level: 1 })).toBeInTheDocument()
    await screen.findByRole('region', { name: TYPES[0].label })
    for (const t of TYPES) {
      const card = region(t.label)
      expect(within(card).getByText(t.description)).toBeInTheDocument()
      for (const f of ['Excel', 'CSV', 'PDF']) expect(within(card).getByRole('button', { name: `Download ${t.label} as ${f}` })).toBeEnabled()
    }
    expect(screen.getAllByRole('region')).toHaveLength(7)
  })

  it('warns about personal data, the audit log and the row cap', async () => {
    render(<Reports />)
    const note = await screen.findByText(/Exports contain personal data and are only for the placement office/)
    expect(note).toHaveTextContent(/recorded in the audit log/)
    expect(note).toHaveTextContent(/capped at 20,000 rows/)
  })

  it('offers filters only where they apply', async () => {
    render(<Reports />)
    await screen.findByRole('region', { name: 'Students' })
    expect(within(region('Students')).getByLabelText('Department')).toBeInTheDocument()
    expect(within(region('Students')).getByLabelText('Graduation year')).toHaveAttribute('type', 'number')
    expect(within(region('Placed students')).getByLabelText('Department')).toBeInTheDocument()
    expect(within(region('Placed students')).queryByLabelText('Graduation year')).not.toBeInTheDocument()
    for (const name of ['Department summary', 'Companies', 'Jobs', 'Applications', 'Offers']) {
      expect(within(region(name)).queryByRole('textbox')).not.toBeInTheDocument()
      expect(within(region(name)).queryByRole('spinbutton')).not.toBeInTheDocument()
    }
  })

  it.each([['Excel', 'xlsx'], ['CSV', 'csv'], ['PDF', 'pdf']])('downloads %s and saves the file it receives', async (label, format) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-30T23:30:00Z'))
    const user = userEvent.setup({ advanceTimers: () => {} })
    render(<Reports />)
    await screen.findByRole('region', { name: 'Offers' })
    await user.click(within(region('Offers')).getByRole('button', { name: `Download Offers as ${label}` }))
    await waitFor(() => expect(h.saved).toHaveLength(1))
    expect(h.downloads).toEqual([{ type: 'offers', format, params: {} }])
    expect(h.saved[0][0]).toBe(h.blob)
    expect(h.saved[0][1]).toBe(`campushire-offers-20261130.${format}`)
    expect(h.toasts).toEqual([['ok', `Offers report downloaded as campushire-offers-20261130.${format}.`]])
  })

  it('passes the department and graduation year filters to the students report', async () => {
    const user = userEvent.setup()
    render(<Reports />)
    await screen.findByRole('region', { name: 'Students' })
    const card = region('Students')
    await user.type(within(card).getByLabelText('Department'), '  Computer Science ')
    await user.type(within(card).getByLabelText('Graduation year'), '2026')
    await user.click(within(card).getByRole('button', { name: 'Download Students as Excel' }))
    await waitFor(() => expect(h.downloads).toHaveLength(1))
    expect(h.downloads[0]).toEqual({ type: 'students', format: 'xlsx', params: { department: 'Computer Science', graduationYear: 2026 } })
  })

  it('sends no filter keys when the filters are empty', async () => {
    const user = userEvent.setup()
    render(<Reports />)
    await screen.findByRole('region', { name: 'Students' })
    await user.click(within(region('Students')).getByRole('button', { name: 'Download Students as CSV' }))
    await waitFor(() => expect(h.downloads).toHaveLength(1))
    expect(h.downloads[0].params).toEqual({})
  })

  it('placed-students takes the department only, and each card keeps its own filters', async () => {
    const user = userEvent.setup()
    render(<Reports />)
    await screen.findByRole('region', { name: 'Placed students' })
    await user.type(within(region('Placed students')).getByLabelText('Department'), 'Mechanical')
    expect(within(region('Students')).getByLabelText('Department')).toHaveValue('')
    await user.click(within(region('Placed students')).getByRole('button', { name: 'Download Placed students as PDF' }))
    await waitFor(() => expect(h.downloads).toHaveLength(1))
    expect(h.downloads[0]).toEqual({ type: 'placed-students', format: 'pdf', params: { department: 'Mechanical' } })
    expect(h.saved[0][1]).toMatch(/^campushire-placed-students-\d{8}\.pdf$/)
  })

  it('refuses an impossible graduation year without calling the server', async () => {
    const user = userEvent.setup()
    render(<Reports />)
    await screen.findByRole('region', { name: 'Students' })
    const card = region('Students')
    await user.type(within(card).getByLabelText('Graduation year'), '26')
    await user.click(within(card).getByRole('button', { name: 'Download Students as Excel' }))
    expect(await within(card).findByRole('alert')).toHaveTextContent('Enter a four-digit year')
    expect(within(card).getByLabelText('Graduation year')).toHaveAttribute('aria-invalid', 'true')
    expect(h.downloads).toHaveLength(0)
    await user.type(within(card).getByLabelText('Graduation year'), '26')
    expect(within(card).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows progress on the clicked button and disables only that card\'s other buttons', async () => {
    let release
    h.gate = new Promise((r) => { release = r })
    const user = userEvent.setup()
    render(<Reports />)
    await screen.findByRole('region', { name: 'Jobs' })
    const jobs = region('Jobs')
    await user.click(within(jobs).getByRole('button', { name: 'Download Jobs as CSV' }))
    const csv = within(jobs).getByRole('button', { name: 'Download Jobs as CSV' })
    expect(csv).toHaveAttribute('aria-busy', 'true')
    expect(csv).toBeDisabled()
    expect(csv).toHaveTextContent('Preparing')
    expect(within(jobs).getByRole('button', { name: 'Download Jobs as Excel' })).toBeDisabled()
    expect(within(jobs).getByRole('button', { name: 'Download Jobs as PDF' })).toBeDisabled()
    expect(within(region('Companies')).getByRole('button', { name: 'Download Companies as CSV' })).toBeEnabled()
    // clicking the disabled sibling does nothing
    await user.click(within(jobs).getByRole('button', { name: 'Download Jobs as PDF' }))
    expect(h.downloads).toHaveLength(1)

    release()
    await waitFor(() => expect(within(jobs).getByRole('button', { name: 'Download Jobs as CSV' })).toBeEnabled())
    expect(within(jobs).getByRole('button', { name: 'Download Jobs as CSV' })).not.toHaveAttribute('aria-busy')
    expect(within(jobs).getByRole('button', { name: 'Download Jobs as PDF' })).toBeEnabled()
    expect(h.saved).toHaveLength(1)
  })

  it('shows the server message from a JSON error and saves nothing', async () => {
    h.downloadFail = failure(403, { message: 'Only the placement office can export.' })
    const user = userEvent.setup()
    render(<Reports />)
    await screen.findByRole('region', { name: 'Jobs' })
    await user.click(within(region('Jobs')).getByRole('button', { name: 'Download Jobs as PDF' }))
    expect(await within(region('Jobs')).findByRole('alert')).toHaveTextContent('Only the placement office can export.')
    expect(h.saved).toHaveLength(0)
    expect(h.toasts).toEqual([])
    expect(within(region('Jobs')).getByRole('button', { name: 'Download Jobs as PDF' })).toBeEnabled()
    expect(within(region('Companies')).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('reads the message out of an error that arrives as a Blob', async () => {
    h.downloadFail = failure(400, new Blob([JSON.stringify({ message: 'Choose a department first.' })], { type: 'application/json' }))
    const user = userEvent.setup()
    render(<Reports />)
    await screen.findByRole('region', { name: 'Students' })
    await user.click(within(region('Students')).getByRole('button', { name: 'Download Students as Excel' }))
    expect(await within(region('Students')).findByRole('alert')).toHaveTextContent('Choose a department first.')
  })

  it('uses a generic message when the Blob error is not readable JSON', async () => {
    h.downloadFail = failure(500, new Blob(['Internal Server Error']))
    const user = userEvent.setup()
    render(<Reports />)
    await screen.findByRole('region', { name: 'Students' })
    await user.click(within(region('Students')).getByRole('button', { name: 'Download Students as CSV' }))
    expect(await within(region('Students')).findByRole('alert')).toHaveTextContent('The report could not be created. Please try again.')
  })

  it('clears an earlier failure when the next download succeeds', async () => {
    h.downloadFail = failure(500, { message: 'Temporary problem.' })
    const user = userEvent.setup()
    render(<Reports />)
    await screen.findByRole('region', { name: 'Jobs' })
    await user.click(within(region('Jobs')).getByRole('button', { name: 'Download Jobs as CSV' }))
    await within(region('Jobs')).findByRole('alert')
    h.downloadFail = null
    await user.click(within(region('Jobs')).getByRole('button', { name: 'Download Jobs as CSV' }))
    await waitFor(() => expect(h.saved).toHaveLength(1))
    expect(within(region('Jobs')).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows a loading state, then an error with retry when the report list cannot be loaded', async () => {
    h.typesFail = failure(500, { message: 'Reports are unavailable.' })
    const user = userEvent.setup()
    render(<Reports />)
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
    expect(await screen.findByText('Reports are unavailable.')).toBeInTheDocument()
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    h.typesFail = null
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('region', { name: 'Students' })).toBeInTheDocument()
    expect(h.typesCalls).toBe(2)
  })

  it('shows an empty state when the server offers no reports', async () => {
    h.types = []
    render(<Reports />)
    expect(await screen.findByText('No reports available')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Download/ })).not.toBeInTheDocument()
  })
})
