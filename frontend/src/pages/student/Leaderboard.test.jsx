import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Leaderboard from './Leaderboard'

const h = vi.hoisted(() => ({ gets: [], board: null, boardError: null, sets: [], setError: null, gate: null, toasts: [], optedIn: false }))

vi.mock('../../context/ToastContext', () => ({
  useToast: () => ({ success: (m) => h.toasts.push(['ok', m]), error: (m) => h.toasts.push(['err', m]), info: () => {} }),
}))
vi.mock('../../services/leaderboardService', () => ({
  leaderboardService: {
    get: async (p) => {
      h.gets.push(p)
      if (h.boardError) throw h.boardError
      return typeof h.board === 'function' ? h.board(p) : h.board
    },
    setOptIn: async (v) => {
      h.sets.push(v)
      if (h.gate) await h.gate
      if (h.setError) throw h.setError
      h.optedIn = v
      return { optIn: v }
    },
  },
}))

const apiError = (status, message) => Object.assign(new Error(message), { response: { status, data: { message } } })
const row = (rank, displayName, points, over = {}) => ({ rank, displayName, department: 'Information Technology', points, badges: [], isYou: false, ...over })
const view = (over = {}) => ({
  scope: 'college', period: 'week', optedIn: false, you: null, generatedAt: '2026-11-08T10:00:00Z',
  top: [row(1, 'Ananya I.', 240, { badges: ['INTERVIEW_ACE'] }), row(2, 'Vikram R.', 180), row(3, 'Zoya K.', 120), row(4, 'Dev P.', 90), row(5, 'Mira N.', 60)],
  ...over,
})
const joinedView = (over = {}) => view({
  optedIn: true, you: { rank: 4, points: 90, outOf: 5, breakdown: { interviews: 60, exams: 30, profile: 0 } },
  top: [row(1, 'Ananya I.', 240), row(2, 'Vikram R.', 180), row(3, 'Zoya K.', 120), row(4, 'Dev P.', 90, { isYou: true }), row(5, 'Mira N.', 60)], ...over,
})
const renderPage = () => render(<MemoryRouter><Leaderboard /></MemoryRouter>)
const switchEl = () => screen.getByRole('switch', { name: 'Show me on the leaderboard' })

beforeEach(() => {
  h.gets.length = 0; h.board = view(); h.boardError = null; h.sets.length = 0; h.setError = null; h.gate = null; h.toasts.length = 0; h.optedIn = false
})

