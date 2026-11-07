import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RecruiterVerification from './RecruiterVerification'

const h = vi.hoisted(() => ({ listCalls: [], decisions: [], rows: [], failDecision: null }))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: () => {}, info: () => {} }) }))
vi.mock('../../services/adminService', () => ({
  adminService: {
    recruiters: async (params) => { h.listCalls.push(params); return { items: h.rows, page: 0, size: 20, totalElements: h.rows.length, totalPages: 1 } },
    documents: async () => [{ id: 7, documentType: 'Company registration certificate', originalFilename: 'cert.pdf', status: 'PENDING', submittedAt: '2026-11-01T10:00:00Z' }],
    documentBlob: async () => new Blob(['x'], { type: 'application/pdf' }),
    decideRecruiter: async (id, body) => { if (h.failDecision) throw h.failDecision; h.decisions.push([id, body]) },
  },
}))

const row = (over = {}) => ({
  recruiterId: 11, userId: 5, fullName: 'Ravi Kumar', email: 'hr@acme.com', phone: '9123456780', designation: 'Talent Lead',
  companyId: 3, companyName: 'Acme Corp', companyWebsite: 'https://www.acme.com', companyEmailDomain: 'acme.com',
  companyStatus: 'PENDING', accountStatus: 'ACTIVE', emailVerified: true, registeredAt: '2026-11-01T09:00:00Z', ...over,
})

describe('RecruiterVerification page', () => {
  beforeEach(() => { h.listCalls.length = 0; h.decisions.length = 0; h.failDecision = null; h.rows = [row()] })

  it('loads the pending queue by default', async () => {
    render(<RecruiterVerification />)
    expect(await screen.findByText('Acme Corp')).toBeInTheDocument()
    expect(h.listCalls[0]).toMatchObject({ status: 'PENDING', page: 0 })
  })

  it('shows an empty state when nothing is pending', async () => {
    h.rows = []
    render(<RecruiterVerification />)
    expect(await screen.findByText('Nothing waiting for review')).toBeInTheDocument()
  })

  it('switches status tabs and re-queries with the chosen status', async () => {
    const user = userEvent.setup()
    render(<RecruiterVerification />)
    await screen.findByText('Acme Corp')
    await user.click(screen.getByRole('tab', { name: 'Approved' }))
    await waitFor(() => expect(h.listCalls.at(-1)).toMatchObject({ status: 'APPROVED', page: 0 }))
  })

  it('shows company, documents and a matching-domain hint in the review panel', async () => {
    const user = userEvent.setup()
    render(<RecruiterVerification />)
    await user.click(await screen.findByRole('button', { name: 'Review Acme Corp' }))
    const dialog = await screen.findByRole('dialog', { name: 'Review Acme Corp' })
    expect(within(dialog).getByText('The e-mail domain matches the company website.')).toBeInTheDocument()
    expect(await within(dialog).findByText('Company registration certificate')).toBeInTheDocument()
  })

  it('warns when the email domain does not match the website', async () => {
    h.rows = [row({ companyWebsite: 'https://totally-different.net' })]
    const user = userEvent.setup()
    render(<RecruiterVerification />)
    await user.click(await screen.findByRole('button', { name: 'Review Acme Corp' }))
    expect(await screen.findByText(/does not obviously match/)).toBeInTheDocument()
  })

  it('approves without needing a reason', async () => {
    const user = userEvent.setup()
    render(<RecruiterVerification />)
    await user.click(await screen.findByRole('button', { name: 'Review Acme Corp' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(h.decisions).toHaveLength(1))
    expect(h.decisions[0][0]).toBe(11)
    expect(h.decisions[0][1]).toMatchObject({ decision: 'APPROVE' })
  })

  it('refuses to reject without a reason, then rejects with one', async () => {
    const user = userEvent.setup()
    render(<RecruiterVerification />)
    await user.click(await screen.findByRole('button', { name: 'Review Acme Corp' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }))
    await user.click(within(dialog).getByRole('button', { name: /Confirm reject/ }))
    expect(await within(dialog).findByText(/Please enter a reason/)).toBeInTheDocument()
    expect(h.decisions).toHaveLength(0)

    await user.type(within(dialog).getByLabelText(/Reason for/), 'Website does not match documents')
    await user.click(within(dialog).getByRole('button', { name: /Confirm reject/ }))
    await waitFor(() => expect(h.decisions).toHaveLength(1))
    expect(h.decisions[0][1]).toEqual({ decision: 'REJECT', remarks: 'Website does not match documents' })
  })

  it('rejects html in the reason client-side', async () => {
    const user = userEvent.setup()
    render(<RecruiterVerification />)
    await user.click(await screen.findByRole('button', { name: 'Review Acme Corp' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }))
    await user.type(within(dialog).getByLabelText(/Reason for/), '<script>x</script>')
    await user.click(within(dialog).getByRole('button', { name: /Confirm reject/ }))
    expect(await within(dialog).findByText(/Must not contain/)).toBeInTheDocument()
    expect(h.decisions).toHaveLength(0)
  })

  it('shows the server error inside the panel when the decision fails', async () => {
    h.failDecision = Object.assign(new Error('x'), { response: { status: 400, data: { message: 'No recruiter of this company has verified an email address yet.' } } })
    const user = userEvent.setup()
    render(<RecruiterVerification />)
    await user.click(await screen.findByRole('button', { name: 'Review Acme Corp' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('has verified an email address');
    expect(screen.getByRole('dialog')).toBeInTheDocument() // panel stays open
  })

  it('only offers the sensible decision for an already-approved company', async () => {
    h.rows = [row({ companyStatus: 'APPROVED' })]
    const user = userEvent.setup()
    render(<RecruiterVerification />)
    await user.click(await screen.findByRole('button', { name: 'Review Acme Corp' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Reject' })).toBeInTheDocument()
  })
})
