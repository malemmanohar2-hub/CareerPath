import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { Briefcase, Sparkles, User } from 'lucide-react'
import { describe, expect, it, vi } from 'vitest'
import CommandPalette from './CommandPalette'

const items = [
  { label: 'Dashboard', to: '/student', icon: User, group: 'Overview' },
  { label: 'Browse Jobs', to: '/student/jobs', icon: Briefcase, group: 'Opportunities' },
  { label: 'My Applications', to: '/student/applications', icon: Briefcase, group: 'Opportunities' },
]

function setup(props = {}, path = '/student') {
  const onClose = vi.fn()
  const onLogout = vi.fn()
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="*" element={<><CommandPalette open items={items} onClose={onClose} onLogout={onLogout} {...props} /><LocationProbe /></>} />
      </Routes>
    </MemoryRouter>,
  )
  return { onClose, onLogout, user: userEvent.setup() }
}

function LocationProbe() { return <output data-testid="loc">{useLocation().pathname}</output> }

describe('CommandPalette', () => {
  it('renders nothing when closed', () => {
    render(<MemoryRouter><CommandPalette open={false} items={items} onClose={() => {}} /></MemoryRouter>)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('lists pages plus a log out command and focuses the search box', async () => {
    setup()
    expect(await screen.findByRole('dialog', { name: 'Quick navigation' })).toBeInTheDocument()
    expect(screen.getAllByRole('option')).toHaveLength(4)
    await waitFor(() => expect(screen.getByLabelText('Search')).toHaveFocus())
  })

  it('filters by label and by group', async () => {
    const { user } = setup()
    await user.type(screen.getByLabelText('Search'), 'applic')
    expect(screen.getAllByRole('option')).toHaveLength(1)
    await user.clear(screen.getByLabelText('Search'))
    await user.type(screen.getByLabelText('Search'), 'opportunities')
    expect(screen.getAllByRole('option')).toHaveLength(2)
  })

  it('matches every word in any order, and a little fuzzily', async () => {
    const { user } = setup()
    await user.type(screen.getByLabelText('Search'), 'jobs browse')
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([expect.stringContaining('Browse Jobs')])
    await user.clear(screen.getByLabelText('Search'))
    await user.type(screen.getByLabelText('Search'), 'aplcat')
    expect(screen.getByRole('option', { name: /My Applications/ })).toBeInTheDocument()
  })

  it('ranks a label that starts with the word above one that only contains it', async () => {
    const { user } = setup({ items: [
      { label: 'Saved Jobs', to: '/a', icon: Briefcase, group: 'X' },
      { label: 'Jobs board', to: '/b', icon: Briefcase, group: 'X' },
    ], onLogout: undefined })
    await user.type(screen.getByLabelText('Search'), 'jobs')
    expect(screen.getAllByRole('option')[0]).toHaveTextContent('Jobs board')
  })

  it('shows an empty message when nothing matches', async () => {
    const { user } = setup()
    await user.type(screen.getByLabelText('Search'), 'zzzz')
    expect(screen.getByText(/No results for/)).toBeInTheDocument()
    expect(screen.queryAllByRole('option')).toHaveLength(0)
  })

  it('moves with the arrow keys and opens the highlighted page with Enter, then closes', async () => {
    const { user, onClose } = setup()
    await user.keyboard('{ArrowDown}')
    await user.keyboard('{Enter}')
    expect(screen.getByTestId('loc')).toHaveTextContent('/student/jobs')
    expect(onClose).toHaveBeenCalled()
  })

  it('keeps focus in the box, points aria-activedescendant at the highlighted option and does not run past the ends', async () => {
    const { user } = setup()
    const box = screen.getByLabelText('Search')
    await user.keyboard('{ArrowUp}')
    expect(box).toHaveAttribute('aria-activedescendant', screen.getAllByRole('option')[0].id)
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}')
    const options = screen.getAllByRole('option')
    expect(options[options.length - 1]).toHaveAttribute('aria-selected', 'true')
    await user.tab()
    expect(box).toHaveFocus()
  })

  it('opens a page by clicking it', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('option', { name: /My Applications/ }))
    expect(screen.getByTestId('loc')).toHaveTextContent('/student/applications')
  })

  it('runs the logout action instead of navigating', async () => {
    const { user, onLogout } = setup()
    await user.click(screen.getByRole('option', { name: /Log out/ }))
    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('loc')).toHaveTextContent('/student')
  })

  it('closes on Escape and shows the keyboard hint row', async () => {
    const { user, onClose } = setup()
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/to move/)).toBeInTheDocument()
    expect(within(dialog).getByText(/to open/)).toBeInTheDocument()
    expect(within(dialog).getByText(/to close/)).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
  })

  it('clears the box with the clear button', async () => {
    const { user } = setup()
    await user.type(screen.getByLabelText('Search'), 'jobs')
    await user.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(screen.getByLabelText('Search')).toHaveValue('')
    expect(screen.getByLabelText('Search')).toHaveFocus()
  })
})

