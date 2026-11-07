import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ResumeFitPanel from './ResumeFitPanel'

const h = vi.hoisted(() => ({ jobs: null, jobsFail: false, calls: [], answer: null, fail: null, browseParams: [] }))
vi.mock('../services/jobService', () => ({
  studentJobService: { browse: async (p) => { h.browseParams.push(p); if (h.jobsFail) throw new Error('jobs down'); return h.jobs } },
}))
vi.mock('../services/studentService', () => ({
  studentService: { resumeAnalysis: async (id, jobId) => { h.calls.push([id, jobId]); if (h.fail) throw h.fail; return h.answer } },
}))

const resume = { id: 4, versionNo: 2, active: true }
const page = () => ({ items: [{ job: { id: 3, title: 'Backend Engineer', companyName: 'Nimbus Labs' } }, { job: { id: 8, title: 'QA Analyst', companyName: 'Acme' } }], totalElements: 2 })
const fit = (over = {}) => ({ suggestions: [], jobFit: { jobId: 3, jobTitle: 'Backend Engineer', company: 'Nimbus Labs', score: 64, keywordsFound: ['Java', 'SQL'], keywordsMissing: ['Spring Boot', 'Docker'], advice: ['Add a line about Spring Boot.', 'Mention Docker in a project.'], ...over } })

beforeEach(() => { h.jobs = page(); h.jobsFail = false; h.calls.length = 0; h.browseParams.length = 0; h.answer = fit(); h.fail = null })

describe('ResumeFitPanel', () => {
  it('lists the open jobs (with a size limit) and keeps Check disabled until one is chosen', async () => {
    render(<ResumeFitPanel resume={resume} />)
    const select = await screen.findByRole('combobox', { name: 'Job' })
    await waitFor(() => expect(within(select).getAllByRole('option')).toHaveLength(3))
    expect(within(select).getByRole('option', { name: 'Backend Engineer - Nimbus Labs' })).toBeInTheDocument()
    expect(h.browseParams[0]).toEqual({ size: 50 })
    expect(screen.getByRole('button', { name: 'Check' })).toBeDisabled()
  })

  it('checks the active resume against the chosen job and shows the score, found and missing keywords, and advice', async () => {
    const user = userEvent.setup()
    render(<ResumeFitPanel resume={resume} />)
    await waitFor(() => expect(screen.getByRole('option', { name: 'QA Analyst - Acme' })).toBeInTheDocument())
    await user.selectOptions(screen.getByRole('combobox', { name: 'Job' }), '3')
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(await screen.findByRole('progressbar', { name: 'Resume fit score' })).toHaveAttribute('aria-valuenow', '64')
    expect(h.calls).toEqual([[4, '3']])
    expect(screen.getByText('Fit for Backend Engineer at Nimbus Labs')).toBeInTheDocument()
    const found = screen.getByRole('list', { name: 'Keywords found' })
    expect(within(found).getAllByRole('listitem').map((li) => li.textContent.trim())).toEqual(['Java', 'SQL'])
    expect(found.firstChild.className).toMatch(/emerald/)
    const missing = screen.getByRole('list', { name: 'Keywords missing' })
    expect(within(missing).getAllByRole('listitem').map((li) => li.textContent.trim())).toEqual(['Spring Boot', 'Docker'])
    expect(missing.firstChild.className).toMatch(/amber/)
    expect(within(screen.getByRole('list', { name: 'Advice' })).getAllByRole('listitem')).toHaveLength(2)
  })

  it('shows friendly text when nothing is found or nothing is missing', async () => {
    h.answer = fit({ keywordsFound: [], keywordsMissing: [], advice: [] })
    const user = userEvent.setup()
    render(<ResumeFitPanel resume={resume} />)
    await waitFor(() => expect(screen.getByRole('option', { name: 'QA Analyst - Acme' })).toBeInTheDocument())
    await user.selectOptions(screen.getByRole('combobox', { name: 'Job' }), '8')
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(await screen.findByText(/None of the job's keywords/)).toBeInTheDocument()
    expect(screen.getByText('Nothing missing. Nice.')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Advice' })).not.toBeInTheDocument()
  })

  it('shows the server message when the check fails, and clears the old result when another job is chosen', async () => {
    const user = userEvent.setup()
    render(<ResumeFitPanel resume={resume} />)
    await waitFor(() => expect(screen.getByRole('option', { name: 'QA Analyst - Acme' })).toBeInTheDocument())
    const select = screen.getByRole('combobox', { name: 'Job' })
    await user.selectOptions(select, '3')
    await user.click(screen.getByRole('button', { name: 'Check' }))
    await screen.findByRole('progressbar', { name: 'Resume fit score' })
    await user.selectOptions(select, '8')
    expect(screen.queryByRole('progressbar', { name: 'Resume fit score' })).not.toBeInTheDocument()
    h.fail = Object.assign(new Error('x'), { response: { status: 404, data: { message: 'Job not found.' } } })
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(await screen.findByText('Job not found.')).toBeInTheDocument()
  })

  it('says so when the answer has no job fit', async () => {
    h.answer = { suggestions: [] }
    const user = userEvent.setup()
    render(<ResumeFitPanel resume={resume} />)
    await waitFor(() => expect(screen.getByRole('option', { name: 'QA Analyst - Acme' })).toBeInTheDocument())
    await user.selectOptions(screen.getByRole('combobox', { name: 'Job' }), '3')
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(await screen.findByText(/did not return a fit/)).toBeInTheDocument()
  })

  it('handles an empty job list and a job list that fails to load', async () => {
    h.jobs = { items: [], totalElements: 0 }
    const first = render(<ResumeFitPanel resume={resume} />)
    expect(await screen.findByRole('option', { name: 'No open jobs right now' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Job' })).toBeDisabled()
    first.unmount()
    h.jobsFail = true
    render(<ResumeFitPanel resume={resume} />)
    expect(await screen.findByText(/could not load the job list/)).toBeInTheDocument()
  })
})
