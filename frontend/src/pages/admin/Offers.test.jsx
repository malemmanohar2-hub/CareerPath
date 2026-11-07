import { render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdminOffers from './Offers'

const h = vi.hoisted(() => ({ rows: [], calls: [], analytics: null, analyticsMode: 'ok' }))

vi.mock('../../services/offerService', () => ({
  offerService: {
    adminList: async (p) => { h.calls.push(p); return { items: h.rows, page: 0, size: 20, totalElements: h.rows.length, totalPages: 1 } },
  },
}))
vi.mock('../../services/phase9Service', () => ({
  analyticsService: {
    admin: async () => {
      if (h.analyticsMode === 'fail') throw new Error('analytics unavailable')
      if (h.analyticsMode === 'pending') return new Promise(() => {})
      return h.analytics
    },
  },
}))

const offer = (over = {}) => ({
  id: 1, studentName: 'Asha Rao', studentEmail: 'asha@college.edu', companyName: 'Acme Corp', jobTitle: 'Backend Engineer', designation: 'Software Engineer',
  packageLpa: 8.5, status: 'PUBLISHED', publishedAt: '2026-10-02T10:00:00Z', respondedAt: null, ...over,
})
const analytics = (over = {}) => ({
  offersTotal: 44, offersAccepted: 31,
  packages: { count: 31, average: 8.5, highest: 24 },
  offersByStatus: [{ name: 'PUBLISHED', value: 4 }, { name: 'ACCEPTED', value: 31 }, { name: 'DECLINED', value: 5 }, { name: 'WITHDRAWN', value: 2 }, { name: 'EXPIRED', value: 2 }],
  ...over,
})
const summary = () => screen.getByRole('region', { name: 'Offer summary' })
const stat = (name) => within(summary()).getByText(name).closest('.card')

describe('Admin offers page', () => {
  beforeEach(() => { h.rows = [offer()]; h.calls.length = 0; h.analytics = analytics(); h.analyticsMode = 'ok' })

  it('keeps listing every offer with student, company, position, package and status', async () => {
    render(<AdminOffers />)
    const row = await screen.findByRole('row', { name: /Asha Rao/ })
    expect(within(row).getByText('asha@college.edu')).toBeInTheDocument()
    expect(within(row).getByText('Acme Corp')).toBeInTheDocument()
    expect(within(row).getByText('Software Engineer')).toBeInTheDocument()
    expect(within(row).getByText('8.5 LPA')).toBeInTheDocument()
    expect(h.calls[0]).toMatchObject({ status: '', page: 0 })
  })

  it('shows the offer numbers from the placement analytics', async () => {
    render(<AdminOffers />)
    await screen.findByRole('region', { name: 'Offer summary' })
    expect(within(stat('Offers made')).getByText('44')).toBeInTheDocument()
    expect(within(stat('Open')).getByText('4')).toBeInTheDocument()
    expect(within(stat('Accepted')).getByText('31')).toBeInTheDocument()
    expect(within(stat('Average package')).getByText('8.5 LPA')).toBeInTheDocument()
    expect(within(stat('Declined or expired')).getByText('9')).toBeInTheDocument()
  })

  it('shows zeros and a dash for the average, never NaN, when there are no offers', async () => {
    h.analytics = analytics({ offersTotal: 0, offersAccepted: 0, packages: { count: 0, average: null, highest: null }, offersByStatus: [] })
    render(<AdminOffers />)
    await screen.findByRole('region', { name: 'Offer summary' })
    for (const label of ['Offers made', 'Open', 'Accepted', 'Declined or expired']) {
      expect(within(stat(label)).getByText('0')).toBeInTheDocument()
    }
    expect(within(stat('Average package')).getByText('-')).toBeInTheDocument()
    expect(summary().textContent).not.toMatch(/NaN/)
  })

  it('copes with missing fields in the analytics', async () => {
    h.analytics = {}
    render(<AdminOffers />)
    await screen.findByRole('region', { name: 'Offer summary' })
    expect(within(stat('Offers made')).getByText('0')).toBeInTheDocument()
    expect(within(stat('Average package')).getByText('-')).toBeInTheDocument()
    expect(summary().textContent).not.toMatch(/NaN/)
  })

  it('shows no cards if the analytics fail, and the list still works', async () => {
    h.analyticsMode = 'fail'
    render(<AdminOffers />)
    expect(await screen.findByRole('row', { name: /Asha Rao/ })).toBeInTheDocument()
    await waitFor(() => expect(h.calls.length).toBeGreaterThan(0))
    expect(screen.queryByRole('region', { name: 'Offer summary' })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows no cards while the analytics are still loading, and the list still works', async () => {
    h.analyticsMode = 'pending'
    render(<AdminOffers />)
    expect(await screen.findByRole('row', { name: /Asha Rao/ })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Offer summary' })).not.toBeInTheDocument()
  })
})
