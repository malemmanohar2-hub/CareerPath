import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ExamResults from './ExamResults'

const h = vi.hoisted(() => ({
  data: null, fail: null, adminAsked: [], recruiterAsked: [], extended: [], closed: [], reset: [], decided: [], saved: [], actionFail: null, decideResult: { advanced: 1, rejected: 2 },
}))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: () => {}, info: () => {} }) }))
vi.mock('../../utils/files', async (orig) => ({ ...(await orig()), saveBlob: (blob, name) => h.saved.push({ blob, name }) }))
vi.mock('../../services/examService', () => ({
  recruiterExamService: {
    results: async (id) => { h.recruiterAsked.push(id); if (h.fail) throw h.fail; return JSON.parse(JSON.stringify(h.data)) },
    extend: async (id, closesAt) => { if (h.actionFail) throw h.actionFail; h.extended.push([id, closesAt]); return {} },
    close: async (id) => { if (h.actionFail) throw h.actionFail; h.closed.push(id); return {} },
    resetAttempt: async (id, attemptId) => { if (h.actionFail) throw h.actionFail; h.reset.push([id, attemptId]); return {} },
    decide: async (id, body) => { if (h.actionFail) throw h.actionFail; h.decided.push([id, body]); return h.decideResult },
  },
  adminExamService: { results: async (id) => { h.adminAsked.push(id); return JSON.parse(JSON.stringify(h.data)) } },
}))

const exam = (status, over = {}) => ({
  id: 4, jobId: 7, jobTitle: 'Backend Engineer', companyName: 'Nimbus', title: 'Backend test', status, durationMinutes: 60, passPercent: 50, negativeMarking: 0,
  opensAt: '2030-12-01T04:30:00Z', closesAt: '2030-12-03T04:30:00Z', publishedAt: '2030-11-30T04:30:00Z', questionCount: 10, totalMarks: 20,
  stats: { eligible: 5, assigned: 5, notStarted: 1, inProgress: 1, submitted: 2, absent: 1, passed: 1, failed: 1 }, ...over,
})
const row = (attemptId, name, over = {}) => ({
  attemptId, applicationId: attemptId * 100, studentName: name, studentEmail: `${name.toLowerCase()}@college.edu`, department: 'CSE', cgpa: 8.2, applicationStatus: 'ASSESSMENT',
  status: 'NOT_STARTED', score: null, maxScore: null, percent: null, passed: null, startedAt: null, submittedAt: null, autoSubmitted: false, timeTakenSeconds: null, tabSwitches: 0, topics: [], ...over,
})
const results = (status = 'CLOSED') => ({
  exam: exam(status),
  summary: { assigned: 5, appeared: 3, absent: 1, passed: 1, failed: 1, averagePercent: 55, highestPercent: 80 },
  rows: [
    row(1, 'Ana', { status: 'SUBMITTED', score: 16, maxScore: 20, percent: 80, passed: true, timeTakenSeconds: 1500, topics: [{ topic: 'Aptitude', earned: 8, max: 10 }, { topic: 'Technical', earned: 8, max: 10 }] }),
    row(2, 'Ben', { status: 'SUBMITTED', score: 6, maxScore: 20, percent: 30, passed: false, autoSubmitted: true, timeTakenSeconds: 3600, tabSwitches: 4 }),
    row(3, 'Cara', { status: 'ABSENT' }),
    row(4, 'Dev', { status: 'IN_PROGRESS' }),
    row(5, 'Eli'),
  ],
})

const renderPage = (props = {}, path = '/recruiter/exams/4') => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/recruiter/exams/:id" element={<ExamResults {...props} />} />
      <Route path="/admin/exams/:id" element={<ExamResults readOnly />} />
    </Routes>
  </MemoryRouter>,
)
const rowOf = (name) => screen.getByRole('row', { name: new RegExp(name) })
const names = () => screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0].textContent)