describe('Leaderboard: the top list', () => {
  it('shows a skeleton, then a podium with icons and words, and the rest as a ranked list', async () => {
    renderPage()
    expect(screen.getByRole('status', { name: 'Loading the leaderboard' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Leaderboard', level: 1 })).toBeInTheDocument()
    const podium = await screen.findByRole('region', { name: 'Podium: top three' })
    const places = within(podium).getAllByRole('listitem', { name: /place/ })
    expect(places.map((p) => p.getAttribute('aria-label'))).toEqual(['2nd place, silver', '1st place, gold', '3rd place, bronze'])
    expect(within(places[1]).getByText('1st · Gold')).toBeInTheDocument()
    expect(within(places[1]).getByText('Ananya I.')).toBeInTheDocument()
    expect(within(places[1]).getByText('240 points')).toBeInTheDocument()
    expect(within(places[1]).getByText('Interview ace')).toBeInTheDocument()
    expect(within(places[0]).getByText('Vikram R.')).toBeInTheDocument()
    expect(within(places[2]).getByText('Zoya K.')).toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'Ranked students' })
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringContaining('Dev P.'), expect.stringContaining('Mira N.')])
    expect(within(list).getByLabelText('Rank 4')).toBeInTheDocument()
    expect(h.gets).toEqual([{ scope: 'college', period: 'week' }])
  })

  it('shares a medal between tied students', async () => {
    h.board = view({ top: [row(1, 'Ananya I.', 100), row(1, 'Vikram R.', 100), row(3, 'Zoya K.', 50)] })
    renderPage()
    const podium = await screen.findByRole('region', { name: 'Podium: top three' })
    const places = within(podium).getAllByRole('listitem', { name: /place/ })
    expect(places.map((p) => p.getAttribute('aria-label'))).toEqual(['1st place, gold', '3rd place, bronze'])
    expect(within(places[0]).getByText('Ananya I.')).toBeInTheDocument()
    expect(within(places[0]).getByText('Vikram R.')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Ranked students' })).not.toBeInTheDocument()
  })

  it('highlights your own row and marks it "You"', async () => {
    h.board = joinedView()
    renderPage()
    const list = await screen.findByRole('list', { name: 'Ranked students' })
    const mine = within(list).getAllByRole('listitem')[0]
    expect(mine).toHaveAttribute('aria-current', 'true')
    expect(within(mine).getByText('You')).toBeInTheDocument()
    expect(within(list).getAllByRole('listitem')[1]).not.toHaveAttribute('aria-current')
  })

  it('marks you on the podium too', async () => {
    h.board = joinedView({ you: { rank: 1, points: 240, outOf: 5, breakdown: { interviews: 240, exams: 0, profile: 0 } },
      top: [row(1, 'Ananya I.', 240, { isYou: true }), row(2, 'Vikram R.', 180), row(3, 'Zoya K.', 120)] })
    renderPage()
    const podium = await screen.findByRole('region', { name: 'Podium: top three' })
    expect(within(within(podium).getByRole('listitem', { name: '1st place, gold' })).getByText('You')).toBeInTheDocument()
  })

  it('says so when nobody is on the board yet', async () => {
    h.board = view({ top: [] })
    renderPage()
    expect(await screen.findByText("No one is on this week's board yet")).toBeInTheDocument()
    expect(screen.getByText(/nobody has joined and earned points here so far/)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Podium: top three' })).not.toBeInTheDocument()
  })

  it('shows only first name + initial, department and points, never anything else', async () => {
    h.board = view({ top: [{ ...row(1, 'Ananya I.', 240), email: 'a@college.edu', rollNumber: 'R-77', id: 991 }] })
    renderPage()
    await screen.findByRole('region', { name: 'Podium: top three' })
    expect(document.body.textContent).not.toMatch(/college\.edu|R-77|991/)
  })
})

describe('Leaderboard: privacy and joining', () => {
  it('is off by default, explains what others see and keeps the top list visible', async () => {
    renderPage()
    await screen.findByRole('region', { name: 'Podium: top three' })
    expect(switchEl()).toHaveAttribute('aria-checked', 'false')
    const panel = screen.getByRole('region', { name: 'Your privacy' })
    expect(within(panel).getByText(/You are not on the leaderboard/)).toBeInTheDocument()
    expect(within(panel).getByText('Others will see')).toBeInTheDocument()
    expect(within(panel).getByText('Ananya I.')).toBeInTheDocument() // the example
    expect(within(panel).getByText(/first letter of your last name/)).toBeInTheDocument()
    expect(within(panel).getByText('Never shown')).toBeInTheDocument()
    expect(within(panel).getByText(/email, phone number or roll number/)).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Join to see where you stand' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Your standing' })).not.toBeInTheDocument()
    expect(h.sets).toHaveLength(0) // nothing is ever switched on for the student
  })

  it('joins from the switch, shows the new state at once and then the standing', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('region', { name: 'Podium: top three' })
    h.board = joinedView()
    await user.click(switchEl())
    expect(h.sets).toEqual([true])
    await waitFor(() => expect(switchEl()).toHaveAttribute('aria-checked', 'true'))
    expect(h.toasts).toContainEqual(['ok', 'You are on the leaderboard.'])
    const standing = await screen.findByRole('region', { name: 'Your standing' })
    expect(within(standing).getByText(/4th/)).toBeInTheDocument()
    expect(within(standing).getByText('of 5')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Join to see where you stand' })).not.toBeInTheDocument()
    expect(screen.getByText(/You are on the leaderboard\. Other students/)).toBeInTheDocument()
  })

  it('joins from the call to action too', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('region', { name: 'Join to see where you stand' })
    h.board = joinedView()
    await user.click(screen.getByRole('button', { name: 'Join the leaderboard' }))
    expect(h.sets).toEqual([true])
    expect(await screen.findByRole('region', { name: 'Your standing' })).toBeInTheDocument()
  })

  it('leaves at any time and the standing goes away at once', async () => {
    const user = userEvent.setup()
    h.board = joinedView()
    renderPage()
    await screen.findByRole('region', { name: 'Your standing' })
    expect(switchEl()).toHaveAttribute('aria-checked', 'true')
    h.board = view()
    await user.click(switchEl())
    expect(h.sets).toEqual([false])
    expect(h.toasts).toContainEqual(['ok', 'You left the leaderboard.'])
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Your standing' })).not.toBeInTheDocument())
    expect(switchEl()).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('region', { name: 'Join to see where you stand' })).toBeInTheDocument()
  })

  it('keeps the switch where it was and says why when saving fails', async () => {
    const user = userEvent.setup()
    h.setError = apiError(500, 'Could not save.')
    renderPage()
    await screen.findByRole('region', { name: 'Podium: top three' })
    await user.click(switchEl())
    expect(await screen.findByText('Could not save.')).toBeInTheDocument()
    expect(h.toasts).toContainEqual(['err', 'Could not save.'])
    expect(switchEl()).toHaveAttribute('aria-checked', 'false')
    expect(switchEl()).toBeEnabled()
  })

  it('disables the switch while saving', async () => {
    const user = userEvent.setup()
    let release
    h.gate = new Promise((r) => { release = r })
    renderPage()
    await screen.findByRole('region', { name: 'Podium: top three' })
    await user.click(switchEl())
    expect(switchEl()).toBeDisabled()
    release()
    await waitFor(() => expect(switchEl()).toBeEnabled())
  })

  it('welcomes someone who joined but has no points yet', async () => {
    h.board = joinedView({ you: { rank: null, points: 0, outOf: 5, breakdown: { interviews: 0, exams: 0, profile: 0 } } })
    renderPage()
    const standing = await screen.findByRole('region', { name: 'Your standing' })
    expect(within(standing).getByText('No points here yet')).toBeInTheDocument()
    expect(within(standing).getByRole('link', { name: 'Start a mock interview' })).toHaveAttribute('href', '/student/mock-interview')
  })

  it('breaks the points down, with profile points only on the all-time board', async () => {
    const user = userEvent.setup()
    h.board = (p) => joinedView({ period: p.period, you: { rank: 4, points: 110, outOf: 5, breakdown: { interviews: 60, exams: 30, profile: 20 } } })
    renderPage()
    const standing = await screen.findByRole('region', { name: 'Your standing' })
    const items = () => within(within(standing).getByRole('list', { name: 'Where your points come from' })).getAllByRole('listitem').map((li) => li.textContent)
    expect(items()).toEqual([expect.stringContaining('Mock interviews60 points'), expect.stringContaining('Employer exams30 points')])
    await user.click(screen.getByRole('radio', { name: 'All time' }))
    await waitFor(() => expect(items()).toHaveLength(3))
    expect(items()[2]).toContain('Profile20 points')
  })
})

