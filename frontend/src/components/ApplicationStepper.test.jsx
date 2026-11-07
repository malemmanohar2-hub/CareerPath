import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ApplicationStepper, { stageOf } from './ApplicationStepper'

const h = (...statuses) => statuses.map((s) => ({ toStatus: s }))

describe('stageOf', () => {
  it.each([
    ['APPLIED', 0], ['UNDER_REVIEW', 0], ['SHORTLISTED', 1], ['ASSESSMENT', 2], ['TECHNICAL_INTERVIEW', 2],
    ['HR_INTERVIEW', 2], ['SELECTED', 3], ['OFFER_ACCEPTED', 3], ['OFFER_DECLINED', 3], ['REJECTED', -1], ['WITHDRAWN', -1],
  ])('maps %s to stage %i', (status, stage) => expect(stageOf(status)).toBe(stage))
})

describe('ApplicationStepper', () => {
  const stages = () => within(screen.getByRole('list', { name: 'Hiring stages' })).getAllByRole('listitem')

  it('shows four stages', () => {
    render(<ApplicationStepper status="APPLIED" history={h('APPLIED')} />)
    expect(stages()).toHaveLength(4)
    ;['Applied', 'Shortlisted', 'Interview', 'Selected'].forEach((l) => expect(screen.getByText(l)).toBeInTheDocument())
  })

  it('marks earlier stages as done (a check) and the current one by number', () => {
    const { container } = render(<ApplicationStepper status="TECHNICAL_INTERVIEW" history={h('APPLIED', 'SHORTLISTED', 'TECHNICAL_INTERVIEW')} />)
    // two completed stages render a check icon each; the current stage keeps its number
    expect(container.querySelectorAll('svg.lucide-check')).toHaveLength(2)
    expect(screen.getByText('3')).toBeInTheDocument()
  })

  it('completes every stage once selected', () => {
    const { container } = render(<ApplicationStepper status="SELECTED" history={h('APPLIED', 'SHORTLISTED', 'HR_INTERVIEW', 'SELECTED')} />)
    expect(container.querySelectorAll('svg.lucide-check')).toHaveLength(4)
  })

  it('for a rejection keeps the reached stage and marks the next one as the end', () => {
    const { container } = render(<ApplicationStepper status="REJECTED" history={h('APPLIED', 'SHORTLISTED', 'REJECTED')} />)
    expect(container.querySelectorAll('svg.lucide-x')).toHaveLength(1)
    expect(container.querySelectorAll('svg.lucide-check')).toHaveLength(1) // only "Applied" was passed
  })

  it('a rejection straight after applying ends at the second stage', () => {
    const { container } = render(<ApplicationStepper status="REJECTED" history={h('APPLIED', 'REJECTED')} />)
    expect(container.querySelectorAll('svg.lucide-x')).toHaveLength(1)
    expect(container.querySelectorAll('svg.lucide-check')).toHaveLength(0)
  })
})
