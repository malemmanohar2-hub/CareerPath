import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import BackToTop from './BackToTop'

const h = vi.hoisted(() => ({ assistant: { enabled: false, isOpen: false } }))
vi.mock('./assistant/AssistantProvider', () => ({ useAssistantPanel: () => h.assistant }))

const scrollTo = (y) => act(async () => { window.scrollY = y; window.dispatchEvent(new Event('scroll')); await new Promise((r) => requestAnimationFrame(r)) })

beforeEach(() => {
  h.assistant = { enabled: false, isOpen: false }
  window.scrollY = 0
  window.scrollTo = vi.fn()
})
afterEach(() => { window.scrollY = 0 })

describe('BackToTop', () => {
  it('stays hidden near the top and appears after about 600 px', async () => {
    render(<BackToTop />)
    expect(screen.queryByRole('button', { name: 'Back to top' })).not.toBeInTheDocument()
    await scrollTo(500)
    expect(screen.queryByRole('button', { name: 'Back to top' })).not.toBeInTheDocument()
    await scrollTo(700)
    expect(screen.getByRole('button', { name: 'Back to top' })).toBeInTheDocument()
    await scrollTo(100)
    expect(screen.queryByRole('button', { name: 'Back to top' })).not.toBeInTheDocument()
  })

  it('scrolls to the top and moves focus into the page', async () => {
    document.body.insertAdjacentHTML('beforeend', '<main id="main" tabindex="-1"></main>')
    render(<BackToTop />)
    await scrollTo(900)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Back to top' }))
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: expect.stringMatching(/smooth|auto/) })
    expect(document.getElementById('main')).toHaveFocus()
    document.getElementById('main').remove()
  })

  it('rides above the assistant launcher for students, and steps aside while the assistant is open', async () => {
    h.assistant = { enabled: true, isOpen: false }
    const { rerender } = render(<BackToTop />)
    await scrollTo(900)
    expect(screen.getByRole('button', { name: 'Back to top' }).className).toContain('bottom-[5.25rem]')
    h.assistant = { enabled: true, isOpen: true }
    rerender(<BackToTop />)
    expect(screen.queryByRole('button', { name: 'Back to top' })).not.toBeInTheDocument()
  })

  it('uses the corner itself when there is no launcher', async () => {
    render(<BackToTop />)
    await scrollTo(900)
    expect(screen.getByRole('button', { name: 'Back to top' }).className).toContain('bottom-4')
  })
})
