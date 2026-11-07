import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Certificate from './Certificate'
import VerifyCertificate from './VerifyCertificate'

const h = vi.hoisted(() => ({ result: null, error: null, calls: [], toasts: [], pending: false }))
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: (m) => h.toasts.push(['ok', m]), error: (m) => h.toasts.push(['err', m]), info: () => {} }) }))
vi.mock('../../services/certificateService', () => ({
  certificateService: {
    verify: async (code) => {
      h.calls.push(code)
      if (h.pending) return new Promise(() => {})
      if (h.error) throw h.error
      return h.result
    },
  },
}))

const CODE = 'k3J9xQ2mP7vLr8Tz'
const cert = (over = {}) => ({ valid: true, studentName: 'Asha Rao', college: 'Demo Institute of Technology', department: 'Information Technology', company: 'Nimbus Labs', role: 'Backend Engineer', issuedAt: '2026-11-03T10:00:00Z', ...over })
const httpError = (status, message) => Object.assign(new Error(message), { response: { status, data: { message } } })

const renderCert = (code = CODE) => render(
  <MemoryRouter initialEntries={[`/certificate/${code}`]}>
    <Routes><Route path="/certificate/:code" element={<Certificate />} /><Route path="/verify/:code" element={<div>verify page</div>} /></Routes>
  </MemoryRouter>,
)
const renderVerify = (code = CODE) => render(
  <MemoryRouter initialEntries={[`/verify/${code}`]}>
    <Routes><Route path="/verify/:code" element={<VerifyCertificate />} /><Route path="/certificate/:code" element={<div>certificate page</div>} /></Routes>
  </MemoryRouter>,
)

beforeEach(() => { h.result = cert(); h.error = null; h.calls.length = 0; h.toasts.length = 0; h.pending = false; document.head.querySelectorAll('meta[name="robots"]').forEach((m) => m.remove()) })

