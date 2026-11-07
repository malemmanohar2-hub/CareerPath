import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import DocumentList from './DocumentList'

vi.mock('../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: () => {}, info: () => {} }) }))
// saveBlob clicks a real <a download>, which jsdom reports as "navigation not implemented"
const saved = vi.hoisted(() => [])
vi.mock('../utils/files', async (orig) => ({ ...(await orig()), saveBlob: (blob, name) => { saved.push(name) } }))

const docs = [
  { id: 1, documentType: 'GST / tax registration', originalFilename: 'gst.pdf', status: 'PENDING', submittedAt: '2026-11-01T10:00:00Z', reviewRemarks: null },
  { id: 2, documentType: 'Employee ID card', originalFilename: 'id.png', status: 'APPROVED', submittedAt: '2026-11-01T10:00:00Z', reviewRemarks: 'Looks fine' },
]

describe('DocumentList', () => {
  it('shows an empty message', () => {
    render(<DocumentList documents={[]} loadBlob={async () => new Blob()} />)
    expect(screen.getByText('No documents uploaded yet.')).toBeInTheDocument()
  })

  it('shows statuses and review notes', () => {
    render(<DocumentList documents={docs} loadBlob={async () => new Blob()} />)
    expect(screen.getByText('Awaiting review')).toBeInTheDocument()
    expect(screen.getByText('Accepted')).toBeInTheDocument()
    expect(screen.getByText(/Looks fine/)).toBeInTheDocument()
  })

  it('offers delete only for documents that are still pending', () => {
    render(<DocumentList documents={docs} loadBlob={async () => new Blob()} onDelete={() => {}} />)
    expect(screen.getByRole('button', { name: 'Delete gst.pdf' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete id.png' })).not.toBeInTheDocument()
  })

  it('never offers delete when no handler is given (admin view)', () => {
    render(<DocumentList documents={docs} loadBlob={async () => new Blob()} />)
    expect(screen.queryByRole('button', { name: /Delete/ })).not.toBeInTheDocument()
  })

  it('previews a PDF in an iframe and an image in an img, fetched as inline blobs', async () => {
    const seen = []
    const loadBlob = async (id, inline) => { seen.push([id, inline]); return new Blob(['x'], { type: id === 1 ? 'application/pdf' : 'image/png' }) }
    const user = userEvent.setup()
    render(<DocumentList documents={docs} loadBlob={loadBlob} />)

    await user.click(screen.getByRole('button', { name: 'Preview gst.pdf' }))
    expect(await screen.findByTitle('Document preview')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Preview id.png' }))
    expect(await screen.findByAltText('Document preview')).toBeInTheDocument()
    expect(seen).toEqual([[1, true], [2, true]])
  })

  it('downloads with inline=false', async () => {
    const seen = []
    const loadBlob = async (id, inline) => { seen.push([id, inline]); return new Blob(['x'], { type: 'application/pdf' }) }
    const user = userEvent.setup()
    render(<DocumentList documents={docs} loadBlob={loadBlob} />)
    await user.click(screen.getByRole('button', { name: 'Download gst.pdf' }))
    await waitFor(() => expect(seen).toEqual([[1, false]]))
    await waitFor(() => expect(saved).toContain('gst.pdf'))
  })
})
