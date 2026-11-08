import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import StudentOffers from './Offers'

const h = vi.hoisted(() => ({ list: [], responses: [], saved: [], respondFail: null, fileFail: null, toasts: [], certs: [], certsFail: false, created: [], createFail: null, createResult: null }))

vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 42, email: 'student@college.edu', role: 'STUDENT' } }) }))
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: (m) => h.toasts.push(['ok', m]), error: (m) => h.toasts.push(['err', m]), info: () => {} }) }))
vi.mock('../../utils/files', async (orig) => ({ ...(await orig()), saveBlob: (blob, name) => { h.saved.push(name) } }))
vi.mock('../../services/certificateService', () => ({
  certificateService: {
    mine: async () => { if (h.certsFail) throw new Error('certs down'); return h.certs },
    create: async (id) => { h.created.push(id); if (h.createFail) throw h.createFail; return h.createResult },
  },
}))
vi.mock('../../services/offerService', () => ({
  offerService: {
    studentList: async () => JSON.parse(JSON.stringify(h.list)),
    respond: async (id, accept) => { if (h.respondFail) throw h.respondFail; h.responses.push([id, accept]); return {} },
    studentSummary: async () => { if (h.fileFail) throw h.fileFail; return new Blob(['%PDF']) },
  },
}))

const days = (n) => new Date(Date.now() + n * 86400000).toISOString()
const offer = (over = {}) => ({
  id: 7, applicationId: 3, jobTitle: 'Backend Engineer', companyName: 'Acme Corp', designation: 'Software Engineer', packageLpa: 8.5, joiningDate: '2027-01-15',
  location: 'Hyderabad', terms: 'Probation of six months.\nRelocation support.', status: 'PUBLISHED', validUntil: days(5), publishedAt: days(-1), respondedAt: null,
  allowedActions: ['ACCEPT', 'DECLINE'], ...over,
})
const renderPage = () => render(<MemoryRouter><StudentOffers /></MemoryRouter>)

