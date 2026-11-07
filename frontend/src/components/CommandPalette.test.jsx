import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { Briefcase, User } from 'lucide-react'
import { describe, expect, it, vi } from 'vitest'
import CommandPalette from './CommandPalette'

const items = [
  { label: 'Dashboard', to: '/student', icon: User, group: 'Overview' },
  { label: 'Browse Jobs', to: '/student/jobs', icon: Briefcase, group: 'Opportunities' },
  { label: 'My Applications', to: '/student/applications', icon: Briefcase, group: 'Opportunities' },
]

function setup(props = {}) {
  const onClose = vi.fn()
  const onLogout = vi.fn()
  render(
    <MemoryRouter initialEntries={['/student']}>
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
    await waitFor(() => expect(screen.getByLabelText('Search pages')).toHaveFocus())
  })

  it('filters by label and by group', async () => {
    const { user } = setup()
    await user.type(screen.getByLabelText('Search pages'), 'applic')
    expect(screen.getAllByRole('option')).toHaveLength(1)
    await user.clear(screen.getByLabelText('Search pages'))
    await user.type(screen.getByLabelText('Search pages'), 'opportunities')
    expect(screen.getAllByRole('option')).toHaveLength(2)
  })

  it('shows an empty message when nothing matches', async () => {
    const { user } = setup()
    await user.type(screen.getByLabelText('Search pages'), 'zzzz')
    expect(screen.getByText('No matching pages')).toBeInTheDocument()
  })

  it('moves with the arrow keys and opens the highlighted page with Enter, then closes', async () => {
    const { user, onClose } = setup()
    await user.keyboard('{ArrowDown}')
    await user.keyboard('{Enter}')
    expect(screen.getByTestId('loc')).toHaveTextContent('/student/jobs')
    expect(onClose).toHaveBeenCalled()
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

  it('closes on Escape', async () => {
    const { user, onClose } = setup()
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
  })
})
