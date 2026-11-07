import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { Briefcase } from 'lucide-react'
import StatCard from './StatCard'

describe('StatCard', () => {
  it('is just a figure when it has nowhere to go', () => {
    render(<StatCard icon={Briefcase} label="Open jobs" value={7} />)
    expect(screen.getByText('Open jobs')).toBeInTheDocument()
    expect(screen.getByText('7')).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('becomes one link to the page that lists those items', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/home']}>
        <Routes>
          <Route path="/home" element={<StatCard to="/student/applications" label="Applications" value={2} hint="all time" />} />
          <Route path="/student/applications" element={<h1>Applications page</h1>} />
        </Routes>
      </MemoryRouter>,
    )
    const card = screen.getByRole('link', { name: /Applications 2 all time/ })
    expect(card).toHaveAttribute('href', '/student/applications')
    await user.click(card)
    expect(screen.getByRole('heading', { name: 'Applications page' })).toBeInTheDocument()
  })

  it('becomes a button that narrows the list on the same page', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()
    const { rerender } = render(<StatCard label="Drafts" value={3} onClick={onClick} active={false} />)
    const card = screen.getByRole('button', { name: /Drafts 3/ })
    expect(card).toHaveAttribute('aria-pressed', 'false')
    await user.click(card)
    expect(onClick).toHaveBeenCalledTimes(1)
    rerender(<StatCard label="Drafts" value={3} onClick={onClick} active />)
    expect(screen.getByRole('button', { name: /Drafts 3/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('can be used from the keyboard', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()
    render(<StatCard label="Drafts" value={3} onClick={onClick} />)
    await user.tab()
    expect(screen.getByRole('button')).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('shows non-integer and non-numeric values exactly as given', () => {
    const { rerender } = render(<StatCard label="Rate" value={8.4} />)
    expect(screen.getByText('8.4')).toBeInTheDocument()
    rerender(<StatCard label="Rate" value="n/a" />)
    expect(screen.getByText('n/a')).toBeInTheDocument()
    rerender(<StatCard label="Rate" value={1250} />)
    expect(screen.getByText('1250')).toBeInTheDocument()
  })
})
