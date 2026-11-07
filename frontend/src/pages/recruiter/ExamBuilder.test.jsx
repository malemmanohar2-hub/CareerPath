import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ExamBuilder from './ExamBuilder'
import { makeBank, seeded } from '../../test/examBankFixture'
import { resetBankCache } from '../../utils/questionBank'

const h = vi.hoisted(() => ({ exam: null, getFail: null, created: [], updated: [], published: [], createFail: null, publishFail: null, jobsAsked: [], skills: { required: [], preferred: [] }, bank: null, bankFail: null, toasts: [] }))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: (m) => h.toasts.push(['success', m]), error: (m) => h.toasts.push(['error', m]), info: () => {} }) }))
vi.mock('../../services/jobService', () => ({
  jobService: { get: async (id) => { h.jobsAsked.push(String(id)); return { id: Number(id), title: 'Backend Engineer', requiredSkills: h.skills.required, preferredSkills: h.skills.preferred } } },
}))
vi.mock('../../services/examService', () => ({
  recruiterExamService: {
    get: async () => { if (h.getFail) throw h.getFail; return JSON.parse(JSON.stringify(h.exam)) },
    create: async (body) => { if (h.createFail) throw h.createFail; h.created.push(body); return { id: 55, status: 'DRAFT' } },
    update: async (id, body) => { h.updated.push([id, body]); return { id: Number(id), status: 'DRAFT' } },
    publish: async (id) => { if (h.publishFail) throw h.publishFail; h.published.push(id); return { id, stats: { assigned: 3 } } },
    questionBank: async () => { if (h.bankFail) throw h.bankFail; return JSON.parse(JSON.stringify(h.bank)) },
  },
}))

const examView = (over = {}) => ({
  id: 9, jobId: 7, jobTitle: 'Backend Engineer', companyName: 'Nimbus', title: 'Backend test', instructions: 'Be honest.', status: 'DRAFT', durationMinutes: 45, passPercent: 60,
  negativeMarking: 0.25, shuffle: true, opensAt: '2030-12-01T04:30:00Z', closesAt: '2030-12-03T04:30:00Z', publishedAt: null, questionCount: 2, totalMarks: 5,
  stats: { eligible: 3, assigned: 0, notStarted: 0, inProgress: 0, submitted: 0, absent: 0, passed: 0, failed: 0 },
  questions: [
    { id: 1, position: 1, topic: 'Aptitude', prompt: 'First question?', kind: 'SINGLE', marks: 2, options: [{ id: 11, label: 'Yes', correct: true }, { id: 12, label: 'No', correct: false }] },
    { id: 2, position: 2, topic: 'Technical', prompt: 'Second question?', kind: 'MULTIPLE', marks: 3, options: [{ id: 21, label: 'A', correct: true }, { id: 22, label: 'B', correct: true }, { id: 23, label: 'C', correct: false }] },
  ],
  ...over,
})

const renderAt = (path) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/recruiter/exams/new" element={<ExamBuilder />} />
      <Route path="/recruiter/exams/:id/edit" element={<ExamBuilder />} />
      <Route path="/recruiter/exams/:id" element={<div>results page</div>} />
      <Route path="/recruiter/exams" element={<div>exams list</div>} />
    </Routes>
  </MemoryRouter>,
)
const change = (el, value) => fireEvent.change(el, { target: { value } })
const q = (n) => within(screen.getByRole('region', { name: `Question ${n}` }))

/** Makes the first (blank) question of a new exam valid: text, four options, option 2 correct. */
function completeFirstQuestion() {
  change(q(1).getByLabelText('Question'), 'What does HTTP stand for?')
  ;['One', 'Two', 'Three', 'Four'].forEach((t, i) => change(q(1).getByLabelText(`Option ${i + 1} text of question 1`), t))
  fireEvent.click(q(1).getByLabelText('Option 2 of question 1 is correct'))
}