describe('Student offers page', () => {
  beforeEach(() => { h.list = [offer()]; h.responses.length = 0; h.saved.length = 0; h.respondFail = null; h.fileFail = null; h.toasts.length = 0; h.certs = []; h.certsFail = false; h.created.length = 0; h.createFail = null; h.createResult = null })

  it('shows an empty state that explains how offers arrive', async () => {
    h.list = []
    renderPage()
    expect(await screen.findByText('No offers yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See my applications' })).toHaveAttribute('href', '/student/applications')
  })

  it('shows the offer with its package, joining date, location, deadline and terms', async () => {
    renderPage()
    const card = await screen.findByRole('article', { name: 'Offer from Acme Corp' })
    expect(within(card).getByText('Software Engineer')).toBeInTheDocument()
    expect(within(card).getByText(/Acme Corp · Backend Engineer/)).toBeInTheDocument()
    expect(within(card).getByText('8.5 LPA')).toBeInTheDocument()
    expect(within(card).getByText('Hyderabad')).toBeInTheDocument()
    expect(within(card).getByText(/days left/)).toBeInTheDocument()
    expect(within(card).getByText(/Probation of six months\./)).toBeInTheDocument()
    expect(within(card).getByText('Open')).toBeInTheDocument()
  })

  it('tells the student an offer is waiting for an answer', async () => {
    renderPage()
    expect(await screen.findByText(/You have an offer waiting for your answer/)).toBeInTheDocument()
  })

  it('shows "to be confirmed" and "no deadline" instead of blanks', async () => {
    h.list = [offer({ joiningDate: null, location: null, validUntil: null, terms: null })]
    renderPage()
    await screen.findByRole('article')
    expect(screen.getAllByText('To be confirmed')).toHaveLength(2)
    expect(screen.getByText('No deadline')).toBeInTheDocument()
    expect(screen.queryByText('Terms and notes')).not.toBeInTheDocument()
  })

  it('asks for confirmation before accepting, and only then answers', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Accept offer' }))
    const dialog = await screen.findByRole('dialog', { name: 'Accept this offer?' })
    expect(within(dialog).getByText(/marked as placed/)).toBeInTheDocument()
    expect(within(dialog).getByText(/Software Engineer at Acme Corp, 8.5 LPA/)).toBeInTheDocument()
    expect(h.responses).toHaveLength(0) // nothing sent yet
    await user.click(within(dialog).getByRole('button', { name: 'Accept offer' }))
    await waitFor(() => expect(h.responses).toEqual([[7, true]]))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(h.toasts.some(([k, m]) => k === 'ok' && /Congratulations/.test(m))).toBe(true)
  })

  it('celebrates with confetti when an offer is accepted, but not when one is declined', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Decline' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Decline offer' }))
    await waitFor(() => expect(h.responses).toEqual([[7, false]]))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(document.querySelector('[data-confetti]')).toBeNull()
    await user.click(await screen.findByRole('button', { name: 'Accept offer' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Accept offer' }))
    await waitFor(() => expect(h.responses).toHaveLength(2))
    expect(await waitFor(() => { const el = document.querySelector('[data-confetti]'); expect(el).toBeInTheDocument(); return el })).toHaveAttribute('aria-hidden', 'true')
  })

  it('cancelling the confirmation sends nothing', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Accept offer' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    expect(h.responses).toHaveLength(0)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('declines after a stronger warning', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Decline' }))
    const dialog = await screen.findByRole('dialog', { name: 'Decline this offer?' })
    expect(within(dialog).getByText(/final and cannot be undone/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Decline offer' }))
    await waitFor(() => expect(h.responses).toEqual([[7, false]]))
  })

  it('shows the server\'s reason if the answer is refused, and refreshes the page', async () => {
    h.respondFail = Object.assign(new Error('x'), { response: { status: 409, data: { message: 'This offer has expired. Please contact the company.' } } })
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Accept offer' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Accept offer' }))
    await waitFor(() => expect(h.toasts).toContainEqual(['err', 'This offer has expired. Please contact the company.']))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('shows an accepted offer as final, with no buttons to answer', async () => {
    h.list = [offer({ status: 'ACCEPTED', respondedAt: days(-1), allowedActions: [] })]
    renderPage()
    expect(await screen.findByText(/You accepted this offer/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Accept offer' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Decline' })).not.toBeInTheDocument()
    expect(screen.queryByText(/waiting for your answer/)).not.toBeInTheDocument()
  })

  it('shows declined, withdrawn and expired offers with the right explanation', async () => {
    h.list = [offer({ id: 1, status: 'DECLINED', respondedAt: days(-2), allowedActions: [] }), offer({ id: 2, status: 'WITHDRAWN', allowedActions: [] }), offer({ id: 3, status: 'EXPIRED', allowedActions: [] })]
    renderPage()
    expect(await screen.findByText(/You declined this offer/)).toBeInTheDocument()
    expect(screen.getByText(/withdrawn this offer/)).toBeInTheDocument()
    expect(screen.getByText(/was not answered in time/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Accept offer' })).not.toBeInTheDocument()
  })

  it('treats a published offer whose deadline has passed as expired and offers no answer buttons', async () => {
    h.list = [offer({ validUntil: days(-1), allowedActions: [] })]
    renderPage()
    expect(await screen.findByText('Expired', { selector: 'span' })).toBeInTheDocument()
    expect(screen.getByText(/was not answered in time/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Accept offer' })).not.toBeInTheDocument()
  })

  it('downloads a summary under a readable file name', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: /Download a summary of the offer from Acme Corp/ }))
    await waitFor(() => expect(h.saved).toEqual(['offer-Acme-Corp.pdf']))
  })

  it('shows an error if the summary cannot be downloaded', async () => {
    h.fileFail = Object.assign(new Error('x'), { response: { status: 404, data: { message: 'Offer not found.' } } })
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: /Download a summary/ }))
    expect(await screen.findByText('Offer not found.')).toBeInTheDocument()
  })

  describe('summary cards', () => {
    const stat = (name) => within(screen.getByRole('region', { name: 'Offer summary' })).getByText(name).closest('.card')

    it('counts offers by outcome', async () => {
      h.list = [
        offer({ id: 1 }),
        offer({ id: 2, status: 'PUBLISHED', allowedActions: [] }),
        offer({ id: 3, status: 'ACCEPTED', allowedActions: [] }),
        offer({ id: 4, status: 'DECLINED', allowedActions: [] }),
        offer({ id: 5, status: 'EXPIRED', allowedActions: [] }),
        offer({ id: 6, status: 'WITHDRAWN', allowedActions: [] }),
      ]
      renderPage()
      await screen.findAllByRole('article')
      expect(within(stat('Offers received')).getByText('6')).toBeInTheDocument()
      expect(within(stat('Waiting for your answer')).getByText('1')).toBeInTheDocument()
      expect(within(stat('Accepted')).getByText('1')).toBeInTheDocument()
      expect(within(stat('Declined, expired or withdrawn')).getByText('3')).toBeInTheDocument()
    })

    it('shows zeros, not NaN, for outcomes that have not happened', async () => {
      h.list = [offer({ status: 'ACCEPTED', respondedAt: days(-1), allowedActions: [] })]
      renderPage()
      await screen.findByRole('article')
      expect(within(stat('Offers received')).getByText('1')).toBeInTheDocument()
      expect(within(stat('Waiting for your answer')).getByText('0')).toBeInTheDocument()
      expect(within(stat('Declined, expired or withdrawn')).getByText('0')).toBeInTheDocument()
      expect(screen.getByRole('region', { name: 'Offer summary' }).textContent).not.toMatch(/NaN/)
    })

    it('is hidden when there are no offers', async () => {
      h.list = []
      renderPage()
      await screen.findByText('No offers yet')
      expect(screen.queryByRole('region', { name: 'Offer summary' })).not.toBeInTheDocument()
    })
  })
})

