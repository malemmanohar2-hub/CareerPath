import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Scorecard from './Scorecard'

const h = vi.hoisted(() => ({ saved: [], cleared: [], fail: null }))

const line = (over) => ({ code: 'RELEVANT_SKILLS', label: 'Relevant skills', weight: 40, autoScore: 85, autoReason: 'Has 2 of 2 required skills', manualScore: null, manualReason: null, effectiveScore: 85, ...over })
const card = (over = {}) => ({
  overall: 72, coveragePercent: 100,
  lines: [
    line(),
    line({ code: 'PROJECT_RELEVANCE', label: 'Project relevance', weight: 25, autoScore: 40, autoReason: '1 project; they use 1 of 2 required skills', effectiveScore: 40 }),
    line({ code: 'ASSESSMENT_PERFORMANCE', label: 'Assessment performance', weight: 0, autoScore: null, autoReason: 'Not scored automatically. Enter a score after the assessment round.', effectiveScore: null }),
  ],
  ...over,
})
const setup = (props = {}) => {
  const onSetScore = async (code, score, reason) => { if (h.fail) throw h.fail; h.saved.push([code, score, reason]) }
  const onClearScore = async (code) => { h.cleared.push(code) }
  return render(<Scorecard scorecard={card()} onSetScore={onSetScore} onClearScore={onClearScore} {...props} />)
}

describe('Scorecard', () => {
  beforeEach(() => { h.saved.length = 0; h.cleared.length = 0; h.fail = null })

  it('shows the overall match and every criterion with the reason behind it', () => {
    setup()
    expect(screen.getByRole('progressbar', { name: 'Match' })).toHaveAttribute('aria-valuenow', '72')
    expect(screen.getByText('Has 2 of 2 required skills')).toBeInTheDocument()
    expect(screen.getByText(/1 project; they use 1 of 2/)).toBeInTheDocument()
    expect(screen.getByRole('meter', { name: 'Relevant skills score' })).toHaveAttribute('aria-valuenow', '85')
    expect(screen.getByText('40% of total')).toBeInTheDocument()
  })

  it('says clearly that scores are advisory', () => {
    setup()
    expect(screen.getByText(/You decide who moves forward/)).toBeInTheDocument()
  })

  it('marks a criterion with weight 0 as not counted', () => {
    setup()
    expect(screen.getByText('Not counted')).toBeInTheDocument()
  })

  it('explains partial coverage', () => {
    setup({ scorecard: card({ coveragePercent: 60 }) })
    expect(screen.getByText(/Based on 60% of the weights/)).toBeInTheDocument()
  })

  it('shows a placeholder when nothing could be scored', () => {
    setup({ scorecard: card({ overall: null, coveragePercent: 0 }) })
    expect(screen.getByText('Not scored yet')).toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('shows the recruiter\'s own score, reason and what the automatic one was', () => {
    const lines = [line({ manualScore: 95, manualReason: 'Outstanding portfolio', effectiveScore: 95 })]
    setup({ scorecard: card({ lines }) })
    expect(screen.getByText('Your score:')).toBeInTheDocument()
    expect(screen.getByText(/Outstanding portfolio/)).toBeInTheDocument()
    expect(screen.getByText(/automatic was 85/)).toBeInTheDocument()
    expect(screen.queryByText('Has 2 of 2 required skills')).not.toBeInTheDocument()
  })

  it('requires a whole-number score and a real reason before saving', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByRole('button', { name: 'Set your own score for Relevant skills' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByLabelText('Score (0 to 100)')).toHaveValue(85) // starts from the automatic score
    await user.clear(within(dialog).getByLabelText('Score (0 to 100)'))
    await user.type(within(dialog).getByLabelText('Score (0 to 100)'), '101')
    await user.type(within(dialog).getByLabelText('Why this score?'), 'abc')
    await user.click(within(dialog).getByRole('button', { name: 'Save score' }))
    expect(await within(dialog).findByText('Enter a whole number from 0 to 100')).toBeInTheDocument()
    expect(within(dialog).getByText(/at least 5 characters/)).toBeInTheDocument()
    expect(h.saved).toHaveLength(0)
  })

  it('rejects markup in the reason and fractional scores', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByRole('button', { name: 'Set your own score for Relevant skills' }))
    const dialog = await screen.findByRole('dialog')
    await user.clear(within(dialog).getByLabelText('Score (0 to 100)'))
    await user.type(within(dialog).getByLabelText('Score (0 to 100)'), '70.5')
    await user.type(within(dialog).getByLabelText('Why this score?'), '<b>great</b>')
    await user.click(within(dialog).getByRole('button', { name: 'Save score' }))
    expect(await within(dialog).findByText('Enter a whole number from 0 to 100')).toBeInTheDocument()
    expect(within(dialog).getByText('Must not contain < or >')).toBeInTheDocument()
  })

  it('saves a valid score with its reason and closes', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByRole('button', { name: 'Set your own score for Project relevance' }))
    const dialog = await screen.findByRole('dialog')
    await user.clear(within(dialog).getByLabelText('Score (0 to 100)'))
    await user.type(within(dialog).getByLabelText('Score (0 to 100)'), '90')
    await user.type(within(dialog).getByLabelText('Why this score?'), 'Strong portfolio site')
    await user.click(within(dialog).getByRole('button', { name: 'Save score' }))
    await waitFor(() => expect(h.saved).toEqual([['PROJECT_RELEVANCE', 90, 'Strong portfolio site']]))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('keeps the dialog open and shows the server\'s message when saving fails', async () => {
    h.fail = Object.assign(new Error('x'), { response: { status: 400, data: { message: 'Something went wrong on the server.' } } })
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByRole('button', { name: 'Set your own score for Relevant skills' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Why this score?'), 'Good enough reason')
    await user.click(within(dialog).getByRole('button', { name: 'Save score' }))
    expect(await within(dialog).findByText('Something went wrong on the server.')).toBeInTheDocument()
  })

  it('offers Reset only on a criterion that has the recruiter\'s own score', async () => {
    const user = userEvent.setup()
    const lines = [line({ manualScore: 60, manualReason: 'Thin', effectiveScore: 60 }), line({ code: 'PROJECT_RELEVANCE', label: 'Project relevance', weight: 25 })]
    setup({ scorecard: card({ lines }) })
    expect(screen.getAllByRole('button', { name: /^Reset/ })).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Reset Relevant skills to the automatic score' }))
    await waitFor(() => expect(h.cleared).toEqual(['RELEVANT_SKILLS']))
  })

  it('has no edit buttons when read-only', () => {
    setup({ readOnly: true })
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
