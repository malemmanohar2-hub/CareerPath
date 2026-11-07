import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import StudentExamRunner from './ExamRunner'

const h = vi.hoisted(() => ({
  paper: null, startFail: null, getResult: null,
  saveFail: 0, saveError: null, saveDelay: 0, events: [], saved: [], submitted: [], submitFail: 0, violations: [], violationFail: false, started: [], toasts: [],
}))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: (m) => h.toasts.push(m), info: () => {} }) }))
vi.mock('../../services/examService', () => ({
  studentExamService: {
    start: async (id) => { h.started.push(id); if (h.startFail) throw h.startFail; return JSON.parse(JSON.stringify(h.paper())) },
    get: async () => { if (h.getResult instanceof Error) throw h.getResult; return h.getResult },
    saveAnswer: async (id, questionId, optionIds) => {
      if (h.saveError) throw h.saveError
      if (h.saveFail > 0) { h.saveFail -= 1; throw Object.assign(new Error('offline'), { code: 'ERR_NETWORK' }) }
      if (h.saveDelay) await new Promise((r) => setTimeout(r, h.saveDelay))
      h.events.push('save')
      h.saved.push([id, questionId, optionIds])
      return { deadlineAt: null, serverNow: null }
    },
    reportViolation: async (id, type) => {
      h.violations.push([id, type])
      if (h.violationFail) throw new Error('offline')
      return { tabSwitches: h.violations.length }
    },
    submit: async (id) => {
      h.submitted.push(id)
      h.events.push('submit')
      if (h.submitFail > 0) { h.submitFail -= 1; throw Object.assign(new Error('x'), { response: { status: 500, data: { message: 'Server hiccup.' } } }) }
      return {}
    },
  },
}))

const MIN = 60000
const iso = (ms) => new Date(Date.now() + ms).toISOString()
const apiError = (status, message, fieldErrors = []) => Object.assign(new Error(message), { response: { status, data: { status, message, fieldErrors } } })
const paper = (over = {}) => ({
  examId: 7, attemptId: 70, title: 'Backend screening test', durationMinutes: 30, startedAt: iso(0), deadlineAt: iso(30 * MIN), serverNow: iso(0),
  totalMarks: 6, negativeMarking: 0.25,
  questions: [
    { id: 101, topic: 'Java', prompt: 'Which keyword stops a class being extended?', kind: 'SINGLE', marks: 2,
      options: [{ id: 1001, label: 'final' }, { id: 1002, label: 'static' }, { id: 1003, label: 'abstract' }] },
    { id: 102, topic: 'Aptitude', prompt: 'Pick the prime numbers.', kind: 'MULTIPLE', marks: 2,
      options: [{ id: 2001, label: 'two' }, { id: 2002, label: 'four' }, { id: 2003, label: 'seven' }] },
    { id: 103, topic: 'SQL', prompt: 'What does an inner join return?', kind: 'SINGLE', marks: 2,
      options: [{ id: 3001, label: 'matching rows' }, { id: 3002, label: 'all rows' }] },
  ],
  answers: {}, ...over,
})

function ResultPage() {
  const loc = useLocation()
  return <div>result page{loc.state?.notice ? `: ${loc.state.notice}` : ''}</div>
}
const renderRunner = () => render(
  <MemoryRouter initialEntries={['/student/exams/7/take']}>
    <Routes>
      <Route path="/student/exams/:id/take" element={<StudentExamRunner />} />
      <Route path="/student/exams/:id" element={<ResultPage />} />
      <Route path="/student/exams" element={<div>exam list</div>} />
    </Routes>
  </MemoryRouter>,
)
const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
const advance = (ms) => act(async () => { vi.advanceTimersByTime(ms) })
const clock = () => screen.getByRole('timer').textContent
const hide = (hidden) => Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })

