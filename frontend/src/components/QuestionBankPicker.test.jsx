import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import QuestionBankPicker from './QuestionBankPicker'
import { makeBank } from '../test/examBankFixture'
import { questionKey, resetBankCache } from '../utils/questionBank'

const h = vi.hoisted(() => ({ calls: 0, fail: null, bank: null, gate: null }))
vi.mock('../services/examService', () => ({
  recruiterExamService: { questionBank: async () => { h.calls++; if (h.gate) await h.gate; if (h.fail) throw h.fail; return JSON.parse(JSON.stringify(h.bank)) } },
}))

const noop = () => {}
function Harness({ initiallyOpen = true, existing = new Set(), remaining = 100, onAdd = noop }) {
  const [open, setOpen] = useState(initiallyOpen)
  return (
    <>
      <button onClick={() => setOpen(true)}>open picker</button>
      <QuestionBankPicker open={open} existing={existing} remaining={remaining} onAdd={onAdd} onClose={() => setOpen(false)} />
    </>
  )
}
const dialog = () => screen.getByRole('dialog', { name: 'Add from the question bank' })
const ready = async () => { await screen.findByRole('list', { name: 'Bank questions' }) }
const cardIds = () => within(screen.getByRole('list', { name: 'Bank questions' })).getAllByRole('article').map((a) => a.getAttribute('aria-label').replace('Bank question ', ''))
const card = (id) => within(screen.getByRole('article', { name: `Bank question ${id}` }))

