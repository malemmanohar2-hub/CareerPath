import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RecruiterOffers from './Offers'

const h = vi.hoisted(() => ({ offers: [], selected: [], everyMode: 'ok', calls: [], published: [], withdrawn: [], created: [], saved: [], toasts: [] }))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: (m) => h.toasts.push(['ok', m]), error: (m) => h.toasts.push(['err', m]), info: () => {} }) }))
vi.mock('../../utils/files', async (orig) => ({ ...(await orig()), saveBlob: (blob, name) => { h.saved.push(name) } }))
vi.mock('../../services/interviewService', () => ({ applicantService: { list: async () => ({ items: h.selected, page: 0, totalPages: 1 }) } }))
vi.mock('../../services/offerService', () => ({
  offerService: {
    recruiterList: async (p) => {
      h.calls.push(p)
      if (p.size === 100 && h.everyMode === 'fail') throw new Error('summary unavailable')
      if (p.size === 100 && h.everyMode === 'pending') return new Promise(() => {})
      const items = p.status ? h.offers.filter((o) => o.status === p.status) : h.offers; return { items, page: 0, size: 20, totalElements: items.length, totalPages: 1 } },
    create: async (b) => { h.created.push(b); return { id: 99 } },
    update: async () => ({}),
    publish: async (id) => { h.published.push(id); return {} },
    withdraw: async (id) => { h.withdrawn.push(id); return {} },
    recruiterSummary: async () => new Blob(['%PDF']),
  },
}))

const days = (n) => new Date(Date.now() + n * 86400000).toISOString()
const offer = (over = {}) => ({
  id: 1, applicationId: 11, jobTitle: 'Backend Engineer', companyName: 'Acme', studentName: 'Asha Rao', studentEmail: 'asha@college.edu', designation: 'Software Engineer',
  packageLpa: 8.5, joiningDate: '2027-01-15', location: 'Pune', terms: null, status: 'DRAFT', validUntil: days(5), publishedAt: null, respondedAt: null,
  allowedActions: ['PUBLISH', 'EDIT', 'WITHDRAW'], ...over,
})
const waiting = (id, name) => ({ applicationId: id, studentName: name, jobTitle: 'Data Analyst', status: 'SELECTED' })
const renderPage = (url = '/recruiter/offers') => render(<MemoryRouter initialEntries={[url]}><RecruiterOffers /></MemoryRouter>)

