import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MockInterview from './MockInterview'
import { mockInterviewService as svc } from '../../services/mockInterviewService'
import { assistantService } from '../../services/assistantService'
import { studentJobService } from '../../services/jobService'

const h = vi.hoisted(() => ({ toasts: [] }))
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: (m) => h.toasts.push(['ok', m]), error: (m) => h.toasts.push(['err', m]), info: () => {} }) }))
vi.mock('../../services/mockInterviewService', () => ({ mockInterviewService: { start: vi.fn(), answer: vi.fn(), finish: vi.fn(), list: vi.fn(), get: vi.fn(), remove: vi.fn() } }))
vi.mock('../../services/assistantService', () => ({ assistantService: { status: vi.fn() } }))
vi.mock('../../services/jobService', () => ({ studentJobService: { browse: vi.fn() } }))

const apiError = (status, message) => Object.assign(new Error(message), { response: { status, data: { message } } })
const networkError = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' })
const q = (i, over = {}) => ({ index: i, text: `Question text ${i}`, category: 'HR', skill: null, tip: `Tip for question ${i}`, ...over })
const questions = () => [q(0), q(1, { category: 'TECHNICAL', skill: 'java' }), q(2, { category: 'BEHAVIORAL' })]
const created = (over = {}) => ({ id: 7, kind: 'MIXED', jobId: null, jobTitle: null, mode: 'BASIC', status: 'IN_PROGRESS', questions: questions(), createdAt: '2026-11-08T08:00:00Z', ...over })
const feedback = (index, over = {}) => ({ index, score: 7, strengths: ['Good length: about 60 words.'], improvements: ['Add one number that shows the result.'], sampleAnswer: 'A model answer text.', mode: 'BASIC', ...over })
const result = (over = {}) => ({
  id: 7, status: 'COMPLETED', overallScore: 68, grade: 'GOOD', summary: 'A solid attempt: you scored 68/100.',
  categoryScores: [{ category: 'HR', score: 70 }, { category: 'TECHNICAL', score: 60 }, { category: 'BEHAVIORAL', score: 74 }],
  topTips: ['Add one number that shows the result.', 'Name the tools you used.'], answered: 3, total: 3, ...over,
})
const item = (id, over = {}) => ({ id, kind: 'HR', jobTitle: null, overallScore: 60, status: 'COMPLETED', answered: 5, total: 5, createdAt: `2026-11-0${id}T10:00:00Z`, ...over })
const answerRow = (index, over = {}) => ({ index, answer: `My earlier answer ${index}`, score: 6, strengths: ['Clear'], improvements: ['Add a number'], sampleAnswer: null, mode: 'BASIC', ...over })

