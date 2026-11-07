import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Practice from './Practice'
import { HISTORY_KEY } from '../../utils/practice'
import { LOG_KEY, SHOWN_KEY, loadShown, resetShownMemory } from '../../utils/achievements'

const h = vi.hoisted(() => ({ topics: [], session: null, sessionBodies: [], checkCalls: [], result: null, sessionFail: null, checkFail: null, topicsFail: null }))

vi.mock('../../services/practiceService', () => ({
  practiceService: {
    topics: async () => { if (h.topicsFail) throw h.topicsFail; return h.topics },
    startSession: async (b) => { h.sessionBodies.push(b); if (h.sessionFail) throw h.sessionFail; return h.session },
    check: async (a) => { h.checkCalls.push(a); if (h.checkFail) throw h.checkFail; return h.result },
  },
}))

const err = (message) => Object.assign(new Error(message), { response: { status: 400, data: { message } } })
const topic = (name, over = {}) => ({ topic: name, total: 48, medium: 14, hard: 34, subtopics: [], ...over })
const question = (id, over = {}) => ({ id, topic: 'Quantitative Aptitude', subtopic: 'Percentages', difficulty: 'MEDIUM', kind: 'SINGLE', marks: 2, prompt: `Prompt ${id}`, options: [{ label: `${id} A` }, { label: `${id} B` }, { label: `${id} C` }], ...over })
const item = (id, over = {}) => ({
  questionId: id, topic: 'Quantitative Aptitude', subtopic: 'Percentages', prompt: `Prompt ${id}`, kind: 'SINGLE', marks: 2, correct: true, skipped: false, awarded: 2,
  explanation: `Because ${id}`, options: [{ label: `${id} A`, correct: true, selected: true }, { label: `${id} B`, correct: false, selected: false }], ...over,
})
const resultFor = (over = {}) => ({
  score: 2, max: 6, percent: 33.33, correctCount: 1, answered: 2, total: 3,
  items: [
    item('Q1'),
    item('Q2', { correct: false, awarded: 0, options: [{ label: 'Q2 A', correct: true, selected: false }, { label: 'Q2 B', correct: false, selected: true }] }),
    item('Q3', { correct: false, skipped: true, awarded: 0, options: [{ label: 'Q3 A', correct: true, selected: false }, { label: 'Q3 B', correct: false, selected: false }] }),
  ],
  byTopic: [{ topic: 'Quantitative Aptitude', score: 2, max: 4, percent: 50 }, { topic: 'Logical Reasoning', score: 0, max: 2, percent: 0 }],
  ...over,
})

beforeEach(() => {
  localStorage.clear()
  resetShownMemory()
  h.topics = [topic('Quantitative Aptitude'), topic('Logical Reasoning', { total: 20, medium: 10, hard: 10 })]
  h.session = { questions: [question('Q1'), question('Q2', { kind: 'MULTIPLE' }), question('Q3')] }
  h.sessionBodies.length = 0; h.checkCalls.length = 0; h.result = resultFor(); h.sessionFail = null; h.checkFail = null; h.topicsFail = null
})

const renderPractice = (url = '/student/practice') => render(<MemoryRouter initialEntries={[url]}><Practice /></MemoryRouter>)

const start = async (user) => {
  renderPractice()
  await user.click(await screen.findByRole('button', { name: /Start practice/ }))
  await screen.findByRole('timer', { name: 'Elapsed time' })
}

