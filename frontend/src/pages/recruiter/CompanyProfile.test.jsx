import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CompanyProfile, { validateDocumentFile } from './CompanyProfile'

const h = vi.hoisted(() => ({ me: null, updated: [], resubmitted: 0 }))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: () => {}, info: () => {} }) }))
vi.mock('../../services/recruiterService', () => ({
  recruiterService: {
    me: async () => h.me,
    updateCompany: async (body) => { h.updated.push(body); return h.me },
    updateMe: async () => h.me,
    resubmit: async () => { h.resubmitted += 1; return { ...h.me, company: { ...h.me.company, status: 'PENDING' } } },
    documentTypes: async () => ['Other', 'Company registration certificate'],
    documents: async () => [],
    uploadDocument: async () => ({}),
    deleteDocument: async () => {},
    documentBlob: async () => new Blob(),
  },
}))

const me = (status = 'PENDING', remarks = null) => ({
  id: 1, fullName: 'Ravi Kumar', email: 'hr@acme.com', phone: '9123456780', designation: 'Talent Lead', emailVerified: true,
  canPostJobs: status === 'APPROVED', onboardingSteps: [],
  company: { id: 3, name: 'Acme Corp', website: 'https://acme.com', emailDomain: 'acme.com', industry: '', sizeRange: '', headquarters: '', description: '', status, reviewRemarks: remarks },
})

describe('validateDocumentFile', () => {
  const f = (name, type, size) => ({ name, type, size })
  it('accepts pdf, png and jpeg', () => {
    expect(validateDocumentFile(f('a.pdf', 'application/pdf', 10))).toBeNull()
    expect(validateDocumentFile(f('a.PNG', 'image/png', 10))).toBeNull()
    expect(validateDocumentFile(f('a.jpeg', 'image/jpeg', 10))).toBeNull()
  })
  it('rejects other types, empty and oversized files', () => {
    expect(validateDocumentFile(f('a.exe', 'application/octet-stream', 10))).toMatch(/PDF, PNG or JPEG/)
    expect(validateDocumentFile(f('a.svg', 'image/svg+xml', 10))).toMatch(/PDF, PNG or JPEG/)
    expect(validateDocumentFile(f('a.pdf', 'application/pdf', 0))).toMatch(/empty/)
    expect(validateDocumentFile(f('a.pdf', 'application/pdf', 6 * 1024 * 1024))).toMatch(/5 MB/)
    expect(validateDocumentFile(undefined)).toBeTruthy()
  })
})

describe('CompanyProfile page', () => {
  beforeEach(() => { h.me = me(); h.updated.length = 0; h.resubmitted = 0 })

  it('shows identity fields as read-only', async () => {
    render(<CompanyProfile />)
    const name = await screen.findByLabelText('Company name')
    expect(name).toHaveAttribute('readonly')
    expect(name).toHaveValue('Acme Corp')
    expect(screen.getByLabelText('Registered email domain')).toHaveAttribute('readonly')
  })

  it('shows the saved values the moment the fields appear, so nothing typed can be overwritten later', async () => {
    render(<CompanyProfile />)
    // No waiting after the field is found: it must already hold the saved value.
    const site = await screen.findByLabelText('Website')
    expect(site).toHaveValue('https://acme.com')
    expect(screen.getByLabelText('Full name')).toHaveValue('Ravi Kumar')
    expect(screen.getByLabelText('Designation')).toHaveValue('Talent Lead')
    expect(screen.getByLabelText('Phone')).toHaveValue('9123456780')
  })

  it('keeps what the user types untouched while nothing new has been loaded', async () => {
    const user = userEvent.setup()
    render(<CompanyProfile />)
    const site = await screen.findByLabelText('Website')
    await user.clear(site)
    await user.type(site, 'https://typed.example')
    await new Promise((r) => setTimeout(r, 50))
    expect(site).toHaveValue('https://typed.example')
  })

  it('refreshes the fields with the server answer after saving', async () => {
    const user = userEvent.setup()
    render(<CompanyProfile />)
    const site = await screen.findByLabelText('Website')
    await user.clear(site)
    await user.type(site, 'https://acme.example.org')
    h.me = { ...me(), company: { ...me().company, website: 'https://normalised.example.org', industry: 'Software' } }
    await user.click(screen.getByRole('button', { name: 'Save company details' }))
    await waitFor(() => expect(screen.getByLabelText('Website')).toHaveValue('https://normalised.example.org'))
    expect(screen.getByLabelText('Industry')).toHaveValue('Software')
  })

  it('validates the website before saving', async () => {
    const user = userEvent.setup()
    render(<CompanyProfile />)
    const site = await screen.findByLabelText('Website')
    await user.clear(site)
    await user.type(site, 'javascript:alert(1)')
    await user.click(screen.getByRole('button', { name: 'Save company details' }))
    expect(await screen.findByText('Must start with http:// or https://')).toBeInTheDocument()
    expect(h.updated).toHaveLength(0)
  })

  it('saves valid company details with empty optionals as null', async () => {
    const user = userEvent.setup()
    render(<CompanyProfile />)
    const site = await screen.findByLabelText('Website')
    await user.clear(site)
    await user.type(site, 'https://acme.example.org')
    await user.type(screen.getByLabelText('Industry'), 'Software')
    await user.click(screen.getByRole('button', { name: 'Save company details' }))
    await waitFor(() => expect(h.updated).toHaveLength(1))
    expect(h.updated[0]).toEqual({ website: 'https://acme.example.org', industry: 'Software', sizeRange: null, headquarters: null, description: null })
  })

  it('shows the rejection reason and lets the recruiter resubmit', async () => {
    h.me = me('REJECTED', 'Website does not match registration documents')
    const user = userEvent.setup()
    render(<CompanyProfile />)
    expect(await screen.findByText('Website does not match registration documents')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Resubmit for review' }))
    await waitFor(() => expect(h.resubmitted).toBe(1))
  })

  it('locks editing and uploading for a suspended company', async () => {
    h.me = me('SUSPENDED', 'Misuse')
    render(<CompanyProfile />)
    expect(await screen.findByText('Company suspended', { selector: 'p' })).toBeInTheDocument()
    expect(screen.getByLabelText('Website')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Save company details' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: /Upload document/ })).not.toBeInTheDocument()
  })

  it('requires a document type before an upload can start', async () => {
    const user = userEvent.setup()
    render(<CompanyProfile />)
    await screen.findByLabelText('Company name')
    const input = screen.getByLabelText('Choose verification document')
    await user.upload(input, new File(['%PDF-1.4'], 'cert.pdf', { type: 'application/pdf' }))
    expect(await screen.findByText('Choose a document type first.')).toBeInTheDocument()
  })
})