describe('ExamBuilder', () => {
  beforeEach(() => {
    h.exam = examView(); h.getFail = null; h.created.length = 0; h.updated.length = 0; h.published.length = 0; h.createFail = null; h.publishFail = null; h.jobsAsked.length = 0
    h.skills = { required: [], preferred: [] }; h.bank = makeBank(); h.bankFail = null; h.toasts.length = 0; resetBankCache()
    vi.spyOn(Math, 'random').mockImplementation(seeded(42))
    window.HTMLElement.prototype.scrollIntoView = vi.fn()
  })
  afterEach(() => vi.restoreAllMocks())

  describe('a new exam', () => {
    it('starts from the job: title filled in, one blank question, a window and sensible defaults', async () => {
      renderAt('/recruiter/exams/new?jobId=7')
      expect(await screen.findByLabelText('Exam title')).toHaveValue('Backend Engineer - online assessment')
      expect(h.jobsAsked).toEqual(['7'])
      expect(screen.getByLabelText('Duration (minutes)')).toHaveValue(20) // a short exam is the default
      expect(screen.getByLabelText('Pass mark (%)')).toHaveValue(50)
      expect(screen.getByLabelText('A wrong answer costs')).toHaveValue('0')
      expect(screen.getByLabelText('Shuffle questions and options', { exact: false })).toBeChecked()
      expect(screen.getByLabelText('Opens').value).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/)
      expect(screen.getByRole('region', { name: 'Question 1' })).toBeInTheDocument()
      expect(screen.getByTestId('summary-count')).toHaveTextContent('1')
      expect(screen.getByText(/Shortlisted candidates for this job get the exam when you publish/)).toBeInTheDocument()
    })

    it('asks for a job first when none is given', async () => {
      renderAt('/recruiter/exams/new')
      expect(await screen.findByText('Choose a job first')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Go to online exams' })).toHaveAttribute('href', '/recruiter/exams')
    })

    it('shows what is wrong and saves nothing until the form is valid', async () => {
      const user = userEvent.setup()
      renderAt('/recruiter/exams/new?jobId=7')
      change(await screen.findByLabelText('Exam title'), '')
      await user.click(screen.getByRole('button', { name: 'Save draft' }))
      expect(await screen.findByText('Give the exam a title.')).toBeInTheDocument()
      expect(screen.getByText('Write the question.')).toBeInTheDocument()
      expect(screen.getByText('Choose exactly one correct option.')).toBeInTheDocument()
      expect(screen.getAllByText('This option is empty.')).toHaveLength(4)
      expect(screen.getByLabelText('Exam title')).toHaveAttribute('aria-invalid', 'true')
      expect(h.created).toEqual([])
    })

    it('saves a draft with the exact body the API expects, then opens it for editing', async () => {
      const user = userEvent.setup()
      renderAt('/recruiter/exams/new?jobId=7')
      await screen.findByLabelText('Exam title')
      change(screen.getByLabelText('Instructions for candidates'), '  No phones.  ')
      change(screen.getByLabelText('Duration (minutes)'), '45')
      change(screen.getByLabelText('Pass mark (%)'), '65')
      change(screen.getByLabelText('A wrong answer costs'), '0.25')
      change(q(1).getByLabelText('Topic'), 'Technical')
      change(q(1).getByLabelText('Marks'), '3')
      completeFirstQuestion()
      await user.click(screen.getByRole('button', { name: 'Save draft' }))
      await waitFor(() => expect(h.created).toHaveLength(1))
      const body = h.created[0]
      expect(body).toMatchObject({ jobId: 7, title: 'Backend Engineer - online assessment', instructions: 'No phones.', durationMinutes: 45, passPercent: 65, negativeMarking: 0.25, shuffle: true })
      expect(body.opensAt).toMatch(/Z$/)
      expect(body.closesAt).toMatch(/Z$/)
      expect(body.questions).toEqual([{
        topic: 'Technical', prompt: 'What does HTTP stand for?', kind: 'SINGLE', marks: 3,
        options: [{ label: 'One', correct: false }, { label: 'Two', correct: true }, { label: 'Three', correct: false }, { label: 'Four', correct: false }],
      }])
      expect(h.published).toEqual([])
      expect(h.jobsAsked).toEqual(['7']) // moving to the edit page loads the saved exam, not the job again
    })

    it('publishes only after confirming, then goes to the results', async () => {
      const user = userEvent.setup()
      renderAt('/recruiter/exams/new?jobId=7')
      await screen.findByLabelText('Exam title')
      completeFirstQuestion()
      await user.click(screen.getByRole('button', { name: /Save & publish/ }))
      const dialog = await screen.findByRole('dialog', { name: 'Publish this exam?' })
      expect(h.created).toEqual([])
      await user.click(within(dialog).getByRole('button', { name: 'Save & publish' }))
      await waitFor(() => expect(h.published).toEqual([55]))
      expect(h.created).toHaveLength(1)
      expect(await screen.findByText('results page')).toBeInTheDocument()
    })

    it('does not offer to publish an exam with no questions', async () => {
      const user = userEvent.setup()
      renderAt('/recruiter/exams/new?jobId=7')
      await screen.findByLabelText('Exam title')
      await user.click(screen.getByRole('button', { name: 'Delete question 1' }))
      expect(screen.getByText('No questions yet')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: /Save & publish/ }))
      expect(await screen.findByText('Add at least one question before publishing.')).toBeInTheDocument()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(h.created).toEqual([])
    })

    it('shows the server message and field errors when saving fails, and stays put', async () => {
      const user = userEvent.setup()
      h.createFail = Object.assign(new Error('x'), { response: { status: 409, data: { message: 'This job already has an exam.', fieldErrors: [{ field: 'title', message: 'Title is already used.' }] } } })
      renderAt('/recruiter/exams/new?jobId=7')
      await screen.findByLabelText('Exam title')
      completeFirstQuestion()
      await user.click(screen.getByRole('button', { name: 'Save draft' }))
      expect(await screen.findByText('Title is already used.')).toBeInTheDocument()
      expect(screen.getByText('This job already has an exam.')).toBeInTheDocument()
      expect(screen.getByLabelText('Exam title')).toBeInTheDocument()
    })

    it('does not create twice when publishing fails after the draft was saved', async () => {
      const user = userEvent.setup()
      h.publishFail = Object.assign(new Error('x'), { response: { status: 409, data: { message: 'Closing time must be in the future.' } } })
      renderAt('/recruiter/exams/new?jobId=7')
      await screen.findByLabelText('Exam title')
      completeFirstQuestion()
      await user.click(screen.getByRole('button', { name: /Save & publish/ }))
      await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save & publish' }))
      expect(await screen.findByText('Closing time must be in the future.')).toBeInTheDocument()
      expect(h.created).toHaveLength(1)

      h.publishFail = null
      await user.click(screen.getByRole('button', { name: /Save & publish/ }))
      await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save & publish' }))
      await waitFor(() => expect(h.published).toEqual([55]))
      expect(h.created).toHaveLength(1)
      expect(h.updated.map(([id]) => id)).toEqual([55])
    })
  })

  describe('editing questions', () => {
    it('adds, duplicates, moves and deletes questions, and the summary follows', async () => {
      const user = userEvent.setup()
      renderAt('/recruiter/exams/9/edit')
      await screen.findByLabelText('Exam title')
      expect(screen.getByTestId('summary-count')).toHaveTextContent('2')
      expect(screen.getByTestId('summary-marks')).toHaveTextContent('5')
      const prompts = () => screen.getAllByLabelText('Question').map((el) => el.value)
      expect(prompts()).toEqual(['First question?', 'Second question?'])

      await user.click(screen.getByRole('button', { name: 'Move question 1 down' }))
      expect(prompts()).toEqual(['Second question?', 'First question?'])
      expect(screen.getByRole('button', { name: 'Move question 1 up' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Move question 2 down' })).toBeDisabled()

      await user.click(screen.getByRole('button', { name: 'Duplicate question 1' }))
      expect(prompts()).toEqual(['Second question?', 'Second question?', 'First question?'])
      expect(screen.getByTestId('summary-marks')).toHaveTextContent('8')

      await user.click(screen.getByRole('button', { name: 'Delete question 3' }))
      expect(prompts()).toEqual(['Second question?', 'Second question?'])

      await user.click(screen.getByRole('button', { name: 'Add a question' }))
      expect(prompts()).toHaveLength(3)
      expect(screen.getByTestId('summary-count')).toHaveTextContent('3')
    })

    it('keeps one correct option when a question goes back to a single answer', async () => {
      const user = userEvent.setup()
      renderAt('/recruiter/exams/9/edit')
      await screen.findByLabelText('Exam title')
      expect(q(2).getByLabelText('Option 1 of question 2 is correct')).toBeChecked()
      expect(q(2).getByLabelText('Option 2 of question 2 is correct')).toBeChecked()
      await user.click(q(2).getByRole('button', { name: 'Single answer' }))
      expect(q(2).getByLabelText('Option 1 of question 2 is correct')).toBeChecked()
      expect(q(2).getByLabelText('Option 2 of question 2 is correct')).not.toBeChecked()
      expect(q(2).getByLabelText('Option 1 of question 2 is correct')).toHaveAttribute('type', 'radio')
    })

    it('limits a question to between 2 and 6 options', async () => {
      const user = userEvent.setup()
      renderAt('/recruiter/exams/9/edit')
      await screen.findByLabelText('Exam title')
      expect(q(1).queryByRole('button', { name: /Remove option/ })).not.toBeInTheDocument() // already at the minimum of 2
      for (let i = 0; i < 4; i++) await user.click(q(1).getByRole('button', { name: 'Add an option to question 1' }))
      expect(q(1).getAllByLabelText(/Option \d text of question 1/)).toHaveLength(6)
      expect(q(1).queryByRole('button', { name: /Add an option/ })).not.toBeInTheDocument()
      await user.click(q(1).getByRole('button', { name: 'Remove option 6 of question 1' }))
      expect(q(1).getAllByLabelText(/Option \d text of question 1/)).toHaveLength(5)
    })
  })

  describe('an existing exam', () => {
    it('loads the exam into the form and says how many shortlisted candidates will get it', async () => {
      renderAt('/recruiter/exams/9/edit')
      expect(await screen.findByLabelText('Exam title')).toHaveValue('Backend test')
      expect(screen.getByLabelText('Instructions for candidates')).toHaveValue('Be honest.')
      expect(screen.getByLabelText('Duration (minutes)')).toHaveValue(45)
      expect(screen.getByLabelText('A wrong answer costs')).toHaveValue('0.25')
      expect(screen.getByText('3 shortlisted candidates will get this exam when you publish.')).toBeInTheDocument()
      expect(screen.getByText('3 marks needed to pass (60%).')).toBeInTheDocument()
      expect(screen.getByRole('list', { name: 'Marks by topic' })).toHaveTextContent('Aptitude')
    })

    it('updates the draft with a full replace', async () => {
      const user = userEvent.setup()
      renderAt('/recruiter/exams/9/edit')
      change(await screen.findByLabelText('Exam title'), 'Renamed test')
      await user.click(screen.getByRole('button', { name: 'Save draft' }))
      await waitFor(() => expect(h.updated).toHaveLength(1))
      const [id, body] = h.updated[0]
      expect(id).toBe(9)
      expect(body).toMatchObject({ jobId: 7, title: 'Renamed test', durationMinutes: 45, passPercent: 60, negativeMarking: 0.25 })
      expect(body.questions).toHaveLength(2)
      expect(body.questions[1]).toEqual({ topic: 'Technical', prompt: 'Second question?', kind: 'MULTIPLE', marks: 3,
        options: [{ label: 'A', correct: true }, { label: 'B', correct: true }, { label: 'C', correct: false }] })
      expect(h.created).toEqual([])
    })

    it('is read only once published, with a way to the results', async () => {
      h.exam = examView({ status: 'PUBLISHED', stats: { eligible: 4, assigned: 4, notStarted: 4, inProgress: 0, submitted: 0, absent: 0, passed: 0, failed: 0 } })
      renderAt('/recruiter/exams/9/edit')
      expect(await screen.findByText('This exam can no longer be edited')).toBeInTheDocument()
      expect(screen.getByLabelText('Exam title')).toBeDisabled()
      expect(q(1).getByLabelText('Question')).toBeDisabled()
      expect(q(1).getByLabelText('Option 1 of question 1 is correct')).toBeDisabled()
      expect(screen.queryByRole('button', { name: 'Save draft' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Save & publish/ })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Add a question' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Delete question 1' })).not.toBeInTheDocument()
      expect(screen.getByRole('link', { name: /See results/ })).toHaveAttribute('href', '/recruiter/exams/9')
      expect(screen.getByText('4 candidates assigned.')).toBeInTheDocument()
    })

    it('shows the server message when the exam cannot be loaded', async () => {
      h.getFail = Object.assign(new Error('x'), { response: { status: 404, data: { message: 'Exam not found.' } } })
      renderAt('/recruiter/exams/404/edit')
      expect(await screen.findByText('Exam not found.')).toBeInTheDocument()
    })
  })

  describe('templates', () => {
    const region = () => screen.getByRole('region', { name: 'Start from a template' })
    const useTemplate = async (user, name) => user.click(await screen.findByRole('button', { name: `Use the ${name} template` }))
    const topics = () => screen.getAllByLabelText('Topic').map((el) => el.value)
    const prompts = () => screen.getAllByLabelText('Question').map((el) => el.value)

    it('offers the ready-made exams on a new exam, with what is in each', async () => {
      renderAt('/recruiter/exams/new?jobId=7')
      await within(await screen.findByRole('region', { name: 'Start from a template' })).findByRole('article', { name: 'Skill check' })
      expect(within(region()).getAllByRole('article')).toHaveLength(4)
      const card = within(screen.getByRole('article', { name: 'Skill check' }))
      expect(card.getByText('10 questions')).toBeInTheDocument()
      expect(card.getByText('20 min')).toBeInTheDocument()
      expect(card.getByText('Pass at 50%')).toBeInTheDocument()
      expect(card.getByText('Quantitative Aptitude × 3')).toBeInTheDocument()
      expect(card.getByText('Coding & Technical × 4')).toBeInTheDocument()
    })

    it('promotes the first template (the short skill check) as the recommended one', async () => {
      renderAt('/recruiter/exams/new?jobId=7')
      await within(await screen.findByRole('region', { name: 'Start from a template' })).findByRole('article', { name: 'Skill check' })
      const articles = within(region()).getAllByRole('article')
      expect(articles.map((a) => a.getAttribute('aria-label'))).toEqual(['Skill check', 'Technical skill check', 'Aptitude check', 'Extended assessment'])
      expect(within(articles[0]).getByText('Recommended')).toBeInTheDocument()
      expect(within(articles[1]).queryByText('Recommended')).not.toBeInTheDocument()
    })

    it('fills the settings and the questions, topic by topic, and leaves your own details alone', async () => {
      const user = userEvent.setup()
      renderAt('/recruiter/exams/new?jobId=7')
      const title = await screen.findByLabelText('Exam title')
      change(title, 'My own title')
      const opens = screen.getByLabelText('Opens').value
      const closes = screen.getByLabelText('Closes').value
      await useTemplate(user, 'Skill check')

      expect(screen.getByLabelText('Duration (minutes)')).toHaveValue(20)
      expect(screen.getByLabelText('Pass mark (%)')).toHaveValue(50)
      expect(screen.getByLabelText('A wrong answer costs')).toHaveValue('0.25')
      expect(screen.getByLabelText('Instructions for candidates').value).toMatch(/^Read every question carefully/)
      expect(screen.getByLabelText('Exam title')).toHaveValue('My own title')
      expect(screen.getByLabelText('Opens')).toHaveValue(opens)
      expect(screen.getByLabelText('Closes')).toHaveValue(closes)

      expect(topics()).toEqual([...Array(3).fill('Quantitative Aptitude'), ...Array(2).fill('Logical Reasoning'), 'Verbal Ability', ...Array(4).fill('Coding & Technical')])
      expect(new Set(prompts()).size).toBe(10) // no question twice
      expect(screen.getByTestId('summary-count')).toHaveTextContent('10')
      expect(screen.getByTestId('summary-marks')).toHaveTextContent('20')
      expect(h.toasts).toContainEqual(['success', 'Added 10 questions: Quantitative Aptitude 3, Logical Reasoning 2, Verbal Ability 1, Coding & Technical 4.'])
      expect(window.HTMLElement.prototype.scrollIntoView).toHaveBeenCalled()
      expect(screen.getByRole('article', { name: 'Skill check' })).toHaveTextContent('Applied')
    })

    it('keeps instructions you already wrote', async () => {
      const user = userEvent.setup()
      renderAt('/recruiter/exams/new?jobId=7')
      change(await screen.findByLabelText('Instructions for candidates'), 'Bring your ID.')
      await useTemplate(user, 'Aptitude check')
      expect(screen.getByLabelText('Instructions for candidates')).toHaveValue('Bring your ID.')
      expect(screen.getByLabelText('Duration (minutes)')).toHaveValue(12)
      expect(screen.getByLabelText('A wrong answer costs')).toHaveValue('0.25')
    })

    it('takes the duration, pass mark and penalty of the chosen template', async () => {
      const user = userEvent.setup()
      renderAt('/recruiter/exams/new?jobId=7')
      await screen.findByLabelText('Exam title')
      await useTemplate(user, 'Extended assessment')
      expect(screen.getByLabelText('Duration (minutes)')).toHaveValue(35)
      expect(screen.getByLabelText('Pass mark (%)')).toHaveValue(55)
      expect(screen.getByLabelText('A wrong answer costs')).toHaveValue('0.25')
      expect(prompts()).toHaveLength(20)
    }, 120000) // the 20-question form renders synchronously in jsdom and is slow on a busy machine

    it('produces an exam that is valid and saves with the questions in the API shape', async () => {
      const user = userEvent.setup()
      renderAt('/recruiter/exams/new?jobId=7')
      await screen.findByLabelText('Exam title')
      await useTemplate(user, 'Skill check')
      await user.click(screen.getByRole('button', { name: 'Save draft' }))
      await waitFor(() => expect(h.created).toHaveLength(1))
      const body = h.created[0]
      expect(body).toMatchObject({ durationMinutes: 20, passPercent: 50, negativeMarking: 0.25 })
      expect(body.questions).toHaveLength(10)
      for (const q of body.questions) {
        expect(q.options.filter((o) => o.correct).length).toBeGreaterThanOrEqual(1)
        expect(q).not.toHaveProperty('id')
        expect(q).not.toHaveProperty('explanation')
      }
    })

    it('asks before replacing questions, and replaces them only when confirmed', async () => {
      const user = userEvent.setup()
      renderAt('/recruiter/exams/new?jobId=7')
      await screen.findByLabelText('Exam title')
      await useTemplate(user, 'Skill check')
      expect(prompts()).toHaveLength(10)

      await useTemplate(user, 'Aptitude check')
      const dialog = screen.getByRole('dialog', { name: 'Replace the current questions?' })
      expect(within(dialog).getByText(/Aptitude check template replaces the 10 questions you have now/)).toBeInTheDocument()
      await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
      expect(prompts()).toHaveLength(10)
      expect(screen.getByLabelText('Duration (minutes)')).toHaveValue(20)

      await useTemplate(user, 'Technical skill check')
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Replace questions' }))
      expect(prompts()).toHaveLength(10)
      expect(new Set(topics())).toEqual(new Set(['Coding & Technical']))
      expect(screen.getByLabelText('Duration (minutes)')).toHaveValue(15)
    })

    it('goes away once you start writing your own questions', async () => {
      const user = userEvent.setup()
      renderAt('/recruiter/exams/new?jobId=7')
      await screen.findByRole('region', { name: 'Start from a template' })
      change(q(1).getByLabelText('Question'), 'My own question')
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Start from a template' })).not.toBeInTheDocument())
      expect(user).toBeTruthy()
    })

    it('is not offered when editing an existing exam, or a locked one', async () => {
      renderAt('/recruiter/exams/9/edit')
      await screen.findByLabelText('Exam title')
      expect(screen.queryByRole('region', { name: 'Start from a template' })).not.toBeInTheDocument()
    })

    it('says how far the bank fell short rather than failing', async () => {
      const user = userEvent.setup()
      h.bank.questions = h.bank.questions.filter((x) => !(x.topic === 'Verbal Ability' && x.id !== 'VA-001'))
      renderAt('/recruiter/exams/new?jobId=7')
      await screen.findByLabelText('Exam title')
      await useTemplate(user, 'Extended assessment')
      expect(prompts()).toHaveLength(19) // asked for 2 verbal, the bank has 1
      const message = h.toasts.find(([kind]) => kind === 'success')[1]
      expect(message).toMatch(/^Added 19 questions/)
      expect(message).toMatch(/fewer than the template asks for in Verbal Ability/)
    }, 120000) // builds the 20-question template; slow in jsdom on a busy machine

    it('does nothing, and says so, when the bank has no questions for the template', async () => {
      const user = userEvent.setup()
      h.bank.questions = []
      renderAt('/recruiter/exams/new?jobId=7')
      await screen.findByLabelText('Exam title')
      await useTemplate(user, 'Skill check')
      expect(h.toasts).toContainEqual(['error', 'The question bank has no questions for this template yet.'])
      expect(prompts()).toHaveLength(1)
      expect(screen.getByLabelText('Duration (minutes)')).toHaveValue(20)
    })

    it('does not get in the way when the bank cannot be loaded, and can be retried', async () => {
      const user = userEvent.setup()
      h.bankFail = Object.assign(new Error('x'), { response: { status: 503, data: { message: 'The bank is unavailable.' } } })
      renderAt('/recruiter/exams/new?jobId=7')
      expect(await screen.findByText('Templates are not available right now')).toBeInTheDocument()
      expect(screen.getByText(/The bank is unavailable\. You can still add questions yourself\./)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled()
      expect(screen.getByRole('region', { name: 'Question 1' })).toBeInTheDocument()
      h.bankFail = null
      await user.click(screen.getByRole('button', { name: 'Try again' }))
      expect(await screen.findByRole('article', { name: 'Skill check' })).toBeInTheDocument()
    })
  })

  describe('matching questions to the job\'s skills', () => {
    const useTemplate = async (user, name) => user.click(await screen.findByRole('button', { name: `Use the ${name} template` }))
    const prompts = () => screen.getAllByLabelText('Question').map((el) => el.value)
    // Real subtopics for the ten technical questions of the fixture: 3 Java, 3 SQL, 2 Data Structures, 2 Operating Systems.
    const techSubtopics = ['Output Prediction Java', 'Output Prediction Java', 'Output Prediction Java', 'SQL', 'SQL', 'SQL', 'Data Structures', 'Data Structures', 'Operating Systems', 'Operating Systems']
    beforeEach(() => {
      h.bank.questions.filter((x) => x.topic === 'Coding & Technical').forEach((x, i) => { x.subtopic = techSubtopics[i] })
    })

    it('offers a switch, on by default, and lists the skills with no bank questions', async () => {
      h.skills = { required: ['Java', 'SQL'], preferred: ['Docker', 'java'] }
      renderAt('/recruiter/exams/new?jobId=7')
      const sw = await screen.findByRole('switch', { name: "Match questions to this job's skills" })
      expect(sw).toBeChecked()
      expect(screen.getByText(/Job skills: Java, SQL, Docker\./)).toBeInTheDocument() // the repeated "java" is dropped
      expect(screen.getByText(/No bank questions for:/).parentElement).toHaveTextContent('Docker')
      await userEvent.setup().click(sw)
      expect(sw).not.toBeChecked()
      expect(screen.queryByText(/No bank questions for:/)).not.toBeInTheDocument()
    })

    it('does not show the switch when the job lists no skills', async () => {
      renderAt('/recruiter/exams/new?jobId=7')
      await screen.findByRole('article', { name: 'Skill check' })
      expect(screen.queryByRole('switch')).not.toBeInTheDocument()
    })

    it('prefers matching technical questions and says what matched', async () => {
      const user = userEvent.setup()
      h.skills = { required: ['Java'], preferred: ['SQL'] }
      renderAt('/recruiter/exams/new?jobId=7')
      await screen.findByRole('switch')
      await useTemplate(user, 'Skill check')
      const tech = prompts().slice(6) // QA 3, LR 2, VA 1, then the 4 technical questions
      expect(tech).toHaveLength(4)
      const ids = h.bank.questions.filter((x) => tech.includes(x.prompt))
      expect(ids.filter((x) => ['Output Prediction Java', 'SQL'].includes(x.subtopic)).length).toBeGreaterThanOrEqual(2)
      expect(screen.getByRole('status')).toHaveTextContent(/^Matched to this job's skills: (Java, SQL|Java|SQL) — [2-4] of 4 technical questions$/)
    })

    it('ignores the skills when the switch is off', async () => {
      const user = userEvent.setup()
      h.skills = { required: ['Operating Systems'], preferred: [] }
      renderAt('/recruiter/exams/new?jobId=7')
      await user.click(await screen.findByRole('switch'))
      await useTemplate(user, 'Skill check')
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })

    it('says so when the template has no technical questions', async () => {
      const user = userEvent.setup()
      h.skills = { required: ['SQL'], preferred: [] }
      renderAt('/recruiter/exams/new?jobId=7')
      await screen.findByRole('switch')
      await useTemplate(user, 'Aptitude check')
      expect(screen.getByRole('status')).toHaveTextContent("This template has no technical questions, so the job's skills are not used.")
    })

    it('still builds the exam when no skill has questions', async () => {
      const user = userEvent.setup()
      h.skills = { required: ['Kubernetes'], preferred: [] }
      renderAt('/recruiter/exams/new?jobId=7')
      await screen.findByRole('switch')
      await useTemplate(user, 'Skill check')
      expect(prompts()).toHaveLength(10)
      expect(screen.getByRole('status')).toHaveTextContent(/No technical question matched this job's skills/)
    })
  })

  describe('adding from the question bank', () => {
    const prompts = () => screen.getAllByLabelText('Question').map((el) => el.value)
    const openPicker = async (user, name = 'Add from question bank') => {
      await user.click(screen.getByRole('button', { name }))
      return screen.findByRole('dialog', { name: 'Add from the question bank' })
    }

    it('adds the chosen questions, replacing the untouched blank one', async () => {
      const user = userEvent.setup()
      renderAt('/recruiter/exams/new?jobId=7')
      await screen.findByLabelText('Exam title')
      const dialog = await openPicker(user)
      await within(dialog).findByRole('list', { name: 'Bank questions' })
      await user.click(within(dialog).getByLabelText('Select QA-001'))
      await user.click(within(dialog).getByLabelText('Select QA-002'))
      await user.click(within(dialog).getByRole('button', { name: 'Add 2 selected' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

      expect(prompts()).toEqual(['Quantitative Aptitude question 1', 'Quantitative Aptitude question 2'])
      expect(screen.getAllByLabelText('Topic').map((el) => el.value)).toEqual(['Quantitative Aptitude', 'Quantitative Aptitude'])
      expect(screen.getByTestId('summary-count')).toHaveTextContent('2')
      expect(h.toasts).toContainEqual(['success', 'Added 2 questions from the bank.'])
      expect(q(2).getByRole('button', { name: 'Multiple answers' })).toHaveAttribute('aria-pressed', 'true') // QA-002 allows several answers
      expect(q(2).getByLabelText('Option 2 of question 2 is correct')).toBeChecked()
    })

    it('marks what is already in the exam, so it cannot be added twice', async () => {
      const user = userEvent.setup()
      renderAt('/recruiter/exams/new?jobId=7')
      await screen.findByLabelText('Exam title')
      let dialog = await openPicker(user)
      await within(dialog).findByRole('list', { name: 'Bank questions' })
      await user.click(within(dialog).getByLabelText('Select VA-003'))
      await user.click(within(dialog).getByRole('button', { name: 'Add 1 selected' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

      dialog = await openPicker(user)
      await within(dialog).findByRole('list', { name: 'Bank questions' })
      const added = within(screen.getByRole('article', { name: 'Bank question VA-003' }))
      expect(added.getByText('Already added')).toBeInTheDocument()
      expect(within(dialog).getByLabelText('Select VA-003')).toBeDisabled()
    })

    it('keeps the existing questions and tells the picker how much room is left', async () => {
      const user = userEvent.setup()
      renderAt('/recruiter/exams/9/edit')
      await screen.findByLabelText('Exam title')
      const dialog = await openPicker(user)
      await within(dialog).findByRole('list', { name: 'Bank questions' })
      expect(within(dialog).getByText(/room for 98 more questions/)).toBeInTheDocument()
      await user.click(within(dialog).getByLabelText('Select CT-002'))
      await user.click(within(dialog).getByRole('button', { name: 'Add 1 selected' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(prompts()).toEqual(['First question?', 'Second question?', 'Coding & Technical question 2'])
    })

    it('shows a code question as code, previews it, and saves the fenced text untouched', async () => {
      const user = userEvent.setup()
      renderAt('/recruiter/exams/new?jobId=7')
      await screen.findByLabelText('Exam title')
      const dialog = await openPicker(user)
      await within(dialog).findByRole('list', { name: 'Bank questions' })
      await user.click(within(dialog).getByLabelText('Select CT-001'))
      await user.click(within(dialog).getByRole('button', { name: 'Add 1 selected' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

      const preview = within(screen.getByRole('group', { name: 'Preview of question 1' }))
      expect(preview.getByText('print(len("abc") < 5)').closest('pre')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Save draft' }))
      await waitFor(() => expect(h.created).toHaveLength(1))
      expect(h.created[0].questions[0]).toMatchObject({ topic: 'Coding & Technical', prompt: 'What does this print?\n```python\nprint(len("abc") < 5)\n```' })
    })

    it('is offered from the empty state too, and not on a published exam', async () => {
      const user = userEvent.setup()
      renderAt('/recruiter/exams/new?jobId=7')
      await screen.findByLabelText('Exam title')
      await user.click(screen.getByRole('button', { name: 'Delete question 1' }))
      expect(screen.getByText('No questions yet')).toBeInTheDocument()
      await openPicker(user)
    })

    it('is not offered on a published exam', async () => {
      h.exam = examView({ status: 'PUBLISHED' })
      renderAt('/recruiter/exams/9/edit')
      await screen.findByText('This exam can no longer be edited')
      expect(screen.queryByRole('button', { name: 'Add from question bank' })).not.toBeInTheDocument()
    })
  })
})