describe('Student offers page: compare mode', () => {
  const two = () => [offer({ id: 1, companyName: 'Acme Corp', packageLpa: 8.5 }), offer({ id: 2, companyName: 'Beta Labs', designation: 'Data Analyst', packageLpa: 11, validUntil: days(2) })]
  beforeEach(() => {
    h.list = two(); h.responses.length = 0; h.toasts.length = 0; h.respondFail = null; h.certs = []
    try { localStorage.clear() } catch { /* ignore */ }
  })

  it('offers no comparison with a single open offer, and explains how it unlocks', async () => {
    h.list = [offer()]
    renderPage()
    await screen.findByRole('article', { name: 'Offer from Acme Corp' })
    expect(screen.queryByRole('button', { name: /Compare offers/ })).not.toBeInTheDocument()
    expect(screen.getByTestId('compare-teaser')).toHaveTextContent(/one open offer/)
  })

  it('explains the unlock in the empty state too', async () => {
    h.list = []
    renderPage()
    expect(await screen.findByText(/compare them side by side/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Compare offers/ })).not.toBeInTheDocument()
  })

  it('does not count declined, expired, withdrawn or accepted offers as comparable', async () => {
    h.list = [offer({ id: 1 }), offer({ id: 2, status: 'DECLINED', allowedActions: [] }), offer({ id: 3, status: 'EXPIRED', allowedActions: [] }),
      offer({ id: 4, status: 'ACCEPTED', allowedActions: [] }), offer({ id: 5, validUntil: days(-1), allowedActions: [] })]
    renderPage()
    await screen.findAllByRole('article')
    expect(screen.queryByRole('button', { name: /Compare offers/ })).not.toBeInTheDocument()
  })

  it('opens the comparison, moves focus into it and closes it again, returning focus to the button', async () => {
    const user = userEvent.setup()
    renderPage()
    const toggle = await screen.findByRole('button', { name: 'Compare offers' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    expect(screen.getByRole('heading', { name: 'Compare offers' })).toHaveFocus()
    const button = screen.getByRole('button', { name: 'Hide comparison' })
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('table')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close comparison' }))
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Compare offers' })).toHaveFocus()
  })

  it('accepts from the comparison through the same confirmation dialog', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Compare offers' }))
    await user.click(screen.getByRole('button', { name: 'Accept the offer from Beta Labs' }))
    const dialog = await screen.findByRole('dialog', { name: 'Accept this offer?' })
    expect(within(dialog).getByText(/Data Analyst at Beta Labs, 11 LPA/)).toBeInTheDocument()
    expect(h.responses).toHaveLength(0)
    h.list = [two()[0], { ...two()[1], status: 'ACCEPTED', allowedActions: [] }] // what the server returns afterwards
    await user.click(within(dialog).getByRole('button', { name: 'Accept offer' }))
    await waitFor(() => expect(h.responses).toEqual([[2, true]]))
    expect(h.toasts.some(([k, m]) => k === 'ok' && /Congratulations/.test(m))).toBe(true)
    // only one open offer is left, so the comparison closes by itself
    await waitFor(() => expect(screen.queryByRole('table')).not.toBeInTheDocument())
    expect(screen.queryByRole('button', { name: /Compare offers/ })).not.toBeInTheDocument()
  })

  it('declines from the comparison after the stronger warning, and cancelling sends nothing', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Compare offers' }))
    await user.click(screen.getByRole('button', { name: 'Decline the offer from Acme Corp' }))
    let dialog = await screen.findByRole('dialog', { name: 'Decline this offer?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(h.responses).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Decline the offer from Acme Corp' }))
    dialog = await screen.findByRole('dialog', { name: 'Decline this offer?' })
    await user.click(within(dialog).getByRole('button', { name: 'Decline offer' }))
    await waitFor(() => expect(h.responses).toEqual([[1, false]]))
  })

  it('keeps the offer cards and their own buttons available under the comparison', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Compare offers' }))
    expect(screen.getAllByRole('article')).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: 'Accept offer' })).toHaveLength(2)
  })

  it('saves the sliders for this user', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Compare offers' }))
    const slider = screen.getByRole('slider', { name: 'Salary' })
    fireEvent.change(slider, { target: { value: '5' } }) // user-event cannot drive a range input in jsdom
    expect(slider).toHaveValue('5')
    expect(JSON.parse(localStorage.getItem('campushire.offers.compare.42')).weights.salary).toBe(5)
  })
})

