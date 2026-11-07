import { render, screen, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ThemeProvider, useTheme } from './ThemeContext'
import { ThemeSwitch, ThemeToggle } from '../components/ThemeToggle'

let systemDark = false
let listeners = []

beforeEach(() => {
  localStorage.clear()
  document.documentElement.classList.remove('dark')
  systemDark = false
  listeners = []
  window.matchMedia = () => ({
    get matches() { return systemDark },
    addEventListener: (_, fn) => listeners.push(fn),
    removeEventListener: (_, fn) => { listeners = listeners.filter((l) => l !== fn) },
  })
})
afterEach(() => { delete window.matchMedia })

function Probe() {
  const { theme, resolved } = useTheme()
  return <output data-testid="t">{theme}/{resolved}</output>
}
const wrap = (ui) => render(<ThemeProvider>{ui}<Probe /></ThemeProvider>)
const isDark = () => document.documentElement.classList.contains('dark')

describe('ThemeProvider', () => {
  it('defaults to following the system (light here)', () => {
    wrap(<ThemeToggle />)
    expect(screen.getByTestId('t')).toHaveTextContent('system/light')
    expect(isDark()).toBe(false)
  })

  it('follows a dark system preference and reacts when it changes', () => {
    systemDark = true
    wrap(null)
    expect(screen.getByTestId('t')).toHaveTextContent('system/dark')
    expect(isDark()).toBe(true)
    act(() => { systemDark = false; listeners.forEach((l) => l({ matches: false })) })
    expect(isDark()).toBe(false)
  })

  it('toggles to dark, adds the class, and remembers the choice', async () => {
    const user = userEvent.setup()
    wrap(<ThemeToggle />)
    await user.click(screen.getByRole('button', { name: 'Switch to dark mode' }))
    expect(isDark()).toBe(true)
    expect(localStorage.getItem('ch_theme')).toBe('dark')
    expect(screen.getByRole('button', { name: 'Switch to light mode' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Switch to light mode' }))
    expect(isDark()).toBe(false)
    expect(localStorage.getItem('ch_theme')).toBe('light')
  })

  it('restores a saved choice, which beats the system preference', () => {
    localStorage.setItem('ch_theme', 'light')
    systemDark = true
    wrap(null)
    expect(screen.getByTestId('t')).toHaveTextContent('light/light')
    expect(isDark()).toBe(false)
  })

  it('ignores a corrupted saved value', () => {
    localStorage.setItem('ch_theme', '<script>')
    wrap(null)
    expect(screen.getByTestId('t')).toHaveTextContent('system/')
  })

  it('the three-way switch sets light, dark and system explicitly', async () => {
    const user = userEvent.setup()
    wrap(<ThemeSwitch />)
    await user.click(screen.getByRole('radio', { name: 'Dark' }))
    expect(screen.getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true')
    expect(isDark()).toBe(true)
    await user.click(screen.getByRole('radio', { name: 'System' }))
    expect(localStorage.getItem('ch_theme')).toBe('system')
    expect(isDark()).toBe(false)
  })

  it('still works when storage is blocked', async () => {
    const orig = Storage.prototype.setItem
    Storage.prototype.setItem = () => { throw new Error('blocked') }
    const user = userEvent.setup()
    wrap(<ThemeToggle />)
    await user.click(screen.getByRole('button', { name: 'Switch to dark mode' }))
    expect(isDark()).toBe(true)
    Storage.prototype.setItem = orig
  })
})
