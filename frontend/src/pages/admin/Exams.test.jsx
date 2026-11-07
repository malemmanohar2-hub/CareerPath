import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdminExams from './Exams'

const h = vi.hoisted(() => ({ exams: [], fail: null }))

vi.mock('../../services/examService', () => ({
  adminExamService: { list: async () => { if (h.fail) throw h.fail; return JSON.parse(JSON.stringify(h.exams)) } },
}))

const stats = (over = {}) => ({ eligible: 0, assigned: 0, notStarted: 0, inProgress: 0, submitted: 0, absent: 0, passed: 0, failed: 0, ...over })
const exam = (id, status, over = {}) => ({
  id, jobId: id * 10, jobTitle: `Job ${id}`, companyName: `Company ${id}`, title: `Exam ${id}`, status, durationMinutes: 90, passPercent: 50, negativeMarking: 0,
  opensAt: '2026-12-01T04:30:00Z', closesAt: '2026-12-03T04:30:00Z', questionCount: 10, totalMarks: 20, stats: stats(), ...over,
})
const renderPage = () => render(<MemoryRouter><AdminExams /></MemoryRouter>)
const names = () => screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0].textContent)

describe('Admin exams', () => {
  beforeEach(() => {
    h.fail = null
    h.exams = [
      exam(1, 'PUBLISHED', { stats: stats({ assigned: 4, notStarted: 1, inProgress: 1, submitted: 2, passed: 1, failed: 1 }) }),
      exam(2, 'CLOSED', { stats: stats({ assigned: 3, submitted: 2, absent: 1, passed: 2 }) }),
      exam(3, 'DRAFT'),
    ]
  })

  it('lists every company\'s exams with appearance and pass figures', async () => {
    renderPage()
    expect(await screen.findByText('Exam 1')).toBeInTheDocument()
    expect(screen.getByText('Job 1 · Company 1')).toBeInTheDocument()
    const live = within(screen.getByRole('row', { name: /Exam 1/ }))
    expect(live.getByText('Live')).toBeInTheDocument()
    expect(live.getByText('3 of 4')).toBeInTheDocument()
    expect(live.getByRole('progressbar', { name: 'Exam 1 appeared' })).toHaveAttribute('aria-valuenow', '75')
    const closed = within(screen.getByRole('row', { name: /Exam 2/ }))
    expect(closed.getByText('1 absent')).toBeInTheDocument()
  })

  it('links to read-only results for published exams only', async () => {
    renderPage()
    await screen.findByText('Exam 1')
    expect(screen.getByRole('link', { name: 'View results of Exam 1' })).toHaveAttribute('href', '/admin/exams/1')
    expect(screen.getByRole('link', { name: 'View results of Exam 2' })).toHaveAttribute('href', '/admin/exams/2')
    expect(screen.queryByRole('link', { name: /View results of Exam 3/ })).not.toBeInTheDocument()
    expect(within(screen.getByRole('row', { name: /Exam 3/ })).getByText('Not published')).toBeInTheDocument()
  })

  it('counts on the cards and narrows the list when one is clicked', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Exam 1')
    expect(screen.getByRole('button', { name: /^Live 1/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Closed 1/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Drafts 1/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Yet to appear 1/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Closed/ }))
    expect(names()).toEqual([expect.stringContaining('Exam 2')])
    await user.click(screen.getByRole('button', { name: /^Closed/ }))
    expect(names()).toHaveLength(3)
    await user.click(screen.getByRole('button', { name: /^Yet to appear/ }))
    expect(names()).toEqual([expect.stringContaining('Exam 1')])
  })

  it('searches by exam, job or company', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Exam 1')
    await user.type(screen.getByRole('searchbox'), 'company 2')
    expect(names()).toEqual([expect.stringContaining('Exam 2')])
    await user.clear(screen.getByRole('searchbox'))
    await user.type(screen.getByRole('searchbox'), 'zzz')
    expect(await screen.findByText('No exams match')).toBeInTheDocument()
  })

  it('explains when no exam exists yet', async () => {
    h.exams = []
    renderPage()
    expect(await screen.findByText('No online exams yet')).toBeInTheDocument()
  })

  it('shows the server message when the list cannot be loaded', async () => {
    h.fail = Object.assign(new Error('x'), { response: { status: 500, data: { message: 'Exams are unavailable.' } } })
    renderPage()
    expect(await screen.findByText('Exams are unavailable.')).toBeInTheDocument()
  })
})