describe('Recruiter offers page', () => {
  beforeEach(() => { h.offers = [offer()]; h.selected = []; h.everyMode = 'ok'; h.calls.length = 0; h.published.length = 0; h.withdrawn.length = 0; h.created.length = 0; h.saved.length = 0; h.toasts.length = 0 })

  it('lists offers with candidate, position, package, dates and status', async () => {
    renderPage()
    const row = await screen.findByRole('row', { name: /Asha Rao/ })
    expect(within(row).getByText('asha@college.edu')).toBeInTheDocument()
    expect(within(row).getByText('Software Engineer')).toBeInTheDocument()
    expect(within(row).getByText('Backend Engineer')).toBeInTheDocument()
    expect(within(row).getByText('8.5 LPA')).toBeInTheDocument()
    expect(within(row).getByText('Draft')).toBeInTheDocument()
  })

  it('shows an empty state with a way to start', async () => {
    h.offers = []
    renderPage()
    expect(await screen.findByText('No offers yet')).toBeInTheDocument()
  })

  it('offers only the actions the server allows for each state', async () => {
    h.offers = [
      offer({ id: 1, studentName: 'Draft Dan', status: 'DRAFT', allowedActions: ['PUBLISH', 'EDIT', 'WITHDRAW'] }),
      offer({ id: 2, studentName: 'Open Olga', status: 'PUBLISHED', allowedActions: ['WITHDRAW'] }),
      offer({ id: 3, studentName: 'Done Dina', status: 'ACCEPTED', allowedActions: [] }),
      offer({ id: 4, studentName: 'Gone Gus', status: 'WITHDRAWN', allowedActions: ['EDIT'] }),
    ]
    renderPage()
    await screen.findByText('Draft Dan')
    expect(screen.getByRole('button', { name: 'Publish offer to Draft Dan' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit offer for Draft Dan' })).toHaveTextContent('Edit')
    expect(screen.queryByRole('button', { name: 'Publish offer to Open Olga' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit offer for Open Olga' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Withdraw offer to Open Olga' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Withdraw offer to Done Dina/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit offer for Gone Gus' })).toHaveTextContent('Edit and re-issue')
  })

  it('publishes a draft', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Publish offer to Asha Rao' }))
    await waitFor(() => expect(h.published).toEqual([1]))
    expect(h.toasts.some(([, m]) => /student has been notified/.test(m))).toBe(true)
  })

  it('asks before withdrawing, and says what the student will be told', async () => {
    h.offers = [offer({ status: 'PUBLISHED', allowedActions: ['WITHDRAW'] })]
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Withdraw offer to Asha Rao' }))
    const dialog = await screen.findByRole('dialog', { name: 'Withdraw this offer?' })
    expect(within(dialog).getByText(/Asha Rao will be told the offer has been withdrawn/)).toBeInTheDocument()
    expect(h.withdrawn).toHaveLength(0)
    await user.click(within(dialog).getByRole('button', { name: 'Withdraw offer' }))
    await waitFor(() => expect(h.withdrawn).toEqual([1]))
  })

  it('withdrawing a draft says nothing is sent to the student', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Withdraw offer to Asha Rao' }))
    expect(await screen.findByText(/The draft will be withdrawn/)).toBeInTheDocument()
  })

  it('downloads a summary under the candidate\'s name', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Download summary of the offer to Asha Rao' }))
    await waitFor(() => expect(h.saved).toEqual(['offer-Asha-Rao.pdf']))
  })

  it('filters by status', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Asha Rao')
    await user.selectOptions(screen.getByLabelText('Status'), 'ACCEPTED')
    await waitFor(() => expect(h.calls.at(-1)).toMatchObject({ status: 'ACCEPTED', page: 0 }))
  })

  it('lists selected candidates who are still waiting for an offer', async () => {
    h.selected = [waiting(21, 'Wendy Waits'), waiting(22, 'Will Waits'), waiting(11, 'Asha Rao')] // Asha already has an offer
    renderPage()
    expect(await screen.findByText(/2 selected candidates are waiting for an offer: Wendy Waits, Will Waits/)).toBeInTheDocument()
  })

  it('"Make an offer" opens the form with only candidates that have no offer yet', async () => {
    h.selected = [waiting(21, 'Wendy Waits'), waiting(11, 'Asha Rao')]
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Asha Rao')
    await user.click(screen.getByRole('button', { name: /Make an offer/ }))
    const dialog = await screen.findByRole('dialog')
    const options = within(within(dialog).getByLabelText('Candidate')).getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(['Wendy Waits · Data Analyst'])
  })

  it('says so when nobody can receive an offer yet', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('Asha Rao')
    await user.click(screen.getByRole('button', { name: /Make an offer/ }))
    expect(await screen.findByText(/No one is waiting for an offer/)).toBeInTheDocument()
  })

  it('opens the form for the candidate named in the link from the review page', async () => {
    h.selected = [waiting(21, 'Wendy Waits'), waiting(22, 'Will Waits')]
    renderPage('/recruiter/offers?application=22')
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/Make an offer · Will Waits/)).toBeInTheDocument()
    expect(within(dialog).queryByLabelText('Candidate')).not.toBeInTheDocument()
  })

  it('ignores a link for a candidate who is not waiting for an offer', async () => {
    h.selected = [waiting(21, 'Wendy Waits')]
    renderPage('/recruiter/offers?application=999')
    await screen.findByText('Asha Rao')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('creates an offer from the form', async () => {
    h.selected = [waiting(21, 'Wendy Waits')]
    const user = userEvent.setup()
    renderPage('/recruiter/offers?application=21')
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Package (LPA)'), '7')
    await user.click(within(dialog).getByRole('button', { name: 'Save as draft' }))
    await waitFor(() => expect(h.created).toHaveLength(1))
    expect(h.created[0]).toMatchObject({ applicationId: 21, packageLpa: 7, publish: false })
  })
  describe('summary cards', () => {
    const summary = () => screen.getByRole('region', { name: 'Offer summary' })
    const stat = (name) => within(summary()).getByText(name).closest('.card')

    it('counts the loaded offers and the candidates still waiting for one', async () => {
      h.offers = [
        offer({ id: 1, applicationId: 11, status: 'DRAFT' }), offer({ id: 2, applicationId: 12, status: 'DRAFT' }),
        offer({ id: 3, applicationId: 13, status: 'PUBLISHED' }), offer({ id: 4, applicationId: 14, status: 'ACCEPTED' }),
        offer({ id: 5, applicationId: 15, status: 'DECLINED' }),
      ]
      h.selected = [waiting(21, 'Wendy Waits'), waiting(22, 'Will Waits'), waiting(11, 'Has Offer')]
      renderPage()
      await screen.findByRole('region', { name: 'Offer summary' })
      expect(within(stat('Total offers')).getByText('5')).toBeInTheDocument()
      expect(within(stat('Drafts')).getByText('2')).toBeInTheDocument()
      expect(within(stat('Open')).getByText('1')).toBeInTheDocument()
      expect(within(stat('Accepted')).getByText('1')).toBeInTheDocument()
      await waitFor(() => expect(within(stat('Waiting for an offer')).getByText('2')).toBeInTheDocument())
    })

    it('shows zeros, not NaN, when there are no offers yet', async () => {
      h.offers = []
      renderPage()
      await screen.findByRole('region', { name: 'Offer summary' })
      for (const label of ['Total offers', 'Drafts', 'Open', 'Accepted', 'Waiting for an offer']) {
        expect(within(stat(label)).getByText('0')).toBeInTheDocument()
      }
      expect(summary().textContent).not.toMatch(/NaN/)
    })

    it('shows no cards if the offer summary cannot be loaded, and the table still works', async () => {
      h.everyMode = 'fail'
      renderPage()
      expect(await screen.findByRole('row', { name: /Asha Rao/ })).toBeInTheDocument()
      await waitFor(() => expect(h.calls.some((c) => c.size === 100)).toBe(true))
      expect(screen.queryByRole('region', { name: 'Offer summary' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Publish offer to Asha Rao' })).toBeInTheDocument()
    })

    it('shows no cards while the offer summary is still loading, and the table still works', async () => {
      h.everyMode = 'pending'
      renderPage()
      expect(await screen.findByRole('row', { name: /Asha Rao/ })).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Offer summary' })).not.toBeInTheDocument()
    })
  })
})