function deferred() {
  let resolve; let reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

const renderPage = () => render(<MemoryRouter><MockInterview /></MemoryRouter>)
const ready = async () => { renderPage(); await screen.findByRole('button', { name: /Start interview/ }) }
const answerBox = () => screen.getByLabelText('Your answer')
const startMixed = async (user) => {
  await ready()
  await user.click(screen.getByRole('radio', { name: /Mixed round/ }))
  await user.click(screen.getByRole('button', { name: /Start interview/ }))
  await screen.findByText('Question 1 of 3')
}
const typeAnswer = (text) => fireEvent.change(answerBox(), { target: { value: text } })
const submitAnswer = async (user, text = 'I built a tracker for 200 students.') => {
  typeAnswer(text)
  await user.click(screen.getByRole('button', { name: /Get feedback|Try again/ }))
}

beforeEach(() => {
  h.toasts.length = 0
  svc.list.mockReset().mockResolvedValue([])
  svc.start.mockReset().mockResolvedValue(created())
  svc.answer.mockReset().mockImplementation(async (id, index) => feedback(index))
  svc.finish.mockReset().mockResolvedValue(result())
  svc.get.mockReset()
  svc.remove.mockReset().mockResolvedValue(undefined)
  assistantService.status.mockReset().mockResolvedValue({ mode: 'BASIC', dailyLimit: 100, usedToday: 0 })
  studentJobService.browse.mockReset().mockResolvedValue({ items: [{ job: { id: 3, title: 'Backend Engineer', companyName: 'Acme' } }, { job: { id: 4, title: 'Data Analyst', companyName: 'Zeta' } }] })
  delete window.SpeechRecognition
  delete window.webkitSpeechRecognition
})
afterEach(() => { vi.useRealTimers() })

describe('Mock interview: setup', () => {
  it('shows the rounds, the optional job list, the question counts and the Basic mode badge', async () => {
    await ready()
    expect(screen.getByRole('heading', { name: 'Mock interview', level: 1 })).toBeInTheDocument()
    expect(screen.getByText('Basic mode')).toBeInTheDocument()
    for (const name of [/HR round/, /Behavioural/, /Technical/, /Mixed round/]) expect(screen.getByRole('radio', { name })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '5 questions' })).toBeChecked()
    const select = screen.getByLabelText('Prepare for a specific job')
    expect(select).toHaveValue('')
    expect(within(select).getByRole('option', { name: 'No specific job' })).toBeInTheDocument()
    await waitFor(() => expect(within(select).getByRole('option', { name: 'Backend Engineer · Acme' })).toBeInTheDocument())
    expect(screen.getByText(/Nothing here yet/)).toBeInTheDocument()
  })

  it('shows the AI badge when the server has a key', async () => {
    assistantService.status.mockResolvedValue({ mode: 'AI', model: 'x', dailyLimit: 100, usedToday: 0 })
    await ready()
    expect(await screen.findByText('AI coach')).toBeInTheDocument()
    expect(screen.queryByText('Basic mode')).not.toBeInTheDocument()
  })

  it('still works when the mode or the job list cannot be loaded', async () => {
    assistantService.status.mockRejectedValue(apiError(500, 'down'))
    studentJobService.browse.mockRejectedValue(apiError(500, 'down'))
    await ready()
    expect(screen.queryByText('AI coach')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Prepare for a specific job')).toBeInTheDocument()
  })

  it('asks for a kind of interview before starting and does not call the server', async () => {
    const user = userEvent.setup()
    await ready()
    await user.click(screen.getByRole('button', { name: /Start interview/ }))
    expect(screen.getByRole('alert')).toHaveTextContent('Choose the kind of interview you want to practise.')
    expect(svc.start).not.toHaveBeenCalled()
    await user.click(screen.getByRole('radio', { name: /Technical/ }))
    expect(screen.queryByText('Choose the kind of interview you want to practise.')).not.toBeInTheDocument()
  })

  it('starts with the chosen round, job and count', async () => {
    const user = userEvent.setup()
    svc.start.mockResolvedValue(created({ kind: 'TECHNICAL', jobId: 3, jobTitle: 'Backend Engineer', questions: [q(0, { category: 'TECHNICAL', skill: 'java' }), q(1, { category: 'TECHNICAL', skill: 'sql' }), q(2, { category: 'TECHNICAL', skill: 'dsa' })] }))
    await ready()
    await screen.findByRole('option', { name: 'Backend Engineer · Acme' })
    await user.click(screen.getByRole('radio', { name: /Technical/ }))
    await user.selectOptions(screen.getByLabelText('Prepare for a specific job'), '3')
    await user.click(screen.getByRole('radio', { name: '8 questions' }))
    await user.click(screen.getByRole('button', { name: /Start interview/ }))
    await screen.findByText('Question 1 of 3')
    expect(svc.start).toHaveBeenCalledWith({ kind: 'TECHNICAL', jobId: '3', count: 8 })
    expect(screen.getByRole('heading', { name: 'Technical interview', level: 1 })).toBeInTheDocument()
    expect(screen.getByText('Preparing for Backend Engineer')).toBeInTheDocument()
    expect(screen.getByText('java')).toBeInTheDocument()
  })

  it('stays on the form and shows the reason when the server refuses to start', async () => {
    const user = userEvent.setup()
    svc.start.mockRejectedValue(apiError(409, 'You already have 5 interviews in progress. Finish or delete one to start another.'))
    await ready()
    await user.click(screen.getByRole('radio', { name: /HR round/ }))
    await user.click(screen.getByRole('button', { name: /Start interview/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('5 interviews in progress')
    expect(screen.getByRole('button', { name: /Start interview/ })).toBeEnabled()
    expect(svc.start).toHaveBeenCalledTimes(1)
  })
})

describe('Mock interview: answering', () => {
  it('shows one question with progress, a collapsed tip and a live word counter', async () => {
    const user = userEvent.setup()
    await startMixed(user)
    expect(screen.getByRole('heading', { name: 'Question text 0' })).toBeInTheDocument()
    expect(screen.getByText('HR')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Interview progress' }).querySelectorAll('li')).toHaveLength(3)
    expect(screen.getByText('Question 1: current')).toBeInTheDocument()
    const tip = screen.getByRole('button', { name: /How to answer/ })
    expect(tip).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Tip for question 0')).not.toBeInTheDocument()
    await user.click(tip)
    expect(screen.getByText('Tip for question 0')).toBeInTheDocument()
    expect(tip).toHaveAttribute('aria-expanded', 'true')

    expect(screen.getByText(/A good answer is about 40 to 180 words/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Get feedback/ })).toBeDisabled()
    typeAnswer('one two three')
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByText(/aim for at least 40 words \(37 to go\)/)).toBeInTheDocument()
    typeAnswer(Array.from({ length: 60 }, (_, i) => `w${i}`).join(' '))
    expect(screen.getByText(/Nice length/)).toBeInTheDocument()
    typeAnswer(Array.from({ length: 200 }, (_, i) => `w${i}`).join(' '))
    expect(screen.getByText(/Getting long/)).toBeInTheDocument()
  })

  it('submits the trimmed answer, shows the feedback, hides the model answer until asked and moves on', async () => {
    const user = userEvent.setup()
    await startMixed(user)
    await submitAnswer(user, '  I built a tracker for 200 students.  ')
    expect(svc.answer).toHaveBeenCalledWith(7, 0, 'I built a tracker for 200 students.')
    const ring = await screen.findByRole('progressbar', { name: 'Score for this answer' })
    expect(ring).toHaveAttribute('aria-valuenow', '7')
    expect(ring).toHaveAttribute('aria-valuemax', '10')
    expect(screen.getByText('Good length: about 60 words.')).toBeInTheDocument()
    expect(screen.getByText('Add one number that shows the result.')).toBeInTheDocument()
    expect(screen.getByText('Basic feedback')).toBeInTheDocument()
    expect(screen.getByText('I built a tracker for 200 students.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Your answer')).not.toBeInTheDocument()
    expect(screen.queryByText('A model answer text.')).not.toBeInTheDocument()
    const disclosure = screen.getByRole('button', { name: /Show a model answer/ })
    await user.click(disclosure)
    expect(screen.getByText('A model answer text.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Hide the model answer/ })).toHaveAttribute('aria-expanded', 'true')

    await user.click(screen.getByRole('button', { name: /Next question/ }))
    expect(await screen.findByText('Question 2 of 3')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Question text 1' })).toBeInTheDocument()
    expect(screen.getByText('Question 1: answered')).toBeInTheDocument()
    expect(answerBox()).toHaveValue('')
  })

  it('marks AI feedback and hides the model-answer button when there is none', async () => {
    const user = userEvent.setup()
    svc.answer.mockResolvedValue(feedback(0, { mode: 'AI', sampleAnswer: null }))
    await startMixed(user)
    await submitAnswer(user)
    expect(await screen.findByText('AI feedback')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /model answer/ })).not.toBeInTheDocument()
  })

  it('submits with Ctrl+Enter', async () => {
    const user = userEvent.setup()
    await startMixed(user)
    await user.type(answerBox(), 'A short but real answer.{Control>}{Enter}{/Control}')
    await waitFor(() => expect(svc.answer).toHaveBeenCalledWith(7, 0, 'A short but real answer.'))
    expect(await screen.findByRole('progressbar', { name: 'Score for this answer' })).toBeInTheDocument()
  })

  it('refuses a blank answer without calling the server', async () => {
    const user = userEvent.setup()
    await startMixed(user)
    fireEvent.change(answerBox(), { target: { value: '   ' } })
    expect(screen.getByRole('button', { name: /Get feedback/ })).toBeDisabled()
    fireEvent.keyDown(answerBox(), { key: 'Enter', ctrlKey: true })
    expect(await screen.findByRole('alert')).toHaveTextContent('Write an answer first')
    expect(svc.answer).not.toHaveBeenCalled()
  })

  it('cannot be submitted twice while a request is in flight', async () => {
    const user = userEvent.setup()
    const d = deferred()
    svc.answer.mockReturnValue(d.promise)
    await startMixed(user)
    typeAnswer('My answer')
    const button = screen.getByRole('button', { name: /Get feedback/ })
    await user.click(button)
    await user.click(button)
    fireEvent.keyDown(answerBox(), { key: 'Enter', ctrlKey: true })
    expect(svc.answer).toHaveBeenCalledTimes(1)
    expect(answerBox()).toBeDisabled()
    await act(async () => { d.resolve(feedback(0)) })
    expect(await screen.findByRole('progressbar', { name: 'Score for this answer' })).toBeInTheDocument()
    expect(svc.answer).toHaveBeenCalledTimes(1)
  })

  it('lets you revise an answer, which is sent again for the same question', async () => {
    const user = userEvent.setup()
    svc.answer.mockResolvedValueOnce(feedback(0, { score: 4 })).mockResolvedValueOnce(feedback(0, { score: 8 }))
    await startMixed(user)
    await submitAnswer(user, 'First try.')
    await screen.findByRole('progressbar', { name: 'Score for this answer' })
    await user.click(screen.getByRole('button', { name: /Revise my answer/ }))
    expect(answerBox()).toHaveValue('First try.')
    typeAnswer('Second, much better try with 3 examples.')
    await user.click(screen.getByRole('button', { name: /Get feedback/ }))
    await waitFor(() => expect(screen.getByRole('progressbar', { name: 'Score for this answer' })).toHaveAttribute('aria-valuenow', '8'))
    expect(svc.answer).toHaveBeenNthCalledWith(2, 7, 0, 'Second, much better try with 3 examples.')
  })

  it('shows the elapsed timer only when asked', async () => {
    const user = userEvent.setup()
    await startMixed(user)
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Show timer/ }))
    expect(screen.getByRole('timer', { name: 'Time on this question' })).toHaveTextContent('0:00')
    await user.click(screen.getByRole('button', { name: /Hide timer/ }))
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
  })
})

