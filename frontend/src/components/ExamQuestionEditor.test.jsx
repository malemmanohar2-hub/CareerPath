import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import ExamQuestionEditor from './ExamQuestionEditor'
import { newOption, newQuestion } from '../utils/examBuilder'

const base = (over = {}) => newQuestion({
  prompt: 'Plain question', options: [newOption({ label: 'A', correct: true }), newOption({ label: 'B' })], ...over,
})

function Harness({ initial, errors, disabled }) {
  const [q, setQ] = useState(initial)
  return <ExamQuestionEditor q={q} index={0} total={1} errors={errors} disabled={disabled} onChange={(patch) => setQ((x) => ({ ...x, ...patch }))} onMove={() => {}} onDuplicate={() => {}} onDelete={() => {}} />
}
const FENCED = 'What prints?\n```python\nprint(1 < 2)\n```'
const preview = () => screen.queryByRole('group', { name: 'Preview of question 1' })

describe('ExamQuestionEditor code support', () => {
  it('tells the recruiter how to show code', () => {
    render(<Harness initial={base()} />)
    expect(screen.getByText(/To show code, put it between lines that contain three backticks/)).toBeInTheDocument()
    expect(screen.getByText('```python')).toBeInTheDocument()
  })

  it('shows no preview for a plain question', () => {
    render(<Harness initial={base()} />)
    expect(preview()).not.toBeInTheDocument()
  })

  it('previews a question with a code block, as code', () => {
    render(<Harness initial={base({ prompt: FENCED })} />)
    const box = within(preview())
    expect(box.getByText('Preview')).toBeInTheDocument()
    expect(box.getByText('What prints?')).toBeInTheDocument()
    expect(box.getByText('print(1 < 2)').closest('pre')).toBeInTheDocument()
    expect(box.getByText('python')).toBeInTheDocument()
  })

  it('shows the preview as soon as a code block is typed and removes it when the block goes', async () => {
    const user = userEvent.setup()
    render(<Harness initial={base({ prompt: '' })} />)
    const prompt = screen.getByLabelText('Question')
    expect(preview()).not.toBeInTheDocument()
    fireEvent.change(prompt, { target: { value: 'Look:\n```\nx = 1\n```' } })
    expect(within(preview()).getByText('x = 1').closest('pre')).toBeInTheDocument()
    fireEvent.change(prompt, { target: { value: 'Look:\n```\nx = 1' } }) // fence not closed: plain text
    expect(preview()).not.toBeInTheDocument()
    await user.clear(prompt)
    expect(preview()).not.toBeInTheDocument()
  })

  it('does not treat angle brackets as markup', () => {
    render(<Harness initial={base({ prompt: 'Is <b>bold</b> shown?\n```html\n<b>hi</b>\n```' })} />)
    expect(within(preview()).getByText('<b>hi</b>')).toBeInTheDocument()
    expect(preview().querySelector('b')).toBeNull()
  })

  it('shows a validation message instead of the hint', () => {
    render(<Harness initial={base({ prompt: '' })} errors={{ prompt: 'Write the question.' }} />)
    expect(screen.getByText('Write the question.')).toBeInTheDocument()
    expect(screen.queryByText(/To show code/)).not.toBeInTheDocument()
  })

  it('still previews when the exam is read only', () => {
    render(<Harness initial={base({ prompt: FENCED })} disabled />)
    expect(screen.getByLabelText('Question')).toBeDisabled()
    expect(preview()).toBeInTheDocument()
  })
})
