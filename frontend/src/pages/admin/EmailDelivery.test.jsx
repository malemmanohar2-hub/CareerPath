import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import EmailDelivery, { detailFor } from './EmailDelivery'

const h = vi.hoisted(() => ({ rows: [], counts: null, calls: [], retried: [], retryResult: null, retryFail: null, toasts: [], cfg: null, cfgFail: false, tests: [], testResult: null, testFail: null }))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: (m) => h.toasts.push(['ok', m]), error: (m) => h.toasts.push(['err', m]), info: (m) => h.toasts.push(['info', m]) }) }))
vi.mock('../../services/adminService', () => ({
  adminService: {
    mailConfig: async () => { if (h.cfgFail) throw new Error('nope'); return h.cfg },
    sendTestEmail: async (to) => { h.tests.push(to); if (h.testFail) throw h.testFail; return h.testResult },
  },
}))
vi.mock('../../services/offerService', () => ({
  emailAdminService: {
    list: async (p) => { h.calls.push(p); return { items: h.rows, page: 0, size: 20, totalElements: h.rows.length, totalPages: 1 } },
    summary: async () => ({ counts: h.counts, total: Object.values(h.counts).reduce((a, b) => a + b, 0) }),
    retry: async (id) => { if (h.retryFail) throw h.retryFail; h.retried.push(id); return h.retryResult || { id, status: 'SENT' } },
  },
}))

const mail = (over = {}) => ({ id: 1, toAddress: 'asha@college.edu', template: 'APPLICATION_SHORTLISTED', subject: 'You were shortlisted', status: 'SENT', attempts: 1,
  lastError: null, nextRetryAt: null, sentAt: new Date().toISOString(), createdAt: new Date().toISOString(), canRetry: false, ...over })
const cfgFor = (over = {}) => ({ mode: 'SMTP', host: 'smtp.gmail.com', port: 587, username: 'ma***@gmail.com', passwordSet: true, passwordLooksValid: true,
  from: 'CampusHire <no-reply@campushire.local>', ready: true, hint: 'Mail is configured and ready to send.', ...over })
const min = (n) => new Date(Date.now() + n * 60000).toISOString()

describe('detailFor', () => {
  const now = new Date('2026-11-02T12:00:00Z').getTime()
  it('explains a delivered email', () => expect(detailFor(mail({ sentAt: new Date(now - 5 * 60000).toISOString() }), now)).toBe('Delivered 5 min ago'))
  it('explains development mode instead of pretending the mail was sent', () => expect(detailFor(mail({ lastError: 'DEV_CONSOLE: printed to log, not delivered' }), now)).toMatch(/Development mode/))
  it('says when the next try is', () => expect(detailFor(mail({ status: 'FAILED', lastError: 'Connection refused', nextRetryAt: new Date(now + 15 * 60000).toISOString() }), now)).toBe('Connection refused. Next try in 15 min.'))
  it('says when a retry is already due', () => expect(detailFor(mail({ status: 'FAILED', lastError: 'x', nextRetryAt: new Date(now - 1000).toISOString() }), now)).toContain('Next try is due'))
  it('says a dead email will not be retried', () => expect(detailFor(mail({ status: 'DEAD', lastError: 'Auth failed' }), now)).toBe('Auth failed. No more automatic tries.'))
  it('describes a pending email', () => expect(detailFor(mail({ status: 'PENDING' }), now)).toBe('Waiting to be sent'))
})