describe('Mock interview: errors', () => {
  it('keeps the answer and offers a retry after a 429, with a toast', async () => {
    const user = userEvent.setup()
    svc.answer.mockRejectedValueOnce(apiError(429, 'You are sending messages too quickly. Please wait 12 seconds and try again.'))
    await startMixed(user)
    await submitAnswer(user, 'My careful answer')
    expect(await screen.findByRole('alert')).toHaveTextContent('too quickly')
    expect(h.toasts).toContainEqual(['err', expect.stringContaining('too quickly')])
    expect(answerBox()).toHaveValue('My careful answer')
    expect(answerBox()).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('progressbar', { name: 'Score for this answer' })).toBeInTheDocument()
    expect(svc.answer).toHaveBeenCalledTimes(2)
    expect(svc.answer).toHaveBeenLastCalledWith(7, 0, 'My careful answer')
  })

  it('explains a network failure and keeps the answer', async () => {
    const user = userEvent.setup()
    svc.answer.mockRejectedValueOnce(networkError())
    await startMixed(user)
    await submitAnswer(user, 'Typed while offline')
    expect(await screen.findByRole('alert')).toHaveTextContent(/Cannot reach the server/)
    expect(answerBox()).toHaveValue('Typed while offline')
  })

  it('shows where the interview stands when it was finished elsewhere (409)', async () => {
    const user = userEvent.setup()
    svc.answer.mockRejectedValueOnce(apiError(409, 'This interview is finished.'))
    svc.get.mockResolvedValue({ ...created({ status: 'COMPLETED' }), answers: [answerRow(0), answerRow(1), answerRow(2)], result: result(), finishedAt: '2026-11-08T09:00:00Z' })
    await startMixed(user)
    await submitAnswer(user)
    expect(await screen.findByRole('heading', { name: 'Interview complete' })).toBeInTheDocument()
    expect(h.toasts).toContainEqual(['err', 'This interview is finished.'])
  })

  it('goes back to the setup when the interview was deleted (404)', async () => {
    const user = userEvent.setup()
    svc.answer.mockRejectedValueOnce(apiError(404, 'Interview not found.'))
    await startMixed(user)
    await submitAnswer(user)
    expect(await screen.findByRole('button', { name: /Start interview/ })).toBeInTheDocument()
    expect(h.toasts).toContainEqual(['err', 'This interview no longer exists.'])
  })

  it('explains a failed finish and stays on the interview', async () => {
    const user = userEvent.setup()
    svc.finish.mockRejectedValueOnce(apiError(409, 'Answer at least one question before finishing.'))
    svc.get.mockResolvedValue({ ...created(), answers: [answerRow(0)], result: null, finishedAt: null })
    svc.answer.mockImplementation(async (id, index) => feedback(index))
    await startMixed(user)
    await submitAnswer(user)
    await user.click(await screen.findByRole('button', { name: /Next question/ }))
    await user.click(await screen.findByRole('button', { name: /Finish now/ }))
    await user.click(screen.getByRole('button', { name: /Finish and see results/ }))
    await waitFor(() => expect(h.toasts).toContainEqual(['err', 'Answer at least one question before finishing.']))
    expect(screen.queryByRole('heading', { name: 'Interview complete' })).not.toBeInTheDocument()
    expect(screen.getByText('Question 2 of 3')).toBeInTheDocument()
  })
})