describe('QuestionBankPicker', () => {
  beforeEach(() => { resetBankCache(); h.calls = 0; h.fail = null; h.gate = null; h.bank = makeBank() })

  describe('loading', () => {
    it('asks for the bank only when first opened, and not again when reopened', async () => {
      const user = userEvent.setup()
      let release
      h.gate = new Promise((resolve) => { release = resolve })
      render(<Harness initiallyOpen={false} />)
      expect(h.calls).toBe(0)
      await user.click(screen.getByRole('button', { name: 'open picker' }))
      expect(screen.getByRole('status', { name: 'Loading the question bank' })).toBeInTheDocument()
      release()
      await ready()
      expect(h.calls).toBe(1)
      await user.click(within(dialog()).getByRole('button', { name: 'Cancel' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'open picker' }))
      expect(screen.getByRole('list', { name: 'Bank questions' })).toBeInTheDocument() // straight away, no skeleton
      expect(h.calls).toBe(1)
    })

    it('shows the server message and tries again on Retry', async () => {
      const user = userEvent.setup()
      h.fail = Object.assign(new Error('x'), { response: { status: 503, data: { message: 'The bank is unavailable.' } } })
      render(<Harness />)
      expect(await screen.findByText('Could not load the question bank')).toBeInTheDocument()
      expect(screen.getByText('The bank is unavailable.')).toBeInTheDocument()
      h.fail = null
      await user.click(screen.getByRole('button', { name: 'Try again' }))
      await ready()
      expect(h.calls).toBe(2)
      expect(screen.queryByText('Could not load the question bank')).not.toBeInTheDocument()
    })
  })

  describe('finding questions', () => {
    it('lists the questions with topic counts', async () => {
      render(<Harness />)
      await ready()
      expect(screen.getByRole('button', { name: 'All topics (36)' })).toHaveAttribute('aria-pressed', 'true')
      for (const label of ['Quantitative Aptitude (12)', 'Logical Reasoning (8)', 'Verbal Ability (6)', 'Coding & Technical (10)']) {
        expect(screen.getByRole('button', { name: label })).toBeInTheDocument()
      }
      expect(screen.getByText('36 questions shown')).toBeInTheDocument()
    })

    it('narrows by topic, then by subtopic, which depends on the topic', async () => {
      const user = userEvent.setup()
      render(<Harness />)
      await ready()
      const subtopic = screen.getByLabelText('Subtopic')
      expect(subtopic).toBeDisabled()
      await user.click(screen.getByRole('button', { name: 'Verbal Ability (6)' }))
      expect(screen.getByRole('button', { name: 'Verbal Ability (6)' })).toHaveAttribute('aria-pressed', 'true')
      expect(cardIds()).toHaveLength(6)
      expect(cardIds().every((id) => id.startsWith('VA'))).toBe(true)

      await user.click(screen.getByRole('button', { name: 'Coding & Technical (10)' }))
      expect(subtopic).toBeEnabled()
      expect(within(subtopic).getAllByRole('option').map((o) => o.textContent)).toEqual(['All subtopics', 'Complexity', 'Output prediction'])
      await user.selectOptions(subtopic, 'Complexity')
      expect(cardIds().length).toBeGreaterThan(0)
      expect(cardIds().every((id) => id.startsWith('CT'))).toBe(true)
      expect(cardIds().length).toBeLessThan(10)

      await user.click(screen.getByRole('button', { name: 'Logical Reasoning (8)' })) // changing topic resets the subtopic
      expect(subtopic).toHaveValue('')
      expect(cardIds()).toHaveLength(8)
    })

    it('narrows by difficulty and by the text of the question', async () => {
      const user = userEvent.setup()
      render(<Harness />)
      await ready()
      await user.click(screen.getByRole('button', { name: 'Hard' }))
      expect(cardIds()).toHaveLength(24) // 8 + 5 + 4 + 7
      await user.click(screen.getByRole('button', { name: 'Medium' }))
      expect(cardIds()).toHaveLength(12)
      await user.click(screen.getByRole('button', { name: 'All' }))
      fireEvent.change(screen.getByRole('searchbox', { name: 'Search questions' }), { target: { value: 'print(len' } })
      expect(cardIds()).toEqual(['CT-001'])
    })

    it('says so when nothing matches, and clears the filters', async () => {
      const user = userEvent.setup()
      render(<Harness />)
      await ready()
      fireEvent.change(screen.getByRole('searchbox', { name: 'Search questions' }), { target: { value: 'zzzz' } })
      expect(await screen.findByText('No questions match')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Clear filters' }))
      expect(cardIds()).toHaveLength(36)
    })
  })

  describe('reading a question', () => {
    it('shows id, subtopic, difficulty, marks, the type and which option is right', async () => {
      render(<Harness />)
      await ready()
      const qa2 = card('QA-002')
      expect(qa2.getByText('Select all that apply')).toBeInTheDocument()
      expect(qa2.getByText('Hard')).toBeInTheDocument()
      expect(qa2.getByText('2 marks')).toBeInTheDocument()
      const options = within(qa2.getByRole('list', { name: 'Options of QA-002' })).getAllByRole('listitem')
      expect(options).toHaveLength(3)
      expect(options[0]).toHaveTextContent('First right (correct answer)')
      expect(options[1]).toHaveTextContent('Second right (correct answer)')
      expect(options[2]).not.toHaveTextContent('correct answer')
      expect(card('QA-001').queryByText('Select all that apply')).not.toBeInTheDocument()
    })

    it('shows code in a code block', async () => {
      render(<Harness />)
      await ready()
      const code = card('CT-001').getByText('print(len("abc") < 5)')
      expect(code.closest('pre')).toBeInTheDocument()
      expect(card('CT-001').getByText('What does this print?')).toBeInTheDocument()
    })

    it('clamps a long question until Show more is pressed', async () => {
      const user = userEvent.setup()
      render(<Harness />)
      await ready()
      expect(card('QA-001').queryByRole('button', { name: /Show more of/ })).not.toBeInTheDocument() // short: no button
      const more = card('QA-003').getByRole('button', { name: 'Show more of QA-003' })
      expect(more).toHaveAttribute('aria-expanded', 'false')
      await user.click(more)
      expect(card('QA-003').getByRole('button', { name: 'Show less of QA-003' })).toHaveAttribute('aria-expanded', 'true')
    })

    it('reveals the explanation on demand', async () => {
      const user = userEvent.setup()
      render(<Harness />)
      await ready()
      expect(screen.queryByText('Because of QA-004')).not.toBeInTheDocument()
      await user.click(card('QA-004').getByRole('button', { name: 'Show explanation of QA-004' }))
      expect(screen.getByText('Because of QA-004')).toBeInTheDocument()
      await user.click(card('QA-004').getByRole('button', { name: 'Hide explanation of QA-004' }))
      expect(screen.queryByText('Because of QA-004')).not.toBeInTheDocument()
    })
  })

  describe('choosing', () => {
    it('adds nothing until something is selected, then adds the selection in bank order', async () => {
      const user = userEvent.setup()
      const onAdd = vi.fn()
      render(<Harness onAdd={onAdd} />)
      await ready()
      const add = within(dialog()).getByRole('button', { name: /^Add \d+ selected$/ })
      expect(add).toBeDisabled()
      expect(screen.getByText('Nothing selected')).toBeInTheDocument()

      await user.click(screen.getByLabelText('Select QA-005'))
      await user.click(screen.getByLabelText('Select QA-001'))
      expect(screen.getByText('2 selected')).toBeInTheDocument()
      expect(screen.getByRole('article', { name: 'Bank question QA-005' })).toHaveClass('ring-2')
      await user.click(within(dialog()).getByRole('button', { name: 'Add 2 selected' }))
      expect(onAdd).toHaveBeenCalledTimes(1)
      expect(onAdd.mock.calls[0][0].map((q) => q.id)).toEqual(['QA-001', 'QA-005'])
      expect(onAdd.mock.calls[0][0][0]).toMatchObject({ topic: 'Quantitative Aptitude', kind: 'SINGLE', marks: 2 })
    })

    it('selects everything shown, only what is shown, and clears', async () => {
      const user = userEvent.setup()
      render(<Harness />)
      await ready()
      await user.click(screen.getByRole('button', { name: 'Verbal Ability (6)' }))
      await user.click(screen.getByRole('button', { name: 'Select all shown (6)' }))
      expect(screen.getByText('6 selected')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'All topics (36)' })) // the selection survives a change of filter
      expect(screen.getByText('6 selected')).toBeInTheDocument()
      expect(screen.getByLabelText('Select VA-001')).toBeChecked()
      expect(screen.getByLabelText('Select QA-001')).not.toBeChecked()
      await user.click(screen.getByRole('button', { name: 'Clear' }))
      expect(screen.getByText('Nothing selected')).toBeInTheDocument()
      expect(screen.getByLabelText('Select VA-001')).not.toBeChecked()
    })

    it('forgets the selection when closed and reopened', async () => {
      const user = userEvent.setup()
      render(<Harness />)
      await ready()
      await user.click(screen.getByLabelText('Select QA-001'))
      await user.click(within(dialog()).getByRole('button', { name: 'Cancel' }))
      await user.click(screen.getByRole('button', { name: 'open picker' }))
      expect(await screen.findByText('Nothing selected')).toBeInTheDocument()
    })
  })

  describe('questions already in the exam', () => {
    const stock = [{ label: 'Right answer' }, { label: 'Wrong answer' }, { label: 'Another wrong answer' }]
    const existing = new Set([questionKey('Quantitative Aptitude question 1', stock), questionKey('  verbal   ability QUESTION 2 ', stock)])

    it('are marked, cannot be selected, and are skipped by Select all', async () => {
      const user = userEvent.setup()
      const onAdd = vi.fn()
      render(<Harness existing={existing} onAdd={onAdd} />)
      await ready()
      expect(card('QA-001').getByText('Already added')).toBeInTheDocument()
      expect(card('VA-002').getByText('Already added')).toBeInTheDocument()
      expect(screen.getByLabelText('Select QA-001')).toBeDisabled()
      expect(card('QA-002').queryByText('Already added')).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Select all shown (34)' }))
      expect(screen.getByText('34 selected')).toBeInTheDocument()
      await user.click(within(dialog()).getByRole('button', { name: 'Add 34 selected' }))
      const ids = onAdd.mock.calls[0][0].map((q) => q.id)
      expect(ids).not.toContain('QA-001')
      expect(ids).not.toContain('VA-002')
    })
  })

  describe('questions that share their text', () => {
    it('are told apart by their options, so adding one does not hide the others', async () => {
      const render2 = () => render(<Harness existing={new Set([questionKey('Quantitative Aptitude question 1', [{ label: 'Something else' }, { label: 'Entirely different' }])])} />)
      render2()
      await ready()
      expect(card('QA-001').queryByText('Already added')).not.toBeInTheDocument()
      expect(screen.getByLabelText('Select QA-001')).toBeEnabled()
    })
  })

  describe('the 100-question limit', () => {
    it('stops at the room left, explains why, and lets a selection be undone', async () => {
      const user = userEvent.setup()
      render(<Harness remaining={2} />)
      await ready()
      expect(screen.getByText(/room for 2 more questions/)).toBeInTheDocument()
      await user.click(screen.getByLabelText('Select QA-001'))
      await user.click(screen.getByLabelText('Select QA-002'))
      expect(screen.getByText(/the most this exam can take: 100 questions in all/)).toBeInTheDocument()
      expect(screen.getByLabelText('Select QA-003')).toBeDisabled()
      expect(screen.getByLabelText('Select QA-001')).toBeEnabled() // can still be unticked
      expect(screen.getByRole('button', { name: /Select all shown/ })).toBeDisabled()
      await user.click(screen.getByLabelText('Select QA-001'))
      expect(screen.getByLabelText('Select QA-003')).toBeEnabled()
    })

    it('Select all shown never goes past the room left', async () => {
      const user = userEvent.setup()
      render(<Harness remaining={3} />)
      await ready()
      await user.click(screen.getByRole('button', { name: /Select all shown/ }))
      expect(screen.getByText(/^3 selected/)).toBeInTheDocument()
    })

    it('allows nothing when the exam is already full', async () => {
      render(<Harness remaining={0} />)
      await ready()
      expect(screen.getByText(/already has 100 questions/)).toBeInTheDocument()
      expect(screen.getByLabelText('Select QA-001')).toBeDisabled()
      expect(screen.getByRole('button', { name: /Select all shown/ })).toBeDisabled()
      expect(within(dialog()).getByRole('button', { name: 'Add 0 selected' })).toBeDisabled()
    })
  })

  it('closes with Cancel without adding anything', async () => {
    const user = userEvent.setup()
    const onAdd = vi.fn()
    render(<Harness onAdd={onAdd} />)
    await ready()
    await user.click(screen.getByLabelText('Select QA-001'))
    await user.click(within(dialog()).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(onAdd).not.toHaveBeenCalled()
  })
})