describe('Email delivery page', () => {
  beforeEach(() => { h.rows = [mail()]; h.counts = { SENT: 40, PENDING: 1, FAILED: 2, DEAD: 0 }; h.calls.length = 0; h.retried.length = 0; h.retryResult = null; h.retryFail = null; h.toasts.length = 0
    h.cfg = cfgFor(); h.cfgFail = false; h.tests.length = 0; h.testResult = { delivered: true, mode: 'SMTP', to: 'admin@college.edu', message: 'Delivered to admin@college.edu' }; h.testFail = null })

  it('summarises delivery with a card per outcome', async () => {
    render(<EmailDelivery />)
    expect((await screen.findAllByText('Delivered')).length).toBeGreaterThan(0)
    expect(screen.getByText('40')).toBeInTheDocument()
    expect(screen.getAllByText('Will retry').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Gave up').length).toBeGreaterThan(0)
    expect(screen.queryByText(/could not be delivered after several tries/)).not.toBeInTheDocument()
  })

  it('raises a warning when emails have been given up on', async () => {
    h.counts = { SENT: 5, PENDING: 0, FAILED: 0, DEAD: 3 }
    render(<EmailDelivery />)
    expect(await screen.findByText(/3 emails could not be delivered after several tries/)).toBeInTheDocument()
  })

  it('lists recipient, subject, template, status and tries, and never any email text', async () => {
    render(<EmailDelivery />)
    const row = await screen.findByRole('row', { name: /asha@college.edu/ })
    expect(within(row).getByText('You were shortlisted')).toBeInTheDocument()
    expect(within(row).getByText('APPLICATION_SHORTLISTED')).toBeInTheDocument()
    expect(within(row).getAllByText('Delivered').length).toBeGreaterThan(0)
  })

  it('offers "Send again" only where the server says it can work', async () => {
    h.rows = [mail({ id: 1, toAddress: 'a@x.edu', status: 'FAILED', canRetry: true, lastError: 'Timeout' }), mail({ id: 2, toAddress: 'b@x.edu', status: 'DEAD', canRetry: false, lastError: 'No text stored' })]
    render(<EmailDelivery />)
    await screen.findByText('a@x.edu')
    expect(screen.getByRole('button', { name: 'Send again to a@x.edu' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send again to b@x.edu' })).not.toBeInTheDocument()
  })

  it('sends again and reports delivery', async () => {
    h.rows = [mail({ id: 9, toAddress: 'a@x.edu', status: 'FAILED', canRetry: true })]
    const user = userEvent.setup()
    render(<EmailDelivery />)
    await user.click(await screen.findByRole('button', { name: 'Send again to a@x.edu' }))
    await waitFor(() => expect(h.retried).toEqual([9]))
    expect(h.toasts).toContainEqual(['ok', 'The email was delivered.'])
  })

  it('reports a repeat failure as information, not as an error', async () => {
    h.rows = [mail({ id: 9, toAddress: 'a@x.edu', status: 'FAILED', canRetry: true })]
    h.retryResult = { id: 9, status: 'FAILED' }
    const user = userEvent.setup()
    render(<EmailDelivery />)
    await user.click(await screen.findByRole('button', { name: 'Send again to a@x.edu' }))
    await waitFor(() => expect(h.toasts.some(([k, m]) => k === 'info' && /failed again/.test(m))).toBe(true))
  })

  it('shows the server\'s message if sending again is refused', async () => {
    h.rows = [mail({ id: 9, toAddress: 'a@x.edu', status: 'FAILED', canRetry: true })]
    h.retryFail = Object.assign(new Error('x'), { response: { status: 409, data: { message: 'This email was already delivered.' } } })
    const user = userEvent.setup()
    render(<EmailDelivery />)
    await user.click(await screen.findByRole('button', { name: 'Send again to a@x.edu' }))
    await waitFor(() => expect(h.toasts).toContainEqual(['err', 'This email was already delivered.']))
  })

  it('filters by status and searches', async () => {
    const user = userEvent.setup()
    render(<EmailDelivery />)
    await screen.findByText('asha@college.edu')
    await user.selectOptions(screen.getByLabelText('Status'), 'DEAD')
    await waitFor(() => expect(h.calls.at(-1)).toMatchObject({ status: 'DEAD', page: 0 }))
    await user.type(screen.getByRole('searchbox'), 'asha')
    await waitFor(() => expect(h.calls.at(-1)).toMatchObject({ q: 'asha' }))
  })

  it('explains why verification emails cannot be re-sent', async () => {
    render(<EmailDelivery />)
    expect(await screen.findByText(/never kept, so they cannot be re-sent/)).toBeInTheDocument()
  })
})

describe('Delivery status panel', () => {
  beforeEach(() => {
    h.rows = []; h.counts = { SENT: 1, PENDING: 0, FAILED: 0, DEAD: 0 }; h.calls.length = 0; h.cfgFail = false; h.tests.length = 0; h.testFail = null
    h.cfg = cfgFor(); h.testResult = { delivered: true, mode: 'SMTP', to: 'admin@college.edu', message: 'Delivered to admin@college.edu' }
  })
  const panel = async () => within(await screen.findByRole('region', { name: 'Delivery status' }))

  it('shows live SMTP with host, masked username and a valid app password', async () => {
    render(<EmailDelivery />)
    const p = await panel()
    expect(await p.findByText('SMTP live')).toBeInTheDocument()
    expect(p.getByText('smtp.gmail.com:587')).toBeInTheDocument()
    expect(p.getByText('ma***@gmail.com')).toBeInTheDocument()
    expect(p.getByText('Looks valid')).toBeInTheDocument()
    expect(p.getByText('Mail is configured and ready to send.')).toBeInTheDocument()
  })

  it('shows dev mode and flags a missing or malformed app password', async () => {
    h.cfg = cfgFor({ mode: 'DEV_CONSOLE', ready: false, passwordSet: true, passwordLooksValid: false, hint: 'Dev mode is on: emails are printed in the backend log, not delivered.' })
    render(<EmailDelivery />)
    const p = await panel()
    expect(await p.findByText('Dev mode')).toBeInTheDocument()
    expect(p.getByText('Needs attention')).toBeInTheDocument()
    expect(p.getByText(/printed in the backend log/)).toBeInTheDocument()
  })

  it('says "Not set" when there is no password', async () => {
    h.cfg = cfgFor({ passwordSet: false, passwordLooksValid: false, ready: false })
    render(<EmailDelivery />)
    expect(await (await panel()).findByText('Not set')).toBeInTheDocument()
  })

  it('sends a test email to your own address when the box is blank and reports delivery', async () => {
    const user = userEvent.setup()
    render(<EmailDelivery />)
    const p = await panel()
    await user.click(await p.findByRole('button', { name: /Send test email/ }))
    await waitFor(() => expect(h.tests).toEqual(['']))
    expect(await p.findByText('Delivered to admin@college.edu')).toBeInTheDocument()
  })

  it('sends to a chosen recipient and shows the failure reason inline', async () => {
    h.testResult = { delivered: false, mode: 'SMTP', to: 'x@y.com', message: 'Authentication failed. Check the app password' }
    const user = userEvent.setup()
    render(<EmailDelivery />)
    const p = await panel()
    await user.type(await p.findByLabelText(/Send test email to/), ' x@y.com ')
    await user.click(p.getByRole('button', { name: /Send test email/ }))
    await waitFor(() => expect(h.tests).toEqual(['x@y.com']))
    expect(await p.findByText('Not delivered')).toBeInTheDocument()
    expect(p.getByText('Authentication failed. Check the app password')).toBeInTheDocument()
  })

  it('shows the server error when the test request itself fails', async () => {
    h.testFail = Object.assign(new Error('x'), { response: { status: 400, data: { message: 'Enter a valid email address.' } } })
    const user = userEvent.setup()
    render(<EmailDelivery />)
    const p = await panel()
    await user.click(await p.findByRole('button', { name: /Send test email/ }))
    expect(await p.findByText('Enter a valid email address.')).toBeInTheDocument()
  })

  it('degrades to a retryable message when the settings cannot be read, leaving the rest of the page alone', async () => {
    h.cfgFail = true
    render(<EmailDelivery />)
    const p = await panel()
    expect(await p.findByText(/Could not read the mail settings/)).toBeInTheDocument()
    expect(p.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Email delivery' })).toBeInTheDocument()
  })
})