describe('Leaderboard: scope and period', () => {
  it('offers accessible radio groups with the defaults selected', async () => {
    renderPage()
    await screen.findByRole('region', { name: 'Podium: top three' })
    const scope = screen.getByRole('radiogroup', { name: 'Show students from' })
    const period = screen.getByRole('radiogroup', { name: 'Time period' })
    expect(within(scope).getByRole('radio', { name: 'My college' })).toHaveAttribute('aria-checked', 'true')
    expect(within(scope).getByRole('radio', { name: 'My department' })).toHaveAttribute('aria-checked', 'false')
    expect(within(period).getByRole('radio', { name: 'This week' })).toHaveAttribute('aria-checked', 'true')
    expect(within(period).getByRole('radio', { name: 'All time' })).toHaveAttribute('aria-checked', 'false')
  })

  it('refetches when the scope or the period changes', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('region', { name: 'Podium: top three' })
    await user.click(screen.getByRole('radio', { name: 'My department' }))
    await waitFor(() => expect(h.gets.at(-1)).toEqual({ scope: 'department', period: 'week' }))
    await user.click(screen.getByRole('radio', { name: 'All time' }))
    await waitFor(() => expect(h.gets.at(-1)).toEqual({ scope: 'department', period: 'all' }))
    expect(screen.getByRole('radio', { name: 'My department' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'All time' })).toHaveAttribute('aria-checked', 'true')
  })

  it('moves with the arrow keys like a real radio group, with one tab stop', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('region', { name: 'Podium: top three' })
    const college = screen.getByRole('radio', { name: 'My college' })
    const department = screen.getByRole('radio', { name: 'My department' })
    expect(college).toHaveAttribute('tabindex', '0')
    expect(department).toHaveAttribute('tabindex', '-1')
    college.focus()
    await user.keyboard('{ArrowRight}')
    await waitFor(() => expect(department).toHaveAttribute('aria-checked', 'true'))
    expect(department).toHaveFocus()
    await user.keyboard('{ArrowRight}') // wraps
    await waitFor(() => expect(college).toHaveAttribute('aria-checked', 'true'))
    expect(college).toHaveFocus()
    await user.keyboard('{End}')
    await waitFor(() => expect(department).toHaveAttribute('aria-checked', 'true'))
    await user.keyboard('{Home}')
    await waitFor(() => expect(college).toHaveAttribute('aria-checked', 'true'))
  })
})

describe('Leaderboard: errors', () => {
  it('shows the server message with a retry', async () => {
    const user = userEvent.setup()
    h.boardError = apiError(500, 'Something went wrong on our side.')
    renderPage()
    expect(await screen.findByText('Something went wrong on our side.')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toBeInTheDocument()
    h.boardError = null
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('region', { name: 'Podium: top three' })).toBeInTheDocument()
  })

  it('explains a network failure', async () => {
    h.boardError = new Error('Network Error')
    renderPage()
    expect(await screen.findByText(/cannot reach the server/i)).toBeInTheDocument()
  })

  it('keeps the privacy panel usable even while the board cannot load', async () => {
    h.boardError = new Error('Network Error')
    renderPage()
    await screen.findByText(/cannot reach the server/i)
    expect(screen.getByRole('region', { name: 'Your privacy' })).toBeInTheDocument()
  })
})

describe('Leaderboard: how points work', () => {
  it('explains the sources and that practice does not count', async () => {
    renderPage()
    await screen.findByRole('region', { name: 'Podium: top three' })
    expect(screen.getByText('How points work')).toBeInTheDocument()
    expect(screen.getByText(/Practice sessions are private and do not count/)).toBeInTheDocument()
    expect(screen.getByText(/Not counted on the weekly board/)).toBeInTheDocument()
  })
})
