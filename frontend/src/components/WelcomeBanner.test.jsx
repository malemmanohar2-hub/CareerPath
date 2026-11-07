import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import WelcomeBanner from './WelcomeBanner'
import { firstName, greetingFor, longDate } from '../utils/greeting'

const at = (h) => new Date(2026, 10, 6, h, 30)

describe('greetingFor', () => {
  it.each([[0, 'Good evening'], [4, 'Good evening'], [5, 'Good morning'], [11, 'Good morning'], [12, 'Good afternoon'], [16, 'Good afternoon'], [17, 'Good evening'], [23, 'Good evening']])(
    'at %i:30 says "%s"', (h, text) => expect(greetingFor(at(h))).toBe(text),
  )
})

describe('helpers', () => {
  it('takes the first name', () => {
    expect(firstName('  Ananya  Rao ')).toBe('Ananya')
    expect(firstName('')).toBe('')
    expect(firstName(undefined)).toBe('')
  })
  it('formats the date with the weekday', () => expect(longDate(at(9))).toMatch(/Friday/))
})

describe('WelcomeBanner', () => {
  it('greets by time of day and name as the page heading, with the date and the role line', () => {
    render(<WelcomeBanner name="Ananya" subtitle="Keep going." now={at(19)} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Good evening, Ananya' })).toBeInTheDocument()
    expect(screen.getByText('Keep going.')).toBeInTheDocument()
    expect(screen.getByText(/Friday/)).toBeInTheDocument()
  })

  it('greets without a name while loading', () => {
    render(<WelcomeBanner name="" now={at(8)} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Good morning' })).toBeInTheDocument()
  })

  it('can use its own title and moves the greeting to the small line', () => {
    render(<WelcomeBanner title="Placement dashboard" now={at(14)} actions={<button type="button">Do it</button>} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Placement dashboard' })).toBeInTheDocument()
    expect(screen.getByText(/Good afternoon/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Do it' })).toBeInTheDocument()
  })

  it('keeps its decorations hidden from assistive tech', () => {
    const { container } = render(<WelcomeBanner name="A" />)
    expect(container.querySelectorAll('[aria-hidden]').length).toBeGreaterThan(2)
  })
})