describe('Practice: setup', () => {
  it('shows topic cards with total, medium and hard counts', async () => {
    renderPractice()
    const card = await screen.findByRole('button', { name: /Quantitative Aptitude/ })
    expect(card).toHaveTextContent('48 questions')
    expect(card).toHaveTextContent('14 medium')
    expect(card).toHaveTextContent('34 hard')
    expect(card).toHaveAttribute('aria-pressed', 'false')
  })

  it('lets you multi-select topics, pick a count and a difficulty, and sends them', async () => {
    const user = userEvent.setup()
    renderPractice()
    await user.click(await screen.findByRole('button', { name: /Quantitative Aptitude/ }))
    await user.click(screen.getByRole('button', { name: /Logical Reasoning/ }))
    await user.click(screen.getByRole('radio', { name: '20' }))
    await user.click(screen.getByRole('radio', { name: 'Hard' }))
    expect(screen.getByRole('radio', { name: '20' })).toHaveAttribute('aria-checked', 'true')
    await user.click(screen.getByRole('button', { name: /Start practice/ }))
    await waitFor(() => expect(h.sessionBodies).toHaveLength(1))
    expect(h.sessionBodies[0]).toEqual({ topics: ['Quantitative Aptitude', 'Logical Reasoning'], count: 20, difficulty: 'HARD' })
  })

  it('offers 5, 10, 15, 20 and 30 questions and defaults to 10 / Any with no topic picked (all topics)', async () => {
    const user = userEvent.setup()
    renderPractice()
    await screen.findByRole('button', { name: /Start practice/ })
    expect(screen.getAllByRole('radio', { name: /^(5|10|15|20|30)$/ })).toHaveLength(5)
    await user.click(screen.getByRole('button', { name: /Start practice/ }))
    await waitFor(() => expect(h.sessionBodies[0]).toEqual({ topics: [], count: 10, difficulty: 'ANY' }))
  })

  it('warns when fewer questions match than requested', async () => {
    const user = userEvent.setup()
    h.topics = [topic('Tiny', { total: 6, medium: 3, hard: 3 })]
    renderPractice()
    await user.click(await screen.findByRole('radio', { name: '15' }))
    expect(screen.getByText(/Only 6 questions match/)).toBeInTheDocument()
  })

  it('shows the server error and stays on setup', async () => {
    h.sessionFail = err('Pick at least one topic.')
    const user = userEvent.setup()
    renderPractice()
    await user.click(await screen.findByRole('button', { name: /Start practice/ }))
    expect(await screen.findByText('Pick at least one topic.')).toBeInTheDocument()
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
  })

  it('shows a retryable error when topics cannot load', async () => {
    h.topicsFail = err('Topics unavailable.')
    renderPractice()
    expect(await screen.findByText('Topics unavailable.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('shows progress from local storage: last sessions and the best score', async () => {
    localStorage.setItem(HISTORY_KEY, JSON.stringify([
      { at: '2026-11-04T10:00:00Z', percent: 60, topics: ['Quantitative Aptitude'], total: 10, correct: 6 },
      { at: '2026-11-05T10:00:00Z', percent: 85, topics: ['Logical Reasoning', 'Quantitative Aptitude'], total: 10, correct: 8 },
    ]))
    renderPractice()
    const strip = await screen.findByRole('region', { name: 'Your progress' })
    expect(within(strip).getByText('85%', { selector: 'p' })).toBeInTheDocument()
    expect(within(strip).getByText('60%')).toBeInTheDocument()
    expect(within(strip).getByText(/Best score/)).toHaveTextContent('85%')
  })

  it('copes with corrupt storage', async () => {
    localStorage.setItem(HISTORY_KEY, '{broken')
    renderPractice()
    expect(await screen.findByText(/last 10 practice sessions will show up here/)).toBeInTheDocument()
  })
})

describe('Practice: runner', () => {
  it('shows one question at a time with a palette and a running clock', async () => {
    const user = userEvent.setup()
    await start(user)
    expect(screen.getByText('Question 1 of 3')).toBeInTheDocument()
    expect(screen.getByText('Prompt Q1')).toBeInTheDocument()
    expect(screen.queryByText('Prompt Q2')).not.toBeInTheDocument()
    expect(screen.getByRole('timer', { name: 'Elapsed time' })).toHaveTextContent(/^\s*00:0\d/)
    const palette = screen.getByRole('complementary', { name: 'Question palette' })
    expect(within(palette).getByRole('button', { name: 'Question 1, current' })).toBeInTheDocument()
    expect(within(palette).getByRole('button', { name: 'Question 2, not answered' })).toBeInTheDocument()
  })

  it('uses radios for single choice and checkboxes for multiple choice; answers show in the palette', async () => {
    const user = userEvent.setup()
    await start(user)
    await user.click(screen.getByRole('radio', { name: 'Q1 B' }))
    await user.click(screen.getByRole('radio', { name: 'Q1 C' }))
    expect(screen.getByRole('radio', { name: 'Q1 B' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('radio', { name: 'Q1 C' })).toHaveAttribute('aria-checked', 'true')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Select all that apply')).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Q2 A' }))
    await user.click(screen.getByRole('checkbox', { name: 'Q2 B' }))
    expect(screen.getByRole('checkbox', { name: 'Q2 A' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('checkbox', { name: 'Q2 B' })).toHaveAttribute('aria-checked', 'true')
    await user.click(screen.getByRole('checkbox', { name: 'Q2 A' }))
    expect(screen.getByRole('checkbox', { name: 'Q2 A' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('button', { name: 'Question 1, answered' })).toBeInTheDocument()
  })

  it('moves with Previous, Next and the palette, and Skip clears and advances', async () => {
    const user = userEvent.setup()
    await start(user)
    expect(screen.getByRole('button', { name: /Previous/ })).toBeDisabled()
    await user.click(screen.getByRole('radio', { name: 'Q1 A' }))
    await user.click(screen.getByRole('button', { name: /Skip/ }))
    expect(screen.getByText('Question 2 of 3')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Question 1, not answered' }))
    expect(screen.getByRole('radio', { name: 'Q1 A' })).toHaveAttribute('aria-checked', 'false')
    await user.click(screen.getByRole('button', { name: 'Question 3, not answered' }))
    expect(screen.getByText('Question 3 of 3')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument() // on the last question Next becomes Finish
  })

  it('supports keyboard: 1-6 choose, arrows navigate', async () => {
    const user = userEvent.setup()
    await start(user)
    await user.keyboard('2')
    expect(screen.getByRole('radio', { name: 'Q1 B' })).toHaveAttribute('aria-checked', 'true')
    await user.keyboard('{ArrowRight}')
    expect(screen.getByText('Question 2 of 3')).toBeInTheDocument()
    await user.keyboard('1')
    expect(screen.getByRole('checkbox', { name: 'Q2 A' })).toHaveAttribute('aria-checked', 'true')
    await user.keyboard('9') // no such option: ignored
    await user.keyboard('{ArrowLeft}')
    expect(screen.getByText('Question 1 of 3')).toBeInTheDocument()
    await user.keyboard('{ArrowLeft}')
    expect(screen.getByText('Question 1 of 3')).toBeInTheDocument()
  })

  it('asks for confirmation listing the unanswered count, then sends every question', async () => {
    const user = userEvent.setup()
    await start(user)
    await user.click(screen.getByRole('radio', { name: 'Q1 B' }))
    await user.click(screen.getAllByRole('button', { name: /Finish/ })[0])
    const dialog = await screen.findByRole('dialog', { name: 'Finish practice?' })
    expect(within(dialog).getByText(/2 unanswered questions/)).toBeInTheDocument()
    expect(h.checkCalls).toHaveLength(0)
    await user.click(within(dialog).getByRole('button', { name: 'Check my answers' }))
    await waitFor(() => expect(h.checkCalls).toHaveLength(1))
    expect(h.checkCalls[0]).toEqual([
      { questionId: 'Q1', selected: ['Q1 B'] }, { questionId: 'Q2', selected: [] }, { questionId: 'Q3', selected: [] },
    ])
    expect(await screen.findByText('Review your answers')).toBeInTheDocument()
  })

  it('keeps the answers and shows the error when checking fails', async () => {
    h.checkFail = err('Could not mark your answers.')
    const user = userEvent.setup()
    await start(user)
    await user.click(screen.getByRole('radio', { name: 'Q1 B' }))
    await user.click(screen.getAllByRole('button', { name: /Finish/ })[0])
    await user.click(await screen.findByRole('button', { name: 'Check my answers' }))
    expect(await screen.findByText(/Could not mark your answers\./)).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Q1 B' })).toHaveAttribute('aria-checked', 'true')
  })

  it('can be quit after confirming', async () => {
    const user = userEvent.setup()
    await start(user)
    await user.click(screen.getByRole('button', { name: /Quit/ }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Quit this session?' })).getByRole('button', { name: 'Quit' }))
    expect(await screen.findByRole('button', { name: /Start practice/ })).toBeInTheDocument()
  })
})

describe('Practice: results', () => {
  const finish = async (user) => {
    await start(user)
    await user.click(screen.getAllByRole('button', { name: /Finish/ })[0])
    await user.click(await screen.findByRole('button', { name: 'Check my answers' }))
    await screen.findByText('Review your answers')
  }

  it('shows the score ring, counts and per-topic bars', async () => {
    const user = userEvent.setup()
    await finish(user)
    expect(screen.getByRole('progressbar', { name: 'Practice score' })).toHaveAttribute('aria-valuenow', '33')
    expect(screen.getByText('Correct', { selector: 'dt' }).nextSibling).toHaveTextContent('1')
    expect(screen.getByText('Answered', { selector: 'dt' }).nextSibling).toHaveTextContent('2')
    expect(screen.getByText('Total', { selector: 'dt' }).nextSibling).toHaveTextContent('3')
    expect(screen.getByRole('meter', { name: 'Quantitative Aptitude score' })).toHaveAttribute('aria-valuenow', '50')
    expect(screen.getByRole('meter', { name: 'Logical Reasoning score' })).toHaveAttribute('aria-valuenow', '0')
  })

  it('reviews every question with correct and wrong options marked, plus the explanation', async () => {
    const user = userEvent.setup()
    await finish(user)
    const q2 = screen.getByRole('article', { name: 'Question 2, wrong' })
    expect(within(q2).getByText('Your answer, wrong')).toBeInTheDocument()
    expect(within(q2).getByText('Correct answer')).toBeInTheDocument()
    expect(within(q2).getByText('Because Q2')).toBeInTheDocument()
    expect(within(screen.getByRole('article', { name: 'Question 1, correct' })).getByText('Correct, your answer')).toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Question 3, skipped' })).toBeInTheDocument()
  })

  it('filters All / Wrong only / Skipped', async () => {
    const user = userEvent.setup()
    await finish(user)
    await user.click(screen.getByRole('button', { name: /Wrong only/ }))
    expect(screen.getAllByRole('article')).toHaveLength(1)
    expect(screen.getByRole('article', { name: 'Question 2, wrong' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Skipped/ }))
    expect(screen.getAllByRole('article')).toHaveLength(1)
    expect(screen.getByRole('article', { name: 'Question 3, skipped' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^All/ }))
    expect(screen.getAllByRole('article')).toHaveLength(3)
  })

  it('saves the session to local storage (last 10)', async () => {
    const user = userEvent.setup()
    await finish(user)
    const saved = JSON.parse(localStorage.getItem(HISTORY_KEY))
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({ percent: 33, total: 3 })
  })

  it('"Practice again" returns to setup with the previous choices kept', async () => {
    const user = userEvent.setup()
    renderPractice()
    await user.click(await screen.findByRole('button', { name: /Quantitative Aptitude/ }))
    await user.click(screen.getByRole('radio', { name: '15' }))
    await user.click(screen.getByRole('button', { name: /Start practice/ }))
    await screen.findByRole('timer')
    await user.click(screen.getAllByRole('button', { name: /Finish/ })[0])
    await user.click(await screen.findByRole('button', { name: 'Check my answers' }))
    await user.click(await screen.findByRole('button', { name: /Practice again/ }))
    expect(await screen.findByRole('radio', { name: '15' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('button', { name: /Quantitative Aptitude/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('"Retry weak topics" pre-selects the lowest-percentage topics', async () => {
    const user = userEvent.setup()
    await finish(user)
    await user.click(screen.getByRole('button', { name: /Retry weak topics/ }))
    expect(await screen.findByRole('button', { name: /Logical Reasoning/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /Quantitative Aptitude/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('hides "Retry weak topics" when everything was perfect, and celebrates 80% or more with confetti', async () => {
    h.result = resultFor({ percent: 100, correctCount: 3, answered: 3, items: [item('Q1'), item('Q2'), item('Q3')], byTopic: [{ topic: 'Quantitative Aptitude', score: 6, max: 6, percent: 100 }] })
    const user = userEvent.setup()
    await start(user)
    await user.click(screen.getAllByRole('button', { name: /Finish/ })[0])
    await user.click(await screen.findByRole('button', { name: 'Check my answers' }))
    await screen.findByText('Review your answers')
    expect(screen.queryByRole('button', { name: /Retry weak topics/ })).not.toBeInTheDocument()
    expect(document.querySelector('[data-confetti]')).toBeInTheDocument()
  })

  it('does not throw confetti for a low score (when there is no new badge to celebrate either)', async () => {
    localStorage.setItem(SHOWN_KEY, JSON.stringify(['first'])) // the "First practice" badge was celebrated earlier
    const user = userEvent.setup()
    await finish(user)
    expect(document.querySelector('[data-confetti]')).toBeNull()
  })
})

describe('Practice: ?topics= link from a job', () => {
  it('pre-selects the topics named in the link, matching the bank own spelling, and ignores unknown ones', async () => {
    renderPractice('/student/practice?topics=logical%20reasoning,Nonsense')
    expect(await screen.findByRole('button', { name: /Logical Reasoning/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /Quantitative Aptitude/ })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText('1 selected')).toBeInTheDocument()
  })

  it('starts a session with exactly those topics, and the student can still change the choice', async () => {
    const user = userEvent.setup()
    renderPractice('/student/practice?topics=Quantitative%20Aptitude%2CLogical%20Reasoning')
    await user.click(await screen.findByRole('button', { name: /Logical Reasoning/ })) // deselect one
    await user.click(screen.getByRole('button', { name: /Start practice/ }))
    await screen.findByRole('timer')
    expect(h.sessionBodies[0].topics).toEqual(['Quantitative Aptitude'])
  })

  it('selects nothing without the parameter (a mix of every topic)', async () => {
    renderPractice()
    expect(await screen.findByRole('button', { name: /Logical Reasoning/ })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText(/Nothing picked/)).toBeInTheDocument()
  })

  it('uses the own selection of the student after a session, not the link again', async () => {
    const user = userEvent.setup()
    renderPractice('/student/practice?topics=Logical%20Reasoning')
    await user.click(await screen.findByRole('button', { name: /Logical Reasoning/ })) // deselect: nothing picked now
    await user.click(screen.getByRole('button', { name: /Start practice/ }))
    await screen.findByRole('timer')
    await user.click(screen.getAllByRole('button', { name: /Finish/ })[0])
    await user.click(await screen.findByRole('button', { name: 'Check my answers' }))
    await user.click(await screen.findByRole('button', { name: /Practice again/ }))
    expect(await screen.findByRole('button', { name: /Logical Reasoning/ })).toHaveAttribute('aria-pressed', 'false')
  })
})

describe('Practice: streak and badges', () => {
  const finishSession = async (user) => {
    await user.click(await screen.findByRole('button', { name: /Start practice/ }))
    await screen.findByRole('timer')
    await user.click(screen.getAllByRole('button', { name: /Finish/ })[0])
    await user.click(await screen.findByRole('button', { name: 'Check my answers' }))
    await screen.findByText('Review your answers')
  }

  it('shows the streak and badge panel on the setup screen', async () => {
    renderPractice()
    expect(await screen.findByRole('heading', { name: 'Streak and badges' })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Badges' })).toBeInTheDocument()
  })

  it('celebrates a newly earned badge once: a banner, confetti, and it is remembered', async () => {
    const user = userEvent.setup()
    renderPractice()
    await finishSession(user)
    const banner = screen.getByText('New badge unlocked').closest('[role="status"]')
    expect(banner).not.toBeNull()
    expect(within(banner).getByText('First practice')).toBeInTheDocument()
    expect(document.querySelector('[data-confetti]')).toBeInTheDocument() // a 33% score does not trigger the results page confetti, so this is the badge's
    expect(loadShown()).toEqual(['first'])
    expect(JSON.parse(localStorage.getItem(LOG_KEY))).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: /Practice again/ }))
    // the second session happens within the same minute, so it has the same day but a new timestamp
    await new Promise((r) => setTimeout(r, 5))
    await finishSession(user)
    expect(screen.queryByText('New badge unlocked')).not.toBeInTheDocument()
    expect(screen.queryByText(/new badges unlocked/)).not.toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(LOG_KEY))).toHaveLength(2)
  })

  it('does not greet a student who already had progress with a pile of old badges', async () => {
    localStorage.setItem(HISTORY_KEY, JSON.stringify([{ at: '2026-10-01T10:00:00.000Z', percent: 90, topics: ['Verbal Ability'], total: 10, correct: 9 }]))
    const user = userEvent.setup()
    renderPractice()
    await screen.findByRole('heading', { name: 'Streak and badges' })
    await finishSession(user)
    expect(screen.queryByText('New badge unlocked')).not.toBeInTheDocument()
    expect(loadShown()).toEqual(expect.arrayContaining(['first', 'score80']))
  })
})

