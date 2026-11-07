import { createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Applications from './Applications'
import { VIEW_KEY } from '../../utils/pipeline'

const h = vi.hoisted(() => ({ calls: [], rows: [], changes: [], changeFail: null, toasts: [], gate: null }))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: (m) => h.toasts.push(['ok', m]), error: (m) => h.toasts.push(['err', m]), info: () => {} }) }))
vi.mock('../../services/jobService', () => ({ jobService: { list: async () => ({ items: [{ id: 3, title: 'Backend Engineer' }] }) } }))
vi.mock('../../services/interviewService', () => ({
  applicantService: {
    list: async (p) => { h.calls.push(p); return { items: h.rows.map((r) => ({ ...r })), page: 0, size: p.size, totalElements: h.rows.length, totalPages: 1 } },
    changeStatus: async (id, status, remarks) => {
      h.changes.push([id, status, remarks])
      if (h.gate) await h.gate
      if (h.changeFail) throw h.changeFail
      const row = h.rows.find((r) => r.applicationId === id)
      if (row) { row.status = status; row.allowedActions = status === 'SHORTLISTED' ? ['ASSESSMENT', 'REJECTED'] : [] }
      return {}
    },
  },
  interviewService: { schedule: async () => ({}) },
}))
vi.mock('../../services/phase9Service', () => ({ analyticsService: { recruiter: async () => ({ applications: 0, shortlisted: 0, interviewsUpcoming: 0, hires: 0 }) } }))
vi.mock('../../services/reviewService', () => ({ reviewService: { bulkStatus: async () => ({}), criteria: async () => ({}), saveCriteria: async () => ({}) } }))

const row = (id, name, over = {}) => ({
  applicationId: id, jobId: 3, jobTitle: 'Backend Engineer', studentName: name, studentEmail: `${name.split(' ')[0].toLowerCase()}@college.edu`, department: 'IT',
  collegeName: 'Demo Institute', cgpa: 8.4, graduationYear: 2026, status: 'APPLIED', appliedAt: '2026-11-01T09:00:00Z', resumeVersion: 1,
  allowedActions: ['REJECTED', 'SHORTLISTED', 'UNDER_REVIEW'], matchScore: null, ...over,
})
const renderPage = () => render(<MemoryRouter initialEntries={['/recruiter/applications']}><Routes><Route path="*" element={<Applications />} /></Routes></MemoryRouter>)
const column = (name) => screen.getByRole('region', { name: new RegExp(`^${name},`) })
const dt = () => ({ setData: vi.fn(), getData: vi.fn(), effectAllowed: '', dropEffect: '' })
const drag = (card, target) => {
  const dataTransfer = dt()
  fireEvent.dragStart(card, { dataTransfer })
  fireEvent.dragOver(target, { dataTransfer })
  fireEvent.drop(target, { dataTransfer })
  fireEvent.dragEnd(card, { dataTransfer })
}

beforeEach(() => {
  localStorage.clear()
  h.calls.length = 0; h.changes.length = 0; h.changeFail = null; h.toasts.length = 0; h.gate = null
  h.rows = [
    row(11, 'Asha Rao', { matchScore: 82 }),
    row(12, 'Zara Khan', { status: 'SHORTLISTED', allowedActions: ['ASSESSMENT', 'REJECTED'] }),
    row(13, 'Dev Patel', { status: 'REJECTED', allowedActions: [] }),
  ]
})

const openBoard = async (user) => {
  renderPage()
  await screen.findByRole('row', { name: /Asha Rao/ })
  await user.click(screen.getByRole('button', { name: 'Board' }))
  await screen.findByRole('region', { name: 'Application pipeline board' })
}

describe('Recruiter applications: list / board toggle', () => {
  it('starts in the list, switches to a board with a column per stage, and remembers the choice', async () => {
    const user = userEvent.setup()
    await openBoard(user)
    expect(screen.getByRole('button', { name: 'Board' })).toHaveAttribute('aria-pressed', 'true')
    for (const stage of ['Applied', 'Under review', 'Shortlisted', 'Assessment', 'Technical interview', 'HR interview', 'Selected', 'Not selected']) {
      expect(screen.getByRole('region', { name: new RegExp(`^${stage},`) })).toBeInTheDocument()
    }
    expect(within(column('Applied')).getByText('Asha Rao')).toBeInTheDocument()
    expect(within(column('Shortlisted')).getByText('Zara Khan')).toBeInTheDocument()
    expect(within(column('Not selected')).getByText('Dev Patel')).toBeInTheDocument()
    expect(localStorage.getItem(VIEW_KEY)).toBe('board')
    expect(h.calls.at(-1).size).toBe(50)
  })

  it('opens straight on the board when that was the last choice, and can go back to the list', async () => {
    localStorage.setItem(VIEW_KEY, 'board')
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByRole('region', { name: 'Application pipeline board' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'List' }))
    expect(await screen.findByRole('row', { name: /Asha Rao/ })).toBeInTheDocument()
    expect(localStorage.getItem(VIEW_KEY)).toBe('list')
  })

  it('shows name, college and department, and the match score when there is one', async () => {
    const user = userEvent.setup()
    await openBoard(user)
    const asha = within(column('Applied')).getByRole('article', { name: /Asha Rao/ })
    expect(within(asha).getByText('Demo Institute · IT')).toBeInTheDocument()
    expect(within(asha).getByRole('meter', { name: 'Asha Rao match score' })).toHaveAttribute('aria-valuenow', '82')
    expect(within(asha).getByRole('link', { name: 'Asha Rao' })).toHaveAttribute('href', '/recruiter/applications/11')
    const zara = within(column('Shortlisted')).getByRole('article', { name: /Zara Khan/ })
    expect(within(zara).queryByRole('meter')).not.toBeInTheDocument()
  })

  it('offers "Move to…" only for stages the server allows, and nothing for final cards', async () => {
    const user = userEvent.setup()
    await openBoard(user)
    const select = screen.getByLabelText('Move Asha Rao to')
    expect([...select.options].map((o) => o.textContent)).toEqual(['Move to…', 'Not selected', 'Shortlisted', 'Under review'])
    expect(screen.queryByLabelText('Move Dev Patel to')).not.toBeInTheDocument()
  })
})

