import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CompanyDetail from './CompanyDetail'

const h = vi.hoisted(() => ({ data: null, fail: null, asked: [] }))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: () => {}, info: () => {} }) }))
vi.mock('../../services/jobService', () => ({
  studentJobService: {
    company: async (id) => { h.asked.push(id); if (h.fail) throw h.fail; return JSON.parse(JSON.stringify(h.data)) },
    save: async () => {},
    unsave: async () => {},
  },
}))

const card = (over = {}) => ({ id: 3, name: 'Acme Corp', industry: 'Software', sizeRange: '51-200', headquarters: 'Hyderabad', website: 'https://acme.example', description: 'We build things.\nVery well.', openJobs: 1, ...over })
const jobView = (id, title) => ({
  job: { id, companyId: 3, companyName: 'Acme Corp', title, status: 'PUBLISHED', jobType: 'FULL_TIME', location: 'Hyderabad', workMode: 'HYBRID', salaryMinLpa: 6, salaryMaxLpa: 12,
    applicationDeadline: new Date(Date.now() + 5 * 86400000).toISOString(), requiredSkills: ['Java'], preferredSkills: [] },
  eligibility: { status: 'ELIGIBLE', checks: [], skillMatchPercent: 90, missingRequiredSkills: [], missingPreferredSkills: [] }, applicationId: null, applicationStatus: null, saved: false,
})
const renderAt = (path = '/student/companies/3') => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes><Route path="/student/companies/:id" element={<CompanyDetail />} /><Route path="/student/companies" element={<div>directory</div>} /></Routes>
  </MemoryRouter>,
)

describe('CompanyDetail page', () => {
  beforeEach(() => { h.data = { company: card(), jobs: [jobView(10, 'Backend Engineer')] }; h.fail = null; h.asked.length = 0 })

  it('shows the company details and its open roles', async () => {
    renderAt()
    expect(await screen.findByRole('heading', { name: 'Acme Corp' })).toBeInTheDocument()
    expect(screen.getByText('Software')).toBeInTheDocument()
    expect(screen.getByText('Hyderabad', { selector: 'dd' })).toBeInTheDocument()
    expect(screen.getByText('51-200 employees')).toBeInTheDocument()
    expect(screen.getByText('1 open role')).toBeInTheDocument()
    expect(screen.getByText(/We build things\./)).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Backend Engineer' })).toHaveAttribute('href', '/student/jobs/10')
    expect(h.asked).toEqual(['3'])
  })

  it('opens the website in a new tab without leaking the opener', async () => {
    renderAt()
    const link = await screen.findByRole('link', { name: /Website/ })
    expect(link).toHaveAttribute('href', 'https://acme.example')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
  })

  it('never links a website that is not http or https', async () => {
    h.data = { company: card({ website: 'javascript:alert(1)' }), jobs: [] }
    renderAt()
    await screen.findByRole('heading', { name: 'Acme Corp' })
    expect(screen.queryByRole('link', { name: /Website/ })).not.toBeInTheDocument()
  })

  it('explains when there are no open roles', async () => {
    h.data = { company: card({ openJobs: 0 }), jobs: [] }
    renderAt()
    expect(await screen.findByText('No open roles right now')).toBeInTheDocument()
    expect(screen.getByText('0 open roles')).toBeInTheDocument()
  })

  it('leaves out details the company has not filled in', async () => {
    h.data = { company: card({ industry: null, sizeRange: null, headquarters: null, description: null, website: null }), jobs: [] }
    renderAt()
    await screen.findByRole('heading', { name: 'Acme Corp' })
    expect(screen.getByText('Industry not listed')).toBeInTheDocument()
    expect(screen.queryByText(/employees/)).not.toBeInTheDocument()
  })

  it('shows the server message when the company cannot be found', async () => {
    h.fail = Object.assign(new Error('x'), { response: { status: 404, data: { message: 'Company not found.' } } })
    renderAt()
    expect(await screen.findByText('Company not found.')).toBeInTheDocument()
  })

  it('links back to the directory', async () => {
    renderAt()
    expect(await screen.findByRole('link', { name: /Back to companies/ })).toHaveAttribute('href', '/student/companies')
  })
})