describe('CommandPalette groups', () => {
  const quickActions = [
    { label: 'Ask the assistant', icon: Sparkles, group: 'Quick actions', action: vi.fn(), keywords: ['help'] },
    { label: 'Practice aptitude', icon: Briefcase, group: 'Quick actions', to: '/student/practice', keywords: ['quiz'] },
  ]
  const recent = [{ to: '/student/jobs/4', label: 'Backend Engineer' }, { to: '/student', label: 'Dashboard' }]

  it('shows Recent, Quick actions and Pages while the box is empty, leaving out the page you are on', () => {
    setup({ quickActions, recent })
    const headings = screen.getAllByRole('group').map((g) => g.getAttribute('aria-labelledby')).map((id) => document.getElementById(id).textContent)
    expect(headings).toEqual(['Recent', 'Quick actions', 'Pages', 'Account'])
    const recentGroup = screen.getByRole('group', { name: 'Recent' })
    expect(within(recentGroup).getAllByRole('option')).toHaveLength(1)
    expect(within(recentGroup).getByRole('option', { name: /Backend Engineer/ })).toBeInTheDocument()
  })

  it('opens a recent record, reports it through onSelect and navigates', async () => {
    const onSelect = vi.fn()
    const { user } = setup({ quickActions, recent, onSelect })
    await user.click(screen.getByRole('option', { name: /Backend Engineer/ }))
    expect(onSelect).toHaveBeenCalledWith({ to: '/student/jobs/4', label: 'Backend Engineer' })
    expect(screen.getByTestId('loc')).toHaveTextContent('/student/jobs/4')
  })

  it('hides Recent once you type, and finds quick actions by their keywords', async () => {
    const { user } = setup({ quickActions, recent })
    await user.type(screen.getByLabelText('Search'), 'quiz')
    expect(screen.queryByRole('group', { name: 'Recent' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('option')).toHaveLength(1)
    expect(screen.getByRole('option', { name: /Practice aptitude/ })).toBeInTheDocument()
  })

  it('runs a quick action that has an action instead of navigating', async () => {
    const { user, onClose } = setup({ quickActions })
    await user.click(screen.getByRole('option', { name: /Ask the assistant/ }))
    expect(quickActions[0].action).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalled()
    expect(screen.getByTestId('loc')).toHaveTextContent('/student')
  })
})

describe('CommandPalette live results', () => {
  const jobs = (search) => ({ key: 'jobs', label: 'Jobs', icon: Briefcase, search })
  const companies = (search) => ({ key: 'companies', label: 'Companies', icon: User, search })
  const row = (id, label, sub = '', to = `/student/jobs/${id}`) => ({ id: `job-${id}`, label, sub, to })

  it('does not search for a single character', async () => {
    const search = vi.fn().mockResolvedValue([])
    const { user } = setup({ searchSources: [jobs(search)] })
    await user.type(screen.getByLabelText('Search'), 'b')
    await new Promise((r) => setTimeout(r, 350))
    expect(search).not.toHaveBeenCalled()
  })

  it('searches after the debounce, caps each group at five rows, highlights the match and opens a result', async () => {
    const many = Array.from({ length: 8 }, (_, i) => row(i + 1, `Backend Engineer ${i + 1}`, 'Nimbus Labs'))
    const search = vi.fn().mockResolvedValue(many)
    const onSelect = vi.fn()
    const { user } = setup({ searchSources: [jobs(search)], onSelect })
    await user.type(screen.getByLabelText('Search'), 'backend')
    const group = await screen.findByRole('group', { name: 'Jobs' }, { timeout: 2000 })
    await waitFor(() => expect(within(group).getAllByRole('option')).toHaveLength(5))
    expect(search).toHaveBeenCalledTimes(1)
    expect(search).toHaveBeenCalledWith('backend', expect.any(AbortSignal))
    const first = within(group).getAllByRole('option')[0]
    expect(first.querySelector('mark')).toHaveTextContent('Backend')
    await user.click(first)
    expect(onSelect).toHaveBeenCalledWith({ to: '/student/jobs/1', label: 'Backend Engineer 1' })
    expect(screen.getByTestId('loc')).toHaveTextContent('/student/jobs/1')
  })

  it('shows a loading state while a source is pending, and keeps the pages usable', async () => {
    const { user } = setup({ searchSources: [jobs(() => new Promise(() => {}))] })
    await user.type(screen.getByLabelText('Search'), 'jobs')
    expect(await screen.findByText('Searching...', { selector: '[role=status]' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Browse Jobs/ })).toBeInTheDocument()
  })

  it('shows a message for a failing source but still lists results from the others', async () => {
    const { user } = setup({ searchSources: [jobs(vi.fn().mockRejectedValue(new Error('down'))), companies(vi.fn().mockResolvedValue([row(1, 'Nimbus Labs', 'Software', '/student/companies/1')]))] })
    await user.type(screen.getByLabelText('Search'), 'nimbus')
    expect(await screen.findByText(/Could not load these results/, {}, { timeout: 2000 })).toBeInTheDocument()
    expect(await screen.findByRole('option', { name: /Nimbus Labs/ })).toBeInTheDocument()
  })

  it('explains an empty search, mentioning failures when there were some', async () => {
    const { user } = setup({ searchSources: [jobs(vi.fn().mockRejectedValue(new Error('down')))], items: [] })
    await user.type(screen.getByLabelText('Search'), 'qqqq')
    expect(await screen.findByText(/No results for/, {}, { timeout: 2000 })).toBeInTheDocument()
    expect(screen.getByText(/could not be loaded/)).toBeInTheDocument()
  })

  it('cancels the request of a search it no longer needs', async () => {
    const signals = []
    const search = vi.fn((q, signal) => { signals.push(signal); return new Promise(() => {}) })
    const { user } = setup({ searchSources: [jobs(search)] })
    await user.type(screen.getByLabelText('Search'), 'ba')
    await waitFor(() => expect(search).toHaveBeenCalledTimes(1), { timeout: 2000 })
    await user.type(screen.getByLabelText('Search'), 'ck')
    expect(signals[0].aborted).toBe(true)
  })
})
