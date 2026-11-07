import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import InterviewFormModal, { toInterviewBody } from './InterviewFormModal'

const h = vi.hoisted(() => ({ scheduled: [], updated: [], fail: null }))
vi.mock('../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: () => {}, info: () => {} }) }))
vi.mock('../services/interviewService', () => ({
  interviewService: {
    schedule: async (b) => { if (h.fail) throw h.fail; h.scheduled.push(b); return {} },
    update: async (id, b) => { h.updated.push([id, b]); return {} },
  },
}))

const app = { applicationId: 42, studentName: 'Asha Rao', jobTitle: 'Backend Engineer' }
const future = () => {
  const d = new Date(Date.now() + 5 * 86400000)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T10:00`
}
const renderModal = (props = {}) => render(<InterviewFormModal open onClose={() => {}} application={app} {...props} />)

describe('InterviewFormModal (schedule)', () => {
  beforeEach(() => { h.scheduled.length = 0; h.updated.length = 0; h.fail = null })

  it('names the candidate and job', () => {
    renderModal()
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/Asha Rao/)).toBeInTheDocument()
    expect(within(dialog).getByText('Backend Engineer')).toBeInTheDocument()
  })

  it('requires a start time, but no meeting link, for an online interview', async () => {
    const user = userEvent.setup()
    renderModal()
    await user.click(screen.getByRole('button', { name: 'Schedule' }))
    expect(await screen.findByText('Choose a start time')).toBeInTheDocument()
    expect(screen.queryByText('Add a meeting link')).not.toBeInTheDocument()
    expect(h.scheduled).toHaveLength(0)
  })

  it('labels the link as optional and says the built-in video call is used when it is empty', () => {
    renderModal()
    expect(screen.getByLabelText('External meeting link (optional)')).toBeInTheDocument()
    expect(screen.getByText('Leave empty to use the built-in CampusHire video call')).toBeInTheDocument()
    expect(screen.queryByLabelText('Meeting link')).not.toBeInTheDocument()
  })

  it('schedules an online interview with no link at all, sending meetingLink as null', async () => {
    const user = userEvent.setup()
    renderModal()
    await user.type(screen.getByLabelText('Start'), future())
    await user.click(screen.getByRole('button', { name: 'Schedule' }))
    await waitFor(() => expect(h.scheduled).toHaveLength(1))
    expect(h.scheduled[0]).toMatchObject({ mode: 'ONLINE', meetingLink: null })
  })

  it('still rejects a link that is given but malformed', async () => {
    const user = userEvent.setup()
    renderModal()
    await user.type(screen.getByLabelText('Start'), future())
    await user.type(screen.getByLabelText('External meeting link (optional)'), 'meet.example.com/x')
    await user.click(screen.getByRole('button', { name: 'Schedule' }))
    expect(await screen.findByText('Must start with http:// or https://')).toBeInTheDocument()
    expect(h.scheduled).toHaveLength(0)
  })

  it('rejects a start time in the past', async () => {
    const user = userEvent.setup()
    renderModal()
    await user.type(screen.getByLabelText('Start'), '2020-01-01T10:00')
    await user.type(screen.getByLabelText('External meeting link (optional)'), 'https://meet.example.com/x')
    await user.click(screen.getByRole('button', { name: 'Schedule' }))
    expect(await screen.findByText('The interview must start in the future')).toBeInTheDocument()
    expect(h.scheduled).toHaveLength(0)
  })

  it('switches the required field with the mode', async () => {
    const user = userEvent.setup()
    renderModal()
    expect(screen.getByLabelText('External meeting link (optional)')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Mode'), 'ONSITE')
    expect(screen.queryByLabelText('External meeting link (optional)')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Venue')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Mode'), 'PHONE')
    expect(screen.queryByLabelText('Venue')).not.toBeInTheDocument()
  })

  it('submits an ISO body with end = start + duration', async () => {
    const user = userEvent.setup()
    renderModal()
    await user.selectOptions(screen.getByLabelText('Round'), 'HR')
    await user.type(screen.getByLabelText('Start'), future())
    await user.selectOptions(screen.getByLabelText('Duration'), '90')
    await user.type(screen.getByLabelText('External meeting link (optional)'), 'https://meet.example.com/x')
    await user.click(screen.getByRole('button', { name: 'Schedule' }))
    await waitFor(() => expect(h.scheduled).toHaveLength(1))
    const b = h.scheduled[0]
    expect(b).toMatchObject({ applicationId: 42, roundType: 'HR', mode: 'ONLINE', meetingLink: 'https://meet.example.com/x', location: null, instructions: null })
    expect(new Date(b.scheduledEnd) - new Date(b.scheduledStart)).toBe(90 * 60000)
    expect(b.scheduledStart).toMatch(/Z$/)
  })

  it('shows a double-booking error from the server on the start field and stays open', async () => {
    h.fail = Object.assign(new Error('x'), { response: { status: 409, data: { message: 'This candidate already has an interview that overlaps this time.', fieldErrors: [{ field: 'scheduledStart', message: 'This candidate already has an interview that overlaps this time.' }] } } })
    const user = userEvent.setup()
    renderModal()
    await user.type(screen.getByLabelText('Start'), future())
    await user.type(screen.getByLabelText('External meeting link (optional)'), 'https://meet.example.com/x')
    await user.click(screen.getByRole('button', { name: 'Schedule' }))
    expect(await screen.findByText(/overlaps this time/)).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})

describe('InterviewFormModal (edit)', () => {
  const interview = { id: 9, roundType: 'TECHNICAL', scheduledStart: new Date(Date.now() + 3 * 86400000).toISOString(),
    scheduledEnd: new Date(Date.now() + 3 * 86400000 + 45 * 60000).toISOString(), mode: 'ONLINE', meetingLink: 'https://old.example.com', location: null, instructions: 'Bring ID' }

  beforeEach(() => { h.updated.length = 0 })

  it('prefills the current values and hides the round selector', () => {
    render(<InterviewFormModal open onClose={() => {}} interview={interview} />)
    expect(screen.getByText('Edit interview')).toBeInTheDocument()
    expect(screen.getByLabelText('External meeting link (optional)')).toHaveValue('https://old.example.com')
    expect(screen.getByLabelText('Duration')).toHaveValue('45')
    expect(screen.queryByLabelText('Round')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument()
  })

  it('saves changes through the update call', async () => {
    const user = userEvent.setup()
    render(<InterviewFormModal open onClose={() => {}} interview={interview} />)
    const link = screen.getByLabelText('External meeting link (optional)')
    await user.clear(link)
    await user.type(link, 'https://new.example.com')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(h.updated).toHaveLength(1))
    expect(h.updated[0][0]).toBe(9)
    expect(h.updated[0][1].meetingLink).toBe('https://new.example.com')
  })
})

describe('toInterviewBody', () => {
  it('nulls the fields that do not apply to the chosen mode', () => {
    const base = { start: '2030-01-01T10:00', duration: '60', meetingLink: 'https://x.example.com', location: 'Hall 2', instructions: '  ' }
    expect(toInterviewBody({ ...base, mode: 'ONSITE' })).toMatchObject({ meetingLink: null, location: 'Hall 2', instructions: null })
    expect(toInterviewBody({ ...base, mode: 'PHONE' })).toMatchObject({ meetingLink: null, location: null })
    expect(toInterviewBody({ ...base, mode: 'ONLINE' })).toMatchObject({ meetingLink: 'https://x.example.com', location: null })
  })
})
