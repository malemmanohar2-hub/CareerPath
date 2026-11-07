import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import AchievementsPanel, { days, streakMessage } from './AchievementsPanel'

const NOW = new Date(2026, 10, 10, 15, 0)
const s = (d, percent = 50, topics = ['Quantitative Aptitude']) => ({ at: new Date(2026, 10, d, 12).toISOString(), percent, topics })
const renderPanel = (props) => render(<MemoryRouter><AchievementsPanel now={NOW} {...props} /></MemoryRouter>)

describe('days / streakMessage', () => {
  it('pluralises', () => {
    expect([days(0), days(1), days(2)]).toEqual(['0 days', '1 day', '2 days'])
  })
  it('tells you what to do next', () => {
    expect(streakMessage({ current: 0, best: 0, practicedToday: false })).toMatch(/start your streak/)
    expect(streakMessage({ current: 0, best: 4, practicedToday: false })).toMatch(/ended/)
    expect(streakMessage({ current: 2, best: 2, practicedToday: false })).toMatch(/keep your streak alive/)
    expect(streakMessage({ current: 2, best: 2, practicedToday: true })).toMatch(/tomorrow/)
    expect(streakMessage({ current: 7, best: 7, practicedToday: true })).toMatch(/week/)
  })
})

describe('AchievementsPanel (full)', () => {
  it('shows an empty state with every badge locked and a how-to hint', () => {
    renderPanel({ sessions: [] })
    expect(screen.getByRole('heading', { name: 'Streak and badges' })).toBeInTheDocument()
    const badges = within(screen.getByRole('list', { name: 'Badges' })).getAllByRole('listitem')
    expect(badges).toHaveLength(7)
    for (const b of badges) expect(b).toHaveAccessibleName(/locked/)
    expect(screen.getByText('Finish your first practice session.')).toBeInTheDocument()
    expect(screen.getByText(/0 of 7 earned/)).toBeInTheDocument()
    expect(screen.getByText('Practise today to start your streak.')).toBeInTheDocument()
  })

  it('shows current and best streak, earned badges with their date, and keeps the rest locked', () => {
    renderPanel({ sessions: [s(8, 85), s(9, 100), s(10, 40)] })
    expect(screen.getByText('Current streak').nextSibling).toHaveTextContent('3 days')
    expect(screen.getByText('Best streak').nextSibling).toHaveTextContent('3 days')
    const badges = screen.getByRole('list', { name: 'Badges' })
    for (const name of ['First practice', 'Sharp mind', 'Perfect score', '3-day streak']) {
      expect(within(badges).getByRole('listitem', { name: new RegExp(`^${name}, earned`) })).toBeInTheDocument()
    }
    for (const name of ['Five sessions', 'All-rounder', '7-day streak']) {
      expect(within(badges).getByRole('listitem', { name: new RegExp(`^${name}, locked`) })).toBeInTheDocument()
    }
    expect(screen.getByText(/4 of 7 earned/)).toBeInTheDocument()
  })

  it('shows 0 days when the streak ended but remembers the best', () => {
    renderPanel({ sessions: [s(1), s(2), s(3), s(4)] })
    expect(screen.getByText('Current streak').nextSibling).toHaveTextContent('0 days')
    expect(screen.getByText('Best streak').nextSibling).toHaveTextContent('4 days')
  })
})

describe('AchievementsPanel (compact)', () => {
  it('is a single link to practice with the streak and the badge count', () => {
    renderPanel({ sessions: [s(9, 90), s(10, 50)], compact: true })
    const link = screen.getByRole('link', { name: /Practice streak 2 days, 2 of 7 badges earned/ })
    expect(link).toHaveAttribute('href', '/student/practice')
    expect(within(link).getByText('2 days streak')).toBeInTheDocument()
    expect(within(link).getByText('2/7')).toBeInTheDocument()
  })

  it('invites a first session when there is none', () => {
    renderPanel({ sessions: [], compact: true })
    expect(screen.getByText('No streak yet')).toBeInTheDocument()
    expect(screen.getByRole('link')).toHaveAccessibleName(/0 of 7 badges earned/)
  })
})