describe('StudentExamRunner page', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    h.paper = () => paper()
    h.startFail = null; h.getResult = null; h.saveFail = 0; h.saveError = null; h.saveDelay = 0; h.events.length = 0; h.submitFail = 0; h.violationFail = false
    h.saved.length = 0; h.submitted.length = 0; h.violations.length = 0; h.started.length = 0; h.toasts.length = 0
  })
  afterEach(() => { vi.useRealTimers(); hide(false) })

  describe('the paper', () => {
    it('starts (or resumes) the attempt and shows the first question', async () => {
      renderRunner()
      expect(await screen.findByText('Which keyword stops a class being extended?')).toBeInTheDocument()
      expect(h.started[0]).toBe('7')
      expect(screen.getByText('Question 1 of 3')).toBeInTheDocument()
      expect(screen.getByText('Java')).toBeInTheDocument()
      expect(screen.getByText('2 marks')).toBeInTheDocument()
      expect(screen.getByText('Wrong answer: -25% of marks')).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Backend screening test' })).toBeInTheDocument()
    })

    it('counts down to the deadline', async () => {
      renderRunner()
      await screen.findByRole('timer')
      expect(clock()).toMatch(/^(30:00|29:59)$/)
      await advance(65000)
      expect(clock()).toMatch(/^(28:55|28:54)$/)
    })

    it('uses the server clock, not the device clock, to work out the time left', async () => {
      // This device is 10 minutes behind the server; the deadline is 30 minutes after the server's "now".
      h.paper = () => paper({ serverNow: iso(10 * MIN), deadlineAt: iso(40 * MIN) })
      renderRunner()
      await screen.findByRole('timer')
      expect(clock()).toMatch(/^(30:00|29:59)$/)
    })

    it('shows the time left in amber under five minutes and red under one', async () => {
      h.paper = () => paper({ deadlineAt: iso(5 * MIN - 2000) })
      renderRunner()
      const timer = await screen.findByRole('timer')
      expect(timer.className).toMatch(/amber/)
      await advance(4 * MIN + 5000)
      expect(timer.className).toMatch(/red/)
    })

    it('announces the time left to screen readers at the thresholds', async () => {
      h.paper = () => paper({ deadlineAt: iso(10 * MIN - 2000) })
      renderRunner()
      await screen.findByRole('timer')
      expect(await screen.findByText('10 minutes remaining.')).toBeInTheDocument()
      await advance(5 * MIN + 3000)
      expect(screen.getByText('5 minutes remaining.')).toBeInTheDocument()
    })

    it('pre-selects answers already saved on the server', async () => {
      h.paper = () => paper({ answers: { 101: [1002], 102: [2001, 2003] } })
      const u = user()
      renderRunner()
      expect(await screen.findByRole('radio', { name: 'static' })).toBeChecked()
      expect(screen.getByRole('radio', { name: 'final' })).not.toBeChecked()
      expect(screen.getByRole('button', { name: 'Question 1, answered' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Question 3, not answered' })).toBeInTheDocument()
      await u.click(screen.getByRole('button', { name: 'Next' }))
      expect(screen.getByRole('checkbox', { name: 'two' })).toBeChecked()
      expect(screen.getByRole('checkbox', { name: 'four' })).not.toBeChecked()
      expect(screen.getByRole('checkbox', { name: 'seven' })).toBeChecked()
    })
  })

  describe('answering', () => {
    it('saves a single-choice answer at once, and replaces it when another is picked', async () => {
      const u = user()
      renderRunner()
      await u.click(await screen.findByRole('radio', { name: 'final' }))
      await waitFor(() => expect(h.saved).toEqual([['7', 101, [1001]]]))
      await u.click(screen.getByRole('radio', { name: 'abstract' }))
      await waitFor(() => expect(h.saved.at(-1)).toEqual(['7', 101, [1003]]))
      expect(screen.getByRole('radio', { name: 'final' })).not.toBeChecked()
      expect(screen.getByRole('radio', { name: 'abstract' })).toBeChecked()
      expect(screen.getByText('Select one answer')).toBeInTheDocument()
    })

    it('lets several options be ticked and unticked on a multiple-choice question', async () => {
      const u = user()
      renderRunner()
      await u.click(await screen.findByRole('button', { name: 'Next' }))
      expect(screen.getByText('Select all that apply')).toBeInTheDocument()
      await u.click(screen.getByRole('checkbox', { name: 'seven' }))
      await u.click(screen.getByRole('checkbox', { name: 'two' }))
      await waitFor(() => expect(h.saved.at(-1)).toEqual(['7', 102, [2001, 2003]]))
      await u.click(screen.getByRole('checkbox', { name: 'seven' }))
      await waitFor(() => expect(h.saved.at(-1)).toEqual(['7', 102, [2001]]))
      expect(screen.getByRole('checkbox', { name: 'two' })).toBeChecked()
      expect(screen.getByRole('checkbox', { name: 'seven' })).not.toBeChecked()
    })

    it('clears an answer by sending an empty selection', async () => {
      const u = user()
      renderRunner()
      const clear = await screen.findByRole('button', { name: 'Clear answer' })
      expect(clear).toBeDisabled()
      await u.click(screen.getByRole('radio', { name: 'final' }))
      await u.click(clear)
      await waitFor(() => expect(h.saved.at(-1)).toEqual(['7', 101, []]))
      expect(screen.getByRole('radio', { name: 'final' })).not.toBeChecked()
      expect(screen.getByRole('button', { name: 'Question 1, not answered' })).toBeInTheDocument()
    })

    it('says Saved once the server has the answer', async () => {
      const u = user()
      renderRunner()
      await u.click(await screen.findByRole('radio', { name: 'final' }))
      expect(await screen.findByText('Saved')).toBeInTheDocument()
    })

    it('keeps the selection when saving fails, says so, and retries until it works', async () => {
      h.saveFail = 1
      const u = user()
      renderRunner()
      await u.click(await screen.findByRole('radio', { name: 'final' }))
      expect(await screen.findByText('Not saved, retrying')).toBeInTheDocument()
      expect(screen.getByRole('radio', { name: 'final' })).toBeChecked()
      expect(h.saved).toEqual([])
      await advance(3500)
      await waitFor(() => expect(h.saved).toEqual([['7', 101, [1001]]]))
      expect(await screen.findByText('Saved')).toBeInTheDocument()
    })
  })

  describe('moving around', () => {
    it('goes forwards and backwards, and the last question offers the review step', async () => {
      const u = user()
      renderRunner()
      const previous = await screen.findByRole('button', { name: 'Previous' })
      expect(previous).toBeDisabled()
      await u.click(screen.getByRole('button', { name: 'Next' }))
      expect(screen.getByText('Question 2 of 3')).toBeInTheDocument()
      await u.click(screen.getByRole('button', { name: 'Next' }))
      expect(screen.getByText('Question 3 of 3')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Review and submit' })).toBeInTheDocument()
      await u.click(screen.getByRole('button', { name: 'Previous' }))
      expect(screen.getByText('Question 2 of 3')).toBeInTheDocument()
    })

    it('jumps to any question from the palette and shows which one is current', async () => {
      const u = user()
      renderRunner()
      await u.click(await screen.findByRole('button', { name: 'Question 3, not answered' }))
      expect(screen.getByText('What does an inner join return?')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Question 3, not answered' })).toHaveAttribute('aria-current', 'step')
      expect(screen.getByRole('button', { name: 'Question 1, not answered' })).not.toHaveAttribute('aria-current')
    })

    it('shows answered questions in the palette and the running count', async () => {
      const u = user()
      renderRunner()
      await u.click(await screen.findByRole('radio', { name: 'final' }))
      expect(screen.getByRole('button', { name: 'Question 1, answered' })).toBeInTheDocument()
      expect(screen.getByText('1 of 3 answered')).toBeInTheDocument()
    })

    it('marks a question for review and unmarks it again', async () => {
      const u = user()
      renderRunner()
      await u.click(await screen.findByRole('button', { name: 'Mark for review' }))
      expect(screen.getByRole('button', { name: 'Question 1, not answered, marked for review' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Unmark review' })).toHaveAttribute('aria-pressed', 'true')
      await u.click(screen.getByRole('button', { name: 'Unmark review' }))
      expect(screen.getByRole('button', { name: 'Question 1, not answered' })).toBeInTheDocument()
    })
  })

  describe('handing in', () => {
    it('asks first, summarising what is answered, then submits and shows the result', async () => {
      const u = user()
      renderRunner()
      await u.click(await screen.findByRole('radio', { name: 'final' }))
      await u.click(screen.getByRole('button', { name: 'Mark for review' }))
      await u.click(screen.getByRole('button', { name: 'Submit exam' }))
      const dialog = within(screen.getByRole('dialog', { name: 'Submit your exam?' }))
      expect(dialog.getByText(/of 3 questions answered/).closest('li')).toHaveTextContent('1 of 3 questions answered')
      expect(dialog.getByText('not answered').closest('li')).toHaveTextContent('2 not answered')
      expect(dialog.getByText('marked for review').closest('li')).toHaveTextContent('1 marked for review')
      expect(dialog.getByText(/They score no marks/)).toBeInTheDocument()
      expect(h.submitted).toEqual([])
      await u.click(dialog.getByRole('button', { name: 'Submit exam' }))
      expect(await screen.findByText('result page')).toBeInTheDocument()
      expect(h.submitted).toEqual(['7'])
    })

    it('does not submit when the student chooses to keep working', async () => {
      const u = user()
      renderRunner()
      await u.click(await screen.findByRole('button', { name: 'Submit exam' }))
      await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Keep working' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(h.submitted).toEqual([])
      expect(screen.getByText('Question 1 of 3')).toBeInTheDocument()
    })

    it('opens the same confirmation from the last question', async () => {
      const u = user()
      renderRunner()
      await u.click(await screen.findByRole('button', { name: 'Question 3, not answered' }))
      await u.click(screen.getByRole('button', { name: 'Review and submit' }))
      expect(screen.getByRole('dialog', { name: 'Submit your exam?' })).toBeInTheDocument()
    })

    it('waits for an answer that is still being saved before submitting, so nothing is lost', async () => {
      h.saveDelay = 2000
      const u = user()
      renderRunner()
      await u.click(await screen.findByRole('radio', { name: 'final' }))
      await u.click(screen.getByRole('button', { name: 'Submit exam' }))
      await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Submit exam' }))
      expect(h.submitted).toEqual([]) // the save has not finished yet
      await advance(2500)
      await screen.findByText('result page')
      expect(h.events).toEqual(['save', 'submit'])
    })

    it('stays on the exam and says why when the submit fails', async () => {
      h.submitFail = 1
      const u = user()
      renderRunner()
      await u.click(await screen.findByRole('button', { name: 'Submit exam' }))
      await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Submit exam' }))
      await waitFor(() => expect(h.toasts).toEqual(['Server hiccup.']))
      expect(screen.queryByText('result page')).not.toBeInTheDocument()
      expect(screen.getByText('Question 1 of 3')).toBeInTheDocument()
      // and the student can try again
      await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Submit exam' }))
      expect(await screen.findByText('result page')).toBeInTheDocument()
    })
  })

  describe('running out of time', () => {
    it('submits by itself when the clock reaches zero and shows the result', async () => {
      h.paper = () => paper({ deadlineAt: iso(3000) })
      const u = user()
      renderRunner()
      await u.click(await screen.findByRole('radio', { name: 'final' }))
      await advance(4500)
      expect(await screen.findByText('result page')).toBeInTheDocument()
      expect(h.submitted).toEqual(['7'])
      expect(h.saved).toEqual([['7', 101, [1001]]]) // the answer was saved before the hand-in
    })

    it('keeps trying to submit when the network fails at the deadline', async () => {
      h.paper = () => paper({ deadlineAt: iso(2000) })
      h.submitFail = 2
      renderRunner()
      await screen.findByRole('timer')
      await advance(3500)
      expect(await screen.findByText('Time is up')).toBeInTheDocument()
      await advance(7000)
      expect(await screen.findByText('result page')).toBeInTheDocument()
      expect(h.submitted).toHaveLength(3)
    })

    it('submits straight away when the student comes back after the deadline', async () => {
      h.paper = () => paper({ deadlineAt: iso(-5000) })
      renderRunner()
      expect(await screen.findByText('result page')).toBeInTheDocument()
      expect(h.submitted).toEqual(['7'])
    })

    it('submits and shows the result when the server says time is up while saving', async () => {
      h.saveError = apiError(409, 'Time is up.', [{ field: 'examTimeUp', message: 'The time for this exam is over.' }])
      const u = user()
      renderRunner()
      await u.click(await screen.findByRole('radio', { name: 'final' }))
      expect(await screen.findByText('result page')).toBeInTheDocument()
      expect(h.submitted).toEqual(['7'])
    })

    it('submits once and shows the server message for any other conflict while saving', async () => {
      h.saveError = apiError(409, 'This exam has been closed by the recruiter.')
      const u = user()
      renderRunner()
      await u.click(await screen.findByRole('radio', { name: 'final' }))
      expect(await screen.findByText('result page: This exam has been closed by the recruiter.')).toBeInTheDocument()
      expect(h.submitted).toEqual(['7'])
    })

    it('still leaves the exam, with the message, when that single submit is refused too', async () => {
      h.saveError = apiError(409, 'The exam is closed.')
      h.submitFail = 5
      const u = user()
      renderRunner()
      await u.click(await screen.findByRole('radio', { name: 'final' }))
      expect(await screen.findByText('result page: The exam is closed.')).toBeInTheDocument()
      expect(h.submitted).toHaveLength(1)
    })
  })

  describe('when the exam cannot be started', () => {
    it('shows the server message with a way back', async () => {
      h.startFail = apiError(409, 'This exam has not opened yet.')
      h.getResult = { state: 'UPCOMING' }
      renderRunner()
      expect(await screen.findByText('This exam has not opened yet.')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /Back to my exams/ })).toHaveAttribute('href', '/student/exams')
    })

    it('goes to the result when the exam was already handed in', async () => {
      h.startFail = apiError(409, 'You have already submitted this exam.')
      h.getResult = { state: 'SUBMITTED' }
      renderRunner()
      expect(await screen.findByText('result page')).toBeInTheDocument()
    })

    it('shows the message for other failures too', async () => {
      h.startFail = apiError(404, 'Exam not found.')
      renderRunner()
      expect(await screen.findByText('Exam not found.')).toBeInTheDocument()
    })

    it('keeps the server message when the follow-up check fails as well', async () => {
      h.startFail = apiError(409, 'Your application is no longer active.')
      h.getResult = new Error('offline')
      renderRunner()
      expect(await screen.findByText('Your application is no longer active.')).toBeInTheDocument()
    })
  })

  describe('leaving the exam window', () => {
    it('reports a tab switch once, even though the browser fires both blur and visibilitychange', async () => {
      renderRunner()
      await screen.findByRole('timer')
      hide(true)
      act(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('blur')) })
      await waitFor(() => expect(h.violations).toEqual([['7', 'TAB_SWITCH']]))
      expect(await screen.findByText(/This has happened 1 time\./)).toBeInTheDocument()
      expect(screen.getByText('You left the exam window')).toBeInTheDocument()
    })

    it('counts a second switch later and can be dismissed until the next one', async () => {
      const u = user()
      renderRunner()
      await screen.findByRole('timer')
      act(() => { window.dispatchEvent(new Event('blur')) })
      await screen.findByText(/This has happened 1 time\./)
      await u.click(screen.getByRole('button', { name: 'Dismiss warning' }))
      expect(screen.queryByText('You left the exam window')).not.toBeInTheDocument()
      await advance(2000)
      act(() => { window.dispatchEvent(new Event('blur')) })
      expect(await screen.findByText(/This has happened 2 times\./)).toBeInTheDocument()
      expect(h.violations).toHaveLength(2)
    })

    it('does not report coming back to the page', async () => {
      renderRunner()
      await screen.findByRole('timer')
      hide(false)
      act(() => { document.dispatchEvent(new Event('visibilitychange')) })
      expect(h.violations).toEqual([])
    })

    it('still warns the student when the report cannot be sent', async () => {
      h.violationFail = true
      renderRunner()
      await screen.findByRole('timer')
      act(() => { window.dispatchEvent(new Event('blur')) })
      expect(await screen.findByText(/This has happened 1 time\./)).toBeInTheDocument()
    })

    it('asks the browser to confirm before the page is closed', async () => {
      renderRunner()
      await screen.findByRole('timer')
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(true)
    })

    it('stops asking once the exam has been handed in', async () => {
      const u = user()
      renderRunner()
      await u.click(await screen.findByRole('button', { name: 'Submit exam' }))
      await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Submit exam' }))
      await screen.findByText('result page')
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(false)
    })

    it('blocks copying, cutting, pasting and the context menu inside the exam', async () => {
      renderRunner()
      const area = await screen.findByRole('main')
      expect(fireEvent.copy(area)).toBe(false)
      expect(fireEvent.cut(area)).toBe(false)
      expect(fireEvent.paste(area)).toBe(false)
      expect(fireEvent.contextMenu(area)).toBe(false)
      expect(area.className).toMatch(/select-none/)
    })

    it('never keeps the paper in browser storage', async () => {
      renderRunner()
      await screen.findByRole('timer')
      const keys = [...Array(localStorage.length).keys()].map((i) => localStorage.key(i))
      expect(keys.filter((k) => /exam|paper|question/i.test(k))).toEqual([])
      expect(JSON.stringify({ ...sessionStorage })).not.toMatch(/stops a class/)
    })
  })
})
