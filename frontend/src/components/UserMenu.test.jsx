import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import UserMenu from './UserMenu'
import { resetInstallCapture } from '../hooks/useInstallPrompt'

const user = (role) => ({ fullName: 'Asha Rao', email: 'asha@college.edu', role })

function setup(role = 'STUDENT') {
  const onLogout = vi.fn()
  render(<MemoryRouter><UserMenu user={user(role)} onLogout={onLogout} /></MemoryRouter>)
  return { onLogout, u: userEvent.setup() }
}

describe('UserMenu', () => {
  it('is closed at first and opens on click, showing the account details', async () => {
    const { u } = setup()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: /Asha Rao/ }))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    expect(screen.getByText('asha@college.edu')).toBeInTheDocument()
  })

  it.each([
    ['STUDENT', '/student/settings'],
    ['RECRUITER', '/recruiter/settings'],
    ['ADMIN', '/admin/account'],
  ])('links %s to its own settings page', async (role, path) => {
    const { u } = setup(role)
    await u.click(screen.getByRole('button', { name: /Asha Rao/ }))
    expect(screen.getByRole('menuitem', { name: 'Account settings' })).toHaveAttribute('href', path)
  })

  it('logs out and closes', async () => {
    const { u, onLogout } = setup()
    await u.click(screen.getByRole('button', { name: /Asha Rao/ }))
    await u.click(screen.getByRole('menuitem', { name: 'Log out' }))
    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('closes on Escape and on an outside click', async () => {
    const { u } = setup()
    await u.click(screen.getByRole('button', { name: /Asha Rao/ }))
    await u.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: /Asha Rao/ }))
    await u.click(document.body)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })
})

describe('UserMenu: Install app', () => {
  afterEach(() => resetInstallCapture())
  const offer = (outcome = 'accepted') => {
    const e = new Event('beforeinstallprompt', { cancelable: true })
    e.prompt = vi.fn().mockResolvedValue(undefined)
    e.userChoice = Promise.resolve({ outcome })
    return e
  }

  it('is not in the menu until the browser says the app can be installed', async () => {
    const { u } = setup()
    await u.click(screen.getByRole('button', { name: /Asha Rao/ }))
    expect(screen.queryByRole('menuitem', { name: 'Install app' })).not.toBeInTheDocument()
  })

  it('appears once beforeinstallprompt fires, shows the browser prompt on click, closes the menu, and is gone afterwards', async () => {
    const { u } = setup()
    const e = offer()
    act(() => { window.dispatchEvent(e) })
    await u.click(screen.getByRole('button', { name: /Asha Rao/ }))
    await u.click(screen.getByRole('menuitem', { name: 'Install app' }))
    expect(e.prompt).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: /Asha Rao/ }))
    expect(screen.queryByRole('menuitem', { name: 'Install app' })).not.toBeInTheDocument()
  })

  it('disappears when the app gets installed some other way', async () => {
    const { u } = setup()
    act(() => { window.dispatchEvent(offer()) })
    act(() => { window.dispatchEvent(new Event('appinstalled')) })
    await u.click(screen.getByRole('button', { name: /Asha Rao/ }))
    expect(screen.queryByRole('menuitem', { name: 'Install app' })).not.toBeInTheDocument()
  })
})