describe('Recruiter applications: moving cards', () => {
  it('moves a card with the keyboard-accessible menu, optimistically, and confirms', async () => {
    const user = userEvent.setup()
    await openBoard(user)
    await user.selectOptions(screen.getByLabelText('Move Asha Rao to'), 'SHORTLISTED')
    await waitFor(() => expect(h.changes).toHaveLength(1))
    expect(h.changes[0].slice(0, 2)).toEqual([11, 'SHORTLISTED'])
    await waitFor(() => expect(h.toasts).toContainEqual(['ok', 'Asha Rao moved to Shortlisted.']))
    await waitFor(() => expect(within(column('Shortlisted')).getByText('Asha Rao')).toBeInTheDocument())
    expect(within(column('Applied')).queryByText('Asha Rao')).not.toBeInTheDocument()
  })

  it('shows the card in its new column at once, then rolls back with an error toast when the server refuses', async () => {
    let release
    h.gate = new Promise((r) => { release = r })
    h.changeFail = Object.assign(new Error('x'), { response: { status: 409, data: { message: 'Not allowed from this stage.' } } })
    const user = userEvent.setup()
    await openBoard(user)
    await user.selectOptions(screen.getByLabelText('Move Asha Rao to'), 'SHORTLISTED')
    await waitFor(() => expect(within(column('Shortlisted')).getByText('Asha Rao')).toBeInTheDocument()) // optimistic
    expect(within(column('Applied')).queryByText('Asha Rao')).not.toBeInTheDocument()
    release()
    await waitFor(() => expect(within(column('Applied')).getByText('Asha Rao')).toBeInTheDocument()) // rolled back
    expect(h.toasts).toContainEqual(['err', 'Not allowed from this stage.'])
    expect(within(column('Shortlisted')).queryByText('Asha Rao')).not.toBeInTheDocument()
  })

  it('moves a card by dragging it onto an allowed column', async () => {
    const user = userEvent.setup()
    await openBoard(user)
    drag(within(column('Applied')).getByRole('article', { name: /Asha Rao/ }), column('Under review'))
    await waitFor(() => expect(h.changes.map((c) => c.slice(0, 2))).toEqual([[11, 'UNDER_REVIEW']]))
  })

  it('does not accept a drop on a column the server does not allow', async () => {
    const user = userEvent.setup()
    await openBoard(user)
    const dataTransfer = dt()
    const card = within(column('Applied')).getByRole('article', { name: /Asha Rao/ })
    fireEvent.dragStart(card, { dataTransfer })
    const over = createEventWithPrevent(column('HR interview'), dataTransfer)
    expect(over.defaultPrevented).toBe(false) // not a valid drop target
    fireEvent.drop(column('HR interview'), { dataTransfer })
    fireEvent.dragEnd(card, { dataTransfer })
    expect(h.changes).toHaveLength(0)
    expect(within(column('Applied')).getByText('Asha Rao')).toBeInTheDocument()
  })

  it('cards that cannot move are not draggable', async () => {
    const user = userEvent.setup()
    await openBoard(user)
    expect(within(column('Not selected')).getByRole('article', { name: /Dev Patel/ })).toHaveAttribute('draggable', 'false')
    expect(within(column('Applied')).getByRole('article', { name: /Asha Rao/ })).toHaveAttribute('draggable', 'true')
  })

  it('asks for feedback before rejecting (menu or drop) and sends it', async () => {
    const user = userEvent.setup()
    await openBoard(user)
    await user.selectOptions(screen.getByLabelText('Move Asha Rao to'), 'REJECTED')
    const dialog = await screen.findByRole('dialog', { name: 'Reject Asha Rao' })
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }))
    expect(await within(dialog).findByText('Please enter a reason.')).toBeInTheDocument()
    expect(h.changes).toHaveLength(0)
    await user.type(within(dialog).getByLabelText('Feedback for the student'), 'Needs more backend depth')
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }))
    await waitFor(() => expect(h.changes).toEqual([[11, 'REJECTED', 'Needs more backend depth']]))
  })

  it('cancelling the rejection dialog moves nothing', async () => {
    const user = userEvent.setup()
    await openBoard(user)
    drag(within(column('Applied')).getByRole('article', { name: /Asha Rao/ }), column('Not selected'))
    const dialog = await screen.findByRole('dialog', { name: 'Reject Asha Rao' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(h.changes).toHaveLength(0)
    expect(within(column('Applied')).getByText('Asha Rao')).toBeInTheDocument()
  })

  it('shows an empty state when nobody has applied', async () => {
    h.rows = []
    localStorage.setItem(VIEW_KEY, 'board')
    renderPage()
    expect(await screen.findByText('No applications yet')).toBeInTheDocument()
  })
})

/** Fires dragover and reports whether the column cancelled it (which is how a drop target says "yes"). */
function createEventWithPrevent(target, dataTransfer) {
  const e = createEvent.dragOver(target, { dataTransfer })
  fireEvent(target, e)
  return e
}