describe('Mock interview: leaving and reloading', () => {
  const beforeUnload = () => {
    const ev = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(ev)
    return ev.defaultPrevented
  }

  it('warns before the page is closed only while an answer is typed and not yet sent', async () => {
    const user = userEvent.setup()
    await startMixed(user)
    expect(beforeUnload()).toBe(false)
    typeAnswer('Half an answer')
    await waitFor(() => expect(beforeUnload()).toBe(true))
    typeAnswer('')
    await waitFor(() => expect(beforeUnload()).toBe(false))
    typeAnswer('Now sent')
    await user.click(screen.getByRole('button', { name: /Get feedback/ }))
    await screen.findByRole('progressbar', { name: 'Score for this answer' })
    expect(beforeUnload()).toBe(false)
  })

  it('asks for confirmation before leaving with unsent text, and not otherwise', async () => {
    const user = userEvent.setup()
    await startMixed(user)
    typeAnswer('Unsent thoughts')
    await user.click(screen.getByRole('button', { name: /Leave interview/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Leave without sending your answer?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(answerBox()).toHaveValue('Unsent thoughts')
    await user.click(screen.getByRole('button', { name: /Leave interview/ }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Leave' }))
    expect(await screen.findByRole('button', { name: /Start interview/ })).toBeInTheDocument()
    expect(beforeUnload()).toBe(false)
  })

  it('leaves straight away when nothing is waiting to be sent', async () => {
    const user = userEvent.setup()
    await startMixed(user)
    await user.click(screen.getByRole('button', { name: /Leave interview/ }))
    expect(await screen.findByRole('button', { name: /Start interview/ })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('Mock interview: finishing and results', () => {
  const finishAll = async (user) => {
    await startMixed(user)
    for (let i = 0; i < 3; i += 1) {
      await submitAnswer(user, `Answer number ${i}`)
      await screen.findByRole('progressbar', { name: 'Score for this answer' })
      if (i < 2) await user.click(screen.getByRole('button', { name: /Next question/ }))
    }
  }

  it('finishes after the last question and shows the report', async () => {
    const user = userEvent.setup()
    await finishAll(user)
    await user.click(screen.getByRole('button', { name: /Finish interview/ }))
    expect(await screen.findByRole('heading', { name: 'Interview complete' })).toBeInTheDocument()
    expect(svc.finish).toHaveBeenCalledWith(7)
    expect(screen.getByRole('progressbar', { name: 'Overall interview score' })).toHaveAttribute('aria-valuenow', '68')
    expect(screen.getByText('Good')).toBeInTheDocument()
    expect(screen.getByText('A solid attempt: you scored 68/100.')).toBeInTheDocument()
    expect(screen.getByText('3 of 3 questions answered')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Technical' })).toHaveAttribute('aria-valuenow', '60')
    expect(screen.getByRole('progressbar', { name: 'Behavioural' })).toHaveAttribute('aria-valuenow', '74')
    expect(screen.getByText('Name the tools you used.')).toBeInTheDocument()
    expect(document.querySelector('[data-confetti]')).toBeNull() // 68 is below the celebration mark
  })

  it('reviews every question in an accordion with the student answer and feedback', async () => {
    const user = userEvent.setup()
    await finishAll(user)
    await user.click(screen.getByRole('button', { name: /Finish interview/ }))
    await screen.findByRole('heading', { name: 'Interview complete' })
    const first = screen.getByRole('button', { name: /Question text 0/ })
    expect(first).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Answer number 0')).not.toBeInTheDocument()
    await user.click(first)
    expect(first).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Answer number 0')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Question text 1/ }))
    expect(first).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText('Answer number 1')).toBeInTheDocument()
  })

  it('celebrates a high score with confetti', async () => {
    const user = userEvent.setup()
    svc.finish.mockResolvedValue(result({ overallScore: 86, grade: 'EXCELLENT' }))
    await finishAll(user)
    await user.click(screen.getByRole('button', { name: /Finish interview/ }))
    await screen.findByRole('heading', { name: 'Interview complete' })
    expect(screen.getByText('Excellent')).toBeInTheDocument()
    expect(document.querySelector('[data-confetti]')).not.toBeNull()
  })

  it('"Practise again" returns to the setup with the same round and length, "Back to history" with a fresh form', async () => {
    const user = userEvent.setup()
    await finishAll(user)
    await user.click(screen.getByRole('button', { name: /Finish interview/ }))
    await screen.findByRole('heading', { name: 'Interview complete' })
    svc.list.mockResolvedValue([item(7, { kind: 'MIXED', overallScore: 68, answered: 3, total: 3 })])
    await user.click(screen.getByRole('button', { name: /Practise again/ }))
    expect(await screen.findByRole('radio', { name: /Mixed round/ })).toBeChecked()
    expect(screen.getByRole('radio', { name: '3 questions' })).toBeChecked() // the session had three questions
    await waitFor(() => expect(screen.getByRole('button', { name: /View results of Mixed round/ })).toBeInTheDocument())
  })

  it('"Back to history" shows the setup again', async () => {
    const user = userEvent.setup()
    await finishAll(user)
    await user.click(screen.getByRole('button', { name: /Finish interview/ }))
    await screen.findByRole('heading', { name: 'Interview complete' })
    await user.click(screen.getByRole('button', { name: /Back to history/ }))
    expect(await screen.findByRole('button', { name: /Start interview/ })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Mixed round/ })).not.toBeChecked()
  })

  it('finishing early asks first, because skipped questions score 0', async () => {
    const user = userEvent.setup()
    await startMixed(user)
    expect(screen.queryByRole('button', { name: /Finish now/ })).not.toBeInTheDocument()
    await submitAnswer(user)
    await screen.findByRole('progressbar', { name: 'Score for this answer' })
    await user.click(screen.getByRole('button', { name: /Finish now/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Finish the interview now?' })
    expect(dialog).toHaveTextContent('answered 1 of 3 questions')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(svc.finish).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: /Finish now/ }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Finish and see results/ }))
    expect(await screen.findByRole('heading', { name: 'Interview complete' })).toBeInTheDocument()
    expect(svc.finish).toHaveBeenCalledTimes(1)
  })
})

describe('Mock interview: history', () => {
  const history = () => [
    item(3, { kind: 'MIXED', jobTitle: 'Backend Engineer', overallScore: 82 }),
    item(2, { kind: 'TECHNICAL', overallScore: 64 }),
    item(1, { kind: 'HR', overallScore: 50 }),
    item(4, { kind: 'BEHAVIORAL', status: 'IN_PROGRESS', overallScore: null, answered: 2, total: 5, createdAt: '2026-11-04T10:00:00Z' }),
  ]

  it('lists recent interviews with scores, progress and an accessible score trend', async () => {
    svc.list.mockResolvedValue(history())
    await ready()
    const list = screen.getByRole('list', { name: 'Recent interviews' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(4)
    expect(within(list).getByText('82/100')).toBeInTheDocument()
    expect(within(list).getByText('In progress')).toBeInTheDocument()
    expect(within(list).getByText(/2 of 5 answered/)).toBeInTheDocument()
    expect(within(list).getByText('Mixed round · Backend Engineer')).toBeInTheDocument()
    const trend = screen.getByRole('img', { name: /Your last 3 scores out of 100, oldest to newest: 50, 64, 82\. The latest is up 18 points/ })
    expect(trend.tagName.toLowerCase()).toBe('svg')
    expect(screen.getByText('Latest score').nextSibling).toHaveTextContent('82/100')
    expect(screen.getByText('Best').nextSibling).toHaveTextContent('82/100')
    expect(screen.getByText('+18')).toBeInTheDocument()
  })

  it('shows no trend before the first completed interview', async () => {
    svc.list.mockResolvedValue([item(4, { status: 'IN_PROGRESS', overallScore: null, answered: 0 })])
    await ready()
    expect(screen.queryByRole('img', { name: /scores/ })).not.toBeInTheDocument()
  })

  it('deletes only after confirmation and removes the row', async () => {
    const user = userEvent.setup()
    svc.list.mockResolvedValue(history())
    await ready()
    await user.click(screen.getByRole('button', { name: /Delete Technical, 2 Nov|Delete Technical, .*Nov/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete this interview?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(svc.remove).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: /Delete Technical/ }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(svc.remove).toHaveBeenCalledWith(2))
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'Recent interviews' })).getAllByRole('listitem')).toHaveLength(3))
    expect(h.toasts).toContainEqual(['ok', 'Interview deleted.'])
  })

  it('keeps the row and explains when a delete fails', async () => {
    const user = userEvent.setup()
    svc.list.mockResolvedValue(history())
    svc.remove.mockRejectedValue(apiError(404, 'Interview not found.'))
    await ready()
    await user.click(screen.getByRole('button', { name: /Delete Technical/ }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(h.toasts).toContainEqual(['err', 'This interview no longer exists.']))
    expect(within(screen.getByRole('list', { name: 'Recent interviews' })).getAllByRole('listitem')).toHaveLength(4)
  })

  it('reopens a completed interview on the results screen', async () => {
    const user = userEvent.setup()
    svc.list.mockResolvedValue(history())
    svc.get.mockResolvedValue({ ...created({ id: 3, status: 'COMPLETED' }), answers: [answerRow(0), answerRow(2)], result: result({ id: 3, overallScore: 82, grade: 'EXCELLENT', answered: 2 }), finishedAt: '2026-11-08T09:00:00Z' })
    await ready()
    await user.click(screen.getByRole('button', { name: /View results of Mixed round, Backend Engineer/ }))
    expect(await screen.findByRole('heading', { name: 'Interview complete' })).toBeInTheDocument()
    expect(svc.get).toHaveBeenCalledWith(3)
    expect(screen.getByRole('progressbar', { name: 'Overall interview score' })).toHaveAttribute('aria-valuenow', '82')
    await user.click(screen.getByRole('button', { name: /Question text 1/ }))
    expect(screen.getByText(/You skipped this question/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Question text 2/ }))
    expect(screen.getByText('My earlier answer 2')).toBeInTheDocument()
  })

  it('resumes an interview in progress at its first unanswered question, with the earlier answers kept', async () => {
    const user = userEvent.setup()
    const four = [q(0), q(1), q(2, { category: 'TECHNICAL', skill: 'sql' }), q(3)]
    svc.list.mockResolvedValue(history())
    svc.get.mockResolvedValue({ ...created({ id: 4, kind: 'BEHAVIORAL', questions: four }), answers: [answerRow(0), answerRow(1)], result: null, finishedAt: null })
    await ready()
    await user.click(screen.getByRole('button', { name: /Resume Behavioural/ }))
    expect(await screen.findByText('Question 3 of 4')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Question text 2' })).toBeInTheDocument()
    expect(answerBox()).toHaveValue('')
    expect(screen.getByText('Question 1: answered')).toBeInTheDocument()
    expect(screen.getByText('Question 2: answered')).toBeInTheDocument()
    expect(screen.getByText('2 answered')).toBeInTheDocument()
    await submitAnswer(user, 'Resumed answer')
    expect(svc.answer).toHaveBeenCalledWith(4, 2, 'Resumed answer')
  })

  it('resumes on the last question with its feedback when every question already has an answer', async () => {
    const user = userEvent.setup()
    svc.list.mockResolvedValue(history())
    svc.get.mockResolvedValue({ ...created({ id: 4 }), answers: [answerRow(0), answerRow(1), answerRow(2)], result: null, finishedAt: null })
    await ready()
    await user.click(screen.getByRole('button', { name: /Resume Behavioural/ }))
    expect(await screen.findByText('Question 3 of 3')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Finish interview/ })).toBeInTheDocument()
    expect(screen.getByText('My earlier answer 2')).toBeInTheDocument()
  })

  it('says so when an interview cannot be opened', async () => {
    const user = userEvent.setup()
    svc.list.mockResolvedValue(history())
    svc.get.mockRejectedValue(apiError(404, 'Interview not found.'))
    await ready()
    await user.click(screen.getByRole('button', { name: /View results of Mixed round/ }))
    await waitFor(() => expect(h.toasts).toContainEqual(['err', 'This interview no longer exists.']))
    expect(screen.getByRole('button', { name: /Start interview/ })).toBeInTheDocument()
  })

  it('shows a retry when the history cannot be loaded', async () => {
    const user = userEvent.setup()
    svc.list.mockRejectedValueOnce(apiError(500, 'Server error'))
    renderPage()
    expect(await screen.findByText('Server error')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('button', { name: /Start interview/ })).toBeInTheDocument()
  })
})

describe('Mock interview: dictation', () => {
  class FakeRecognition {
    constructor() { FakeRecognition.last = this; FakeRecognition.instances += 1; this.started = false }
    start() { this.started = true; this.onstart?.() }
    stop() { this.started = false; this.onend?.() }
    abort() { this.started = false }
    say(text, isFinal = true) { this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal })] }) }
  }
  beforeEach(() => { FakeRecognition.last = null; FakeRecognition.instances = 0 })

  it('has no dictation button when the browser cannot do it, and typing still works', async () => {
    const user = userEvent.setup()
    await startMixed(user)
    expect(screen.queryByRole('button', { name: /Dictate/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Stop dictation/ })).not.toBeInTheDocument()
    typeAnswer('typed')
    expect(answerBox()).toHaveValue('typed')
  })

  it('dictates in English (India), shows the listening state and appends what was heard', async () => {
    window.SpeechRecognition = FakeRecognition
    const user = userEvent.setup()
    await startMixed(user)
    typeAnswer('I am a student')
    const button = screen.getByRole('button', { name: 'Dictate' })
    expect(button).toHaveAttribute('aria-pressed', 'false')
    await user.click(button)
    expect(FakeRecognition.last.lang).toBe('en-IN')
    expect(FakeRecognition.last.continuous).toBe(true)
    expect(FakeRecognition.last.interimResults).toBe(true)
    expect(screen.getByRole('button', { name: 'Stop dictation' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('status')).toHaveTextContent('Listening')
    act(() => FakeRecognition.last.say('who loves Java', false))
    expect(screen.getByRole('status')).toHaveTextContent('who loves Java')
    act(() => FakeRecognition.last.say('who loves Java', true))
    expect(answerBox()).toHaveValue('I am a student who loves Java')
    await user.click(screen.getByRole('button', { name: 'Stop dictation' }))
    expect(screen.getByRole('button', { name: 'Dictate' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByText(/Listening/)).not.toBeInTheDocument()
  })

  it('explains a blocked microphone and keeps typing available', async () => {
    window.webkitSpeechRecognition = FakeRecognition
    const user = userEvent.setup()
    await startMixed(user)
    await user.click(screen.getByRole('button', { name: 'Dictate' }))
    act(() => { FakeRecognition.last.onerror({ error: 'not-allowed' }); FakeRecognition.last.onend() })
    expect(await screen.findByText(/Microphone access was blocked/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Dictate' })).toBeEnabled()
    expect(answerBox()).toBeEnabled()
  })

  it('ignores silence instead of reporting an error', async () => {
    window.SpeechRecognition = FakeRecognition
    const user = userEvent.setup()
    await startMixed(user)
    await user.click(screen.getByRole('button', { name: 'Dictate' }))
    act(() => FakeRecognition.last.onerror({ error: 'no-speech' }))
    expect(screen.queryByText(/Dictation stopped/)).not.toBeInTheDocument()
  })
})
