import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import OfferFormModal, { toOfferBody } from './OfferFormModal'

const h = vi.hoisted(() => ({ created: [], updated: [], fail: null }))
vi.mock('../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: () => {}, info: () => {} }) }))
vi.mock('../services/offerService', () => ({
  offerService: {
    create: async (b) => { if (h.fail) throw h.fail; h.created.push(b); return { id: 1 } },
    update: async (id, b) => { if (h.fail) throw h.fail; h.updated.push([id, b]); return { id } },
  },
}))

const cands = [
  { applicationId: 11, studentName: 'Asha Rao', jobTitle: 'Backend Engineer' },
  { applicationId: 12, studentName: 'Zara Khan', jobTitle: 'Data Analyst' },
]
const future = (days = 3) => { const d = new Date(Date.now() + days * 86400000); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` }
const renderModal = (props = {}) => render(<OfferFormModal open onClose={() => {}} candidates={cands} {...props} />)

describe('OfferFormModal (make an offer)', () => {
  beforeEach(() => { h.created.length = 0; h.updated.length = 0; h.fail = null })

  it('lets the recruiter pick the candidate and starts the position from the job title', () => {
    renderModal()
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByLabelText('Candidate')).toHaveValue('11')
    expect(within(dialog).getByLabelText('Position')).toHaveValue('Backend Engineer')
    expect(within(dialog).getByText(/Make an offer · Asha Rao/)).toBeInTheDocument()
  })

  it('names the candidate and hides the picker when one is preselected', () => {
    renderModal({ application: cands[1] })
    expect(screen.queryByLabelText('Candidate')).not.toBeInTheDocument()
    expect(screen.getByText(/Make an offer · Zara Khan/)).toBeInTheDocument()
    expect(screen.getByLabelText('Position')).toHaveValue('Data Analyst')
  })

  it('explains what to do when nobody is selected yet, and cannot be submitted', () => {
    renderModal({ candidates: [] })
    expect(screen.getByText(/No one is waiting for an offer/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save as draft' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Publish offer' })).toBeDisabled()
  })

  it('requires a package and a position', async () => {
    const user = userEvent.setup()
    renderModal()
    await user.clear(screen.getByLabelText('Position'))
    await user.click(screen.getByRole('button', { name: 'Publish offer' }))
    expect(await screen.findByText('Enter the package')).toBeInTheDocument()
    expect(screen.getByText('Enter the position')).toBeInTheDocument()
    expect(h.created).toHaveLength(0)
  })

  it.each(['0', '-5', '501', 'abc'])('rejects a package of %s', async (value) => {
    const user = userEvent.setup()
    renderModal()
    await user.type(screen.getByLabelText('Package (LPA)'), value)
    await user.click(screen.getByRole('button', { name: 'Save as draft' }))
    await waitFor(() => expect(h.created).toHaveLength(0))
    expect(await screen.findByText(/Enter a package between 0.01 and 500 LPA|Enter the package/)).toBeInTheDocument()
  })

  it('rejects a past joining date and a past deadline', async () => {
    const user = userEvent.setup()
    renderModal()
    await user.type(screen.getByLabelText('Package (LPA)'), '8')
    await user.type(screen.getByLabelText('Joining date (optional)'), '2020-01-01')
    await user.type(screen.getByLabelText('Respond by (optional)'), '2020-01-01T10:00')
    await user.click(screen.getByRole('button', { name: 'Publish offer' }))
    expect(await screen.findByText('The joining date cannot be in the past')).toBeInTheDocument()
    expect(screen.getByText('Choose a time in the future')).toBeInTheDocument()
    expect(h.created).toHaveLength(0)
  })

  it('rejects markup in the position, location and terms', async () => {
    const user = userEvent.setup()
    renderModal()
    await user.type(screen.getByLabelText('Package (LPA)'), '8')
    await user.clear(screen.getByLabelText('Position'))
    await user.type(screen.getByLabelText('Position'), '<b>Boss</b>')
    await user.type(screen.getByLabelText('Terms and notes (optional)'), '<script>x</script>')
    await user.click(screen.getByRole('button', { name: 'Save as draft' }))
    expect((await screen.findAllByText(/must not contain/i)).length).toBeGreaterThanOrEqual(2)
    expect(h.created).toHaveLength(0)
  })

  it('saves as a draft without publishing', async () => {
    const user = userEvent.setup()
    renderModal()
    await user.type(screen.getByLabelText('Package (LPA)'), '8.5')
    await user.click(screen.getByRole('button', { name: 'Save as draft' }))
    await waitFor(() => expect(h.created).toHaveLength(1))
    expect(h.created[0]).toMatchObject({ applicationId: 11, packageLpa: 8.5, designation: 'Backend Engineer', publish: false, joiningDate: null, location: null, terms: null, validUntil: null })
  })

  it('publishes with every detail and an ISO deadline', async () => {
    const user = userEvent.setup()
    renderModal({ application: cands[0] })
    await user.type(screen.getByLabelText('Package (LPA)'), '9.25')
    await user.type(screen.getByLabelText('Joining date (optional)'), future(60))
    await user.type(screen.getByLabelText('Location (optional)'), 'Hyderabad')
    await user.type(screen.getByLabelText('Respond by (optional)'), `${future(7)}T10:00`)
    await user.type(screen.getByLabelText('Terms and notes (optional)'), 'Six months probation.')
    await user.click(screen.getByRole('button', { name: 'Publish offer' }))
    await waitFor(() => expect(h.created).toHaveLength(1))
    const b = h.created[0]
    expect(b).toMatchObject({ applicationId: 11, packageLpa: 9.25, publish: true, location: 'Hyderabad', terms: 'Six months probation.' })
    expect(b.joiningDate).toBe(future(60))
    expect(b.validUntil).toMatch(/Z$/)
  })

  it('shows the server\'s message next to the field and stays open', async () => {
    h.fail = Object.assign(new Error('x'), { response: { status: 400, data: { message: 'The joining date cannot be in the past.', fieldErrors: [{ field: 'joiningDate', message: 'The joining date cannot be in the past.' }] } } })
    const user = userEvent.setup()
    renderModal()
    await user.type(screen.getByLabelText('Package (LPA)'), '8')
    await user.click(screen.getByRole('button', { name: 'Save as draft' }))
    expect(await screen.findByText('The joining date cannot be in the past.')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('shows a general server error (for example "already has an offer") as a banner', async () => {
    h.fail = Object.assign(new Error('x'), { response: { status: 409, data: { message: 'This candidate already has an offer. Edit that offer instead.', fieldErrors: [] } } })
    const user = userEvent.setup()
    renderModal()
    await user.type(screen.getByLabelText('Package (LPA)'), '8')
    await user.click(screen.getByRole('button', { name: 'Publish offer' }))
    expect(await screen.findByText(/already has an offer/)).toBeInTheDocument()
  })
})

describe('OfferFormModal (edit)', () => {
  const offer = { id: 5, studentName: 'Asha Rao', packageLpa: 8.5, designation: 'Software Engineer', joiningDate: future(40), location: 'Pune',
    validUntil: new Date(Date.now() + 5 * 86400000).toISOString(), terms: 'Probation.', status: 'DRAFT' }
  beforeEach(() => { h.updated.length = 0; h.fail = null })

  it('prefills the offer and uses edit wording', () => {
    render(<OfferFormModal open onClose={() => {}} offer={offer} />)
    expect(screen.getByText('Edit offer · Asha Rao')).toBeInTheDocument()
    expect(screen.getByLabelText('Package (LPA)')).toHaveValue(8.5)
    expect(screen.getByLabelText('Position')).toHaveValue('Software Engineer')
    expect(screen.getByLabelText('Location (optional)')).toHaveValue('Pune')
    expect(screen.queryByLabelText('Candidate')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save and publish' })).toBeInTheDocument()
  })

  it('saves changes through update, and can re-publish in the same step', async () => {
    const user = userEvent.setup()
    render(<OfferFormModal open onClose={() => {}} offer={offer} />)
    const pkg = screen.getByLabelText('Package (LPA)')
    await user.clear(pkg)
    await user.type(pkg, '10')
    await user.click(screen.getByRole('button', { name: 'Save and publish' }))
    await waitFor(() => expect(h.updated).toHaveLength(1))
    expect(h.updated[0][0]).toBe(5)
    expect(h.updated[0][1]).toMatchObject({ packageLpa: 10, publish: true, designation: 'Software Engineer' })
    expect(h.updated[0][1].applicationId).toBeUndefined()
  })
})

describe('toOfferBody', () => {
  it('trims the position and turns blank optional fields into null', () => {
    const b = toOfferBody({ packageLpa: '8', designation: '  Analyst ', joiningDate: '', location: '   ', terms: '', validUntil: '' }, false)
    expect(b).toEqual({ packageLpa: 8, designation: 'Analyst', joiningDate: null, location: null, terms: null, validUntil: null, publish: false })
  })
})
