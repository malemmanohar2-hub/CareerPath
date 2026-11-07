import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SiteBanner from './SiteBanner'
import { resetPublicSettings } from '../hooks/usePublicSettings'

const h = vi.hoisted(() => ({ settings: {}, fail: false, calls: 0 }))
vi.mock('../services/phase9Service', () => ({
  settingsService: { publicSettings: async () => { h.calls += 1; if (h.fail) throw new Error('offline'); return h.settings } },
}))

describe('SiteBanner', () => {
  beforeEach(() => { resetPublicSettings(); h.settings = {}; h.fail = false; h.calls = 0 })

  it('shows the banner text in a status region', async () => {
    h.settings = { banner: 'Registration closes on Friday.' }
    render(<SiteBanner />)
    expect(await screen.findByRole('status')).toHaveTextContent('Registration closes on Friday.')
  })

  it('shows markup as plain text and never as HTML', async () => {
    h.settings = { banner: '<img src=x onerror=alert(1)> <b>bold</b>' }
    const { container } = render(<SiteBanner />)
    const bar = await screen.findByRole('status')
    expect(bar).toHaveTextContent('<img src=x onerror=alert(1)> <b>bold</b>')
    expect(container.querySelector('img, b')).toBeNull()
  })

  it.each([[''], ['   '], [null], [undefined]])('renders nothing for an empty banner (%j)', async (banner) => {
    h.settings = { banner }
    const { container } = render(<SiteBanner />)
    await waitFor(() => expect(h.calls).toBe(1))
    await Promise.resolve()
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing when the request fails', async () => {
    h.fail = true
    const { container } = render(<SiteBanner />)
    await waitFor(() => expect(h.calls).toBe(1))
    await Promise.resolve()
    expect(container).toBeEmptyDOMElement()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