describe('Student offers page: placement certificate', () => {
  beforeEach(() => { h.list = [offer()]; h.toasts.length = 0; h.certs = []; h.certsFail = false; h.created.length = 0; h.createFail = null; h.createResult = null })
  const accepted = (over = {}) => offer({ id: 9, status: 'ACCEPTED', allowedActions: [], respondedAt: days(-2), ...over })
  const renderWithRoutes = () => render(
    <MemoryRouter initialEntries={['/student/offers']}>
      <Routes>
        <Route path="/student/offers" element={<StudentOffers />} />
        <Route path="/certificate/:code" element={<div>certificate page</div>} />
      </Routes>
    </MemoryRouter>,
  )

  it('offers "Placement certificate" for an accepted offer only', async () => {
    h.list = [accepted(), offer({ id: 10, companyName: 'Other Co' }), offer({ id: 11, companyName: 'Gone Co', status: 'DECLINED', allowedActions: [] })]
    renderPage()
    const card = await screen.findByRole('article', { name: 'Offer from Acme Corp' })
    expect(within(card).getByRole('button', { name: 'Placement certificate for Acme Corp' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Placement certificate for/ })).toHaveLength(1)
  })

  it('creates (or fetches) the credential and opens the printable page', async () => {
    h.list = [accepted()]
    h.createResult = { code: 'k3J9xQ2mP7vLr8Tz', company: 'Acme Corp', role: 'Software Engineer' }
    const user = userEvent.setup()
    renderWithRoutes()
    await user.click(await screen.findByRole('button', { name: 'Placement certificate for Acme Corp' }))
    expect(await screen.findByText('certificate page')).toBeInTheDocument()
    expect(h.created).toEqual([9])
  })

  it('shows the server message and stays on the page when it cannot be created', async () => {
    h.list = [accepted()]
    h.createFail = Object.assign(new Error('x'), { response: { status: 409, data: { message: 'Only an accepted offer can be certified' } } })
    const user = userEvent.setup()
    renderWithRoutes()
    await user.click(await screen.findByRole('button', { name: 'Placement certificate for Acme Corp' }))
    await waitFor(() => expect(h.toasts).toContainEqual(['err', 'Only an accepted offer can be certified']))
    expect(screen.queryByText('certificate page')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Placement certificate for Acme Corp' })).toBeEnabled()
  })

  it('uses a friendly message when there is no connection', async () => {
    h.list = [accepted()]
    h.createFail = new Error('Network Error')
    const user = userEvent.setup()
    renderWithRoutes()
    await user.click(await screen.findByRole('button', { name: 'Placement certificate for Acme Corp' }))
    await waitFor(() => expect(h.toasts[0]).toEqual(['err', expect.stringMatching(/Could not prepare your certificate/)]))
  })

  it('lists "My certificates" with Open and Copy link', async () => {
    h.list = [accepted()]
    h.certs = [{ code: 'k3J9xQ2mP7vLr8Tz', company: 'Acme Corp', role: 'Software Engineer', issuedAt: '2026-11-03T10:00:00Z', packageLpa: 8.5, verifyUrl: 'https://campus.example.edu/verify/k3J9xQ2mP7vLr8Tz' }]
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined) // after setup(): user-event installs its own clipboard stub
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    renderPage()
    expect(await screen.findByRole('heading', { name: 'My certificates' })).toBeInTheDocument()
    expect(screen.getByText('Software Engineer at Acme Corp')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open the certificate for Acme Corp' })).toHaveAttribute('href', '/certificate/k3J9xQ2mP7vLr8Tz')
    await user.click(screen.getByRole('button', { name: 'Copy the verification link for Acme Corp' }))
    expect(writeText).toHaveBeenCalledWith('https://campus.example.edu/verify/k3J9xQ2mP7vLr8Tz')
  })

  it('shows no certificates section when there are none or the list cannot load', async () => {
    renderPage()
    await screen.findByRole('article', { name: 'Offer from Acme Corp' })
    expect(screen.queryByText('My certificates')).not.toBeInTheDocument()
  })

  it('stays quiet when the certificate list fails', async () => {
    h.certsFail = true
    renderPage()
    await screen.findByRole('article', { name: 'Offer from Acme Corp' })
    expect(screen.queryByText('My certificates')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