describe('ExamResults', () => {
  beforeEach(() => {
    h.data = results('CLOSED'); h.fail = null; h.actionFail = null
    for (const k of ['adminAsked', 'recruiterAsked', 'extended', 'closed', 'reset', 'decided', 'saved']) h[k].length = 0
  })
  afterEach(() => vi.restoreAllMocks())

  it('shows the exam, the summary figures and every candidate', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Backend test' })).toBeInTheDocument()
    expect(screen.getByText(/Backend Engineer · Nimbus/)).toBeInTheDocument()
    expect(screen.getByText('Closed')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Assigned 5/ })).toHaveTextContent('1 yet to start')
    expect(screen.getByRole('button', { name: /^Appeared 3/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Absent 1/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Passed 1/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Failed 1/ })).toBeInTheDocument()
    expect(screen.getByText('55%')).toBeInTheDocument()
    expect(screen.getByText('Highest 80%')).toBeInTheDocument()
    expect(names()).toEqual(expect.arrayContaining([expect.stringContaining('Ana'), expect.stringContaining('Ben'), expect.stringContaining('Cara'), expect.stringContaining('Dev'), expect.stringContaining('Eli')]))
    expect(names()).toHaveLength(5)
  })

  it('shows scores, topic bars, time and a warning for many tab switches', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Backend test' })
    const ana = within(rowOf('Ana'))
    expect(ana.getByText('Passed')).toBeInTheDocument()
    expect(ana.getByText('16 / 20')).toBeInTheDocument()
    expect(ana.getByText('(80%)')).toBeInTheDocument()
    expect(ana.getByRole('list', { name: 'Ana topic scores' })).toHaveTextContent('Aptitude8/10')
    expect(ana.getByText('25 min')).toBeInTheDocument()
    expect(ana.getByRole('link', { name: 'Ana' })).toHaveAttribute('href', '/recruiter/applications/100')
    expect(ana.getByText('Assessment')).toBeInTheDocument()

    const ben = within(rowOf('Ben'))
    expect(ben.getByText('Failed')).toBeInTheDocument()
    expect(ben.getByText('Auto-submitted')).toBeInTheDocument()
    expect(ben.getByTitle('Left the exam tab several times')).toHaveTextContent('4')
    expect(within(rowOf('Ana')).queryByTitle('Left the exam tab several times')).not.toBeInTheDocument()

    expect(within(rowOf('Cara')).getByText('Absent')).toBeInTheDocument()
    expect(within(rowOf('Dev')).getByText('In progress')).toBeInTheDocument()
    expect(within(rowOf('Eli')).getByText('Not started')).toBeInTheDocument()
  })

  describe('skill fit', () => {
    const withRows = (rows, over = {}) => { h.data = { ...results('CLOSED'), exam: exam('CLOSED', over), rows } }
    const fit = (name) => within(rowOf(name)).queryByTitle(/pass mark/)

    it('shows Strong, Meets or Below for submitted attempts, against the pass mark of the exam', async () => {
      withRows([
        row(1, 'Ana', { status: 'SUBMITTED', score: 16, maxScore: 20, percent: 80, passed: true }),
        row(2, 'Ben', { status: 'SUBMITTED', score: 11, maxScore: 20, percent: 55, passed: true }),
        row(3, 'Cara', { status: 'SUBMITTED', score: 6, maxScore: 20, percent: 30, passed: false }),
      ])
      renderPage()
      await screen.findByRole('heading', { name: 'Backend test' })
      expect(screen.getByRole('columnheader', { name: 'Skill fit' })).toBeInTheDocument()
      expect(within(fit('Ana')).getByText('Strong')).toBeInTheDocument()
      expect(within(fit('Ben')).getByText('Meets')).toBeInTheDocument()
      expect(within(fit('Cara')).getByText('Below')).toBeInTheDocument()
    })

    it('moves with the pass mark', async () => {
      withRows([row(1, 'Ana', { status: 'SUBMITTED', score: 16, maxScore: 20, percent: 80, passed: true })], { passPercent: 65 })
      renderPage()
      await screen.findByRole('heading', { name: 'Backend test' })
      expect(within(fit('Ana')).getByText('Meets')).toBeInTheDocument() // 80 < 65 + 20
    })

    it('is not shown for attempts that were never submitted', async () => {
      renderPage()
      await screen.findByRole('heading', { name: 'Backend test' })
      for (const name of ['Cara', 'Dev', 'Eli']) expect(fit(name)).toBeNull()
    })

    it('draws a bar per topic from topicScores, and copes without them', async () => {
      withRows([
        row(1, 'Ana', { status: 'SUBMITTED', score: 16, maxScore: 20, percent: 80, passed: true, topics: undefined,
          topicScores: [{ topic: 'Coding & Technical', score: 5.5, max: 8, percent: 68.75 }, { topic: 'Verbal Ability', score: 2, max: 2, percent: 100 }] }),
        row(2, 'Ben', { status: 'SUBMITTED', score: 6, maxScore: 20, percent: 30, passed: false, topics: undefined }),
      ])
      renderPage()
      await screen.findByRole('heading', { name: 'Backend test' })
      const list = within(rowOf('Ana')).getByRole('list', { name: 'Ana topic scores' })
      expect(list).toHaveTextContent('Coding & Technical5.5/8')
      expect(within(list).getByRole('progressbar', { name: 'Ana Coding & Technical' })).toHaveAttribute('aria-valuenow', '69')
      expect(within(list).getByRole('progressbar', { name: 'Ana Verbal Ability' })).toHaveAttribute('aria-valuenow', '100')
      expect(within(rowOf('Ben')).queryByRole('list', { name: 'Ben topic scores' })).toBeNull()
    })
  })

  it('narrows the table from the cards and clears again', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('heading', { name: 'Backend test' })
    await user.click(screen.getByRole('button', { name: /^Passed/ }))
    expect(screen.getByRole('button', { name: /^Passed/ })).toHaveAttribute('aria-pressed', 'true')
    expect(names()).toEqual([expect.stringContaining('Ana')])

    await user.click(screen.getByRole('button', { name: /^Absent/ }))
    expect(names()).toEqual([expect.stringContaining('Cara')])

    await user.click(screen.getByRole('button', { name: /^Appeared/ }))
    expect(names()).toHaveLength(3)
    expect(screen.queryByText('Cara')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Failed/ }))
    expect(names()).toEqual([expect.stringContaining('Ben')])
    await user.click(screen.getByRole('button', { name: /^Failed/ }))
    expect(names()).toHaveLength(5)

    await user.click(screen.getByRole('button', { name: /^Passed/ }))
    await user.click(screen.getByRole('button', { name: /^Assigned/ }))
    expect(names()).toHaveLength(5)
  })

  it('shows an empty state when nobody is assigned yet', async () => {
    h.data = { ...results('PUBLISHED'), rows: [], summary: { assigned: 0, appeared: 0, absent: 0, passed: 0, failed: 0, averagePercent: null, highestPercent: null } }
    renderPage()
    expect(await screen.findByText('No candidates assigned yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Export CSV/ })).toBeDisabled()
  })

  it('exports the visible rows as a CSV file', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('heading', { name: 'Backend test' })
    await user.click(screen.getByRole('button', { name: /^Passed/ }))
    await user.click(screen.getByRole('button', { name: /Export CSV/ }))
    expect(h.saved).toHaveLength(1)
    expect(h.saved[0].name).toBe('exam-4-results.csv')
    expect(h.saved[0].blob.type).toContain('text/csv')
    expect(h.saved[0].blob.size).toBeGreaterThan(50)
  })

  describe('while the exam is live', () => {
    beforeEach(() => { h.data = results('PUBLISHED') })

    it('offers extend, close and reset, and no decision yet', async () => {
      renderPage()
      await screen.findByRole('heading', { name: 'Backend test' })
      expect(screen.getByText('Live')).toBeInTheDocument()
      expect(screen.getByText(/Results refresh on their own every 30 seconds/)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Extend window/ })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Close exam' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Decide next step/ })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Reset attempt of Ana' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Reset attempt of Dev' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Reset attempt of Eli' })).not.toBeInTheDocument() // has not started
    })

    it('refreshes by itself every 30 seconds, and only while live', async () => {
      const spy = vi.spyOn(globalThis, 'setInterval')
      const { unmount } = renderPage()
      await screen.findByRole('heading', { name: 'Backend test' })
      expect(spy.mock.calls.some(([, ms]) => ms === 30000)).toBe(true)
      unmount()
      spy.mockClear()
      h.data = results('CLOSED')
      renderPage()
      await screen.findByRole('heading', { name: 'Backend test' })
      expect(spy.mock.calls.some(([, ms]) => ms === 30000)).toBe(false)
    })

    it('extends the closing time, refusing a time in the past', async () => {
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('button', { name: /Extend window/ }))
      const dialog = screen.getByRole('dialog', { name: 'Extend the window' })
      const input = within(dialog).getByLabelText('Closes')
      expect(input.value).toMatch(/^2030-12-03T/)
      fireEvent.change(input, { target: { value: '2020-01-01T10:00' } })
      await user.click(within(dialog).getByRole('button', { name: 'Update closing time' }))
      expect(await within(dialog).findByText('The new closing time must be in the future.')).toBeInTheDocument()
      expect(h.extended).toEqual([])
      fireEvent.change(input, { target: { value: '2031-01-05T10:00' } })
      await user.click(within(dialog).getByRole('button', { name: 'Update closing time' }))
      await waitFor(() => expect(h.extended).toHaveLength(1))
      expect(h.extended[0][0]).toBe('4')
      expect(h.extended[0][1]).toMatch(/^2031-01-05T\d\d:\d\d:00\.000Z$/)
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('closes the exam only after confirming', async () => {
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('button', { name: 'Close exam' }))
      const dialog = screen.getByRole('dialog', { name: 'Close this exam now?' })
      expect(h.closed).toEqual([])
      await user.click(within(dialog).getByRole('button', { name: 'Close exam' }))
      await waitFor(() => expect(h.closed).toEqual(['4']))
    })

    it('resets one candidate after confirming', async () => {
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('button', { name: 'Reset attempt of Dev' }))
      const dialog = screen.getByRole('dialog', { name: 'Reset this attempt?' })
      expect(within(dialog).getByText(/Dev's answers are erased/)).toBeInTheDocument()
      await user.click(within(dialog).getByRole('button', { name: 'Reset attempt' }))
      await waitFor(() => expect(h.reset).toEqual([['4', 4]]))
    })

    it('keeps the page and the dialog flow working when an action fails', async () => {
      const user = userEvent.setup()
      h.actionFail = Object.assign(new Error('x'), { response: { status: 409, data: { message: 'The exam is already closed.' } } })
      renderPage()
      await user.click(await screen.findByRole('button', { name: 'Close exam' }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close exam' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(h.closed).toEqual([])
      expect(screen.getByRole('heading', { name: 'Backend test' })).toBeInTheDocument()
    })
  })

  describe('after the exam has closed', () => {
    it('offers no live actions, only the decision', async () => {
      renderPage()
      await screen.findByRole('heading', { name: 'Backend test' })
      expect(screen.queryByRole('button', { name: /Extend window/ })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Close exam' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Reset attempt/ })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Decide next step/ })).toBeInTheDocument()
    })

    it('needs something to do, and feedback when rejecting', async () => {
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('button', { name: /Decide next step/ }))
      const dialog = screen.getByRole('dialog', { name: 'Decide the next step' })
      expect(within(dialog).getByText(/1 candidate passed and 2 candidates failed or did not appear/)).toBeInTheDocument()
      await user.click(within(dialog).getByRole('button', { name: 'Apply' }))
      expect(await within(dialog).findByText('Choose at least one thing to do.')).toBeInTheDocument()

      await user.click(within(dialog).getByRole('checkbox', { name: /Reject everyone who failed or was absent/ }))
      await user.click(within(dialog).getByRole('button', { name: 'Apply' }))
      expect(await within(dialog).findByText('Write the feedback the candidates will see.')).toBeInTheDocument()
      expect(h.decided).toEqual([])
    })

    it('moves the passers on and rejects the rest in one go', async () => {
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('button', { name: /Decide next step/ }))
      const dialog = screen.getByRole('dialog', { name: 'Decide the next step' })
      await user.selectOptions(within(dialog).getByLabelText('Move everyone who passed to'), 'TECHNICAL_INTERVIEW')
      await user.click(within(dialog).getByRole('checkbox', { name: /Reject everyone/ }))
      await user.type(within(dialog).getByLabelText('Feedback they will see'), '  Thank you for taking the test.  ')
      await user.click(within(dialog).getByRole('button', { name: 'Apply' }))
      await waitFor(() => expect(h.decided).toEqual([['4', { advanceTo: 'TECHNICAL_INTERVIEW', rejectOthers: true, feedback: 'Thank you for taking the test.' }]]))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('can move the passers on without rejecting anyone', async () => {
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('button', { name: /Decide next step/ }))
      const dialog = screen.getByRole('dialog')
      await user.selectOptions(within(dialog).getByLabelText('Move everyone who passed to'), 'HR_INTERVIEW')
      await user.click(within(dialog).getByRole('button', { name: 'Apply' }))
      await waitFor(() => expect(h.decided).toEqual([['4', { advanceTo: 'HR_INTERVIEW', rejectOthers: false, feedback: '' }]]))
    })
  })

  describe('read only (placement office)', () => {
    it('uses the admin service and offers no actions or application links', async () => {
      h.data = results('PUBLISHED')
      renderPage({}, '/admin/exams/4')
      await screen.findByRole('heading', { name: 'Backend test' })
      expect(h.adminAsked).toEqual(['4'])
      expect(h.recruiterAsked).toEqual([])
      for (const name of [/Extend window/, 'Close exam', /Decide next step/, /Reset attempt/]) {
        expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
      }
      expect(screen.queryByRole('link', { name: 'Ana' })).not.toBeInTheDocument()
      expect(screen.getByText('Ana')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /Back to exams/ })).toHaveAttribute('href', '/admin/exams')
      expect(screen.getByRole('button', { name: /Export CSV/ })).toBeEnabled()
    })
  })

  it('shows the server message when the results cannot be loaded', async () => {
    h.fail = Object.assign(new Error('x'), { response: { status: 404, data: { message: 'Exam not found.' } } })
    renderPage()
    expect(await screen.findByText('Exam not found.')).toBeInTheDocument()
  })
})