describe('Certificate page', () => {
  it('shows the print-ready certificate from the public verify data only', async () => {
    renderCert()
    const sheet = await screen.findByRole('article', { name: 'Placement certificate for Asha Rao' })
    expect(h.calls).toEqual([CODE])
    expect(within(sheet).getByRole('heading', { name: 'Asha Rao' })).toBeInTheDocument()
    expect(within(sheet).getByText('Backend Engineer at Nimbus Labs')).toBeInTheDocument()
    expect(within(sheet).getByText('Information Technology, Demo Institute of Technology')).toBeInTheDocument()
    expect(within(sheet).getByText(/Nov 3, 2026|3 Nov 2026|Nov 03, 2026/)).toBeInTheDocument()
    expect(within(sheet).getByText(`${window.location.origin}/verify/${CODE}`)).toBeInTheDocument()
    expect(within(sheet).getByText(CODE)).toBeInTheDocument()
    expect(within(sheet).getByRole('img', { name: 'Verified by CampusHire seal' })).toBeInTheDocument()
  })

  it('has no dashboard chrome: no sidebar or navigation, just the page', async () => {
    renderCert()
    await screen.findByRole('article')
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  })

  it('asks search engines not to index it, and removes that again on leaving', async () => {
    const view = renderCert()
    await screen.findByRole('article')
    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
    view.unmount()
    expect(document.head.querySelector('meta[name="robots"]')).toBeNull()
  })

  it('prints with the browser dialog, from a button that is hidden when printing', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    const user = userEvent.setup()
    renderCert()
    const button = await screen.findByRole('button', { name: /Print \/ Save as PDF/ })
    expect(button.closest('.no-print')).not.toBeNull()
    await user.click(button)
    expect(print).toHaveBeenCalledTimes(1)
    print.mockRestore()
  })

  it('copies the public verification link', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined) // after setup(): user-event installs its own clipboard stub
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    renderCert()
    await user.click(await screen.findByRole('button', { name: 'Copy link' }))
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/verify/${CODE}`)
    await waitFor(() => expect(h.toasts[0][0]).toBe('ok'))
  })

  it('says so when the link cannot be copied', async () => {
    const user = userEvent.setup()
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } })
    renderCert()
    await user.click(await screen.findByRole('button', { name: 'Copy link' }))
    await waitFor(() => expect(h.toasts[0][0]).toBe('err'))
  })

  it('shows a loading state first', () => {
    h.pending = true
    renderCert()
    expect(screen.getByRole('status')).toHaveTextContent(/Loading your certificate/)
    expect(screen.queryByRole('button', { name: /Print/ })).not.toBeInTheDocument()
  })

  it.each([
    [404, /could not be verified/i, false],
    [429, /Too many lookups/, true],
    [500, /Something went wrong/, true],
  ])('shows an error state for HTTP %s, without a print button', async (status, text, canRetry) => {
    h.error = httpError(status, 'x')
    renderCert()
    expect(await screen.findByRole('heading', { name: text })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Print/ })).not.toBeInTheDocument()
    expect(!!screen.queryByRole('button', { name: 'Try again' })).toBe(canRetry)
  })

  it('does not even ask the server about a code that cannot be real', async () => {
    renderCert('x')
    expect(await screen.findByRole('heading', { name: /could not be verified/i })).toBeInTheDocument()
    expect(h.calls).toEqual([])
  })
})

describe('Verify page', () => {
  it('shows a green "Valid certificate" card with only the minimal public fields', async () => {
    renderVerify()
    expect(await screen.findByRole('heading', { name: 'Valid certificate' })).toBeInTheDocument()
    const facts = Object.fromEntries([...document.querySelectorAll('dt')].map((dt) => [dt.textContent, dt.nextSibling.textContent]))
    expect(facts).toMatchObject({
      Student: 'Asha Rao', College: 'Demo Institute of Technology', Department: 'Information Technology', Company: 'Nimbus Labs', Role: 'Backend Engineer', Code: CODE,
    })
    expect(Object.keys(facts).sort()).toEqual(['Code', 'College', 'Company', 'Department', 'Issued on', 'Role', 'Student'])
    expect(screen.getByRole('heading', { name: 'Valid certificate' }).closest('section').firstChild.className).toMatch(/emerald/)
    expect(screen.getByRole('link', { name: /View certificate/ })).toHaveAttribute('href', `/certificate/${CODE}`)
    expect(screen.queryByText(/LPA|@|\+91/)).not.toBeInTheDocument()
  })

  it('shows a red "could not be verified" state for an unknown code', async () => {
    h.error = httpError(404, 'This certificate could not be verified.')
    renderVerify()
    const heading = await screen.findByRole('heading', { name: 'This certificate could not be verified' })
    expect(heading.closest('section').className).not.toMatch(/emerald/)
    expect(heading.parentElement.className).toMatch(/red/)
    expect(screen.queryByText('Valid certificate')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })

  it('handles the rate limit (429) with a friendly message and a retry that asks again', async () => {
    h.error = httpError(429, 'Too many requests')
    const user = userEvent.setup()
    renderVerify()
    expect(await screen.findByRole('heading', { name: 'Too many lookups' })).toBeInTheDocument()
    expect(screen.getByText(/wait a minute/)).toBeInTheDocument()
    h.error = null
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Valid certificate' })).toBeInTheDocument()
    expect(h.calls).toHaveLength(2)
  })

  it('says so when the server cannot be reached', async () => {
    h.error = new Error('Network Error')
    renderVerify()
    expect(await screen.findByRole('heading', { name: /could not reach CampusHire/ })).toBeInTheDocument()
  })

  it('is noindex and shows a checking state first', async () => {
    h.pending = true
    renderVerify()
    expect(screen.getByRole('status')).toHaveTextContent(/Checking this certificate/)
    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
  })

  it('copies the verification link', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined) // after setup(): user-event installs its own clipboard stub
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    renderVerify()
    await user.click(await screen.findByRole('button', { name: /Copy link/ }))
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/verify/${CODE}`)
  })
})
