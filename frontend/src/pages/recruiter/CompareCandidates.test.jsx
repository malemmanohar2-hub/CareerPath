import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CompareCandidates, { bestIndexes } from './CompareCandidates'

const h = vi.hoisted(() => ({ calls: [], data: null, fail: null }))
vi.mock('../../services/reviewService', () => ({
  reviewService: { compare: async (ids) => { h.calls.push(ids); if (h.fail) throw h.fail; return h.data } },
}))

const lines = (skills, projects) => [
  { code: 'RELEVANT_SKILLS', label: 'Relevant skills', weight: 60, effectiveScore: skills },
  { code: 'PROJECT_RELEVANCE', label: 'Project relevance', weight: 40, effectiveScore: projects },
  { code: 'ASSESSMENT_PERFORMANCE', label: 'Assessment performance', weight: 0, effectiveScore: null },
]
const person = (id, name, over = {}) => ({
  applicationId: id, name, department: 'IT', graduationYear: 2026, cgpa: 8, activeBacklogs: 0, status: 'APPLIED', resumeVersion: 1,
  requiredSkillsMatched: 2, requiredSkillsTotal: 2, missingRequired: [], projectCount: 1, internshipMonths: 0, certificationCount: 0,
  scorecard: { overall: 70, coveragePercent: 100, lines: lines(80, 55) }, ...over,
})
const renderAt = (url) => render(<MemoryRouter initialEntries={[url]}><CompareCandidates /></MemoryRouter>)

describe('bestIndexes', () => {
  it('finds the highest value', () => expect([...bestIndexes([60, 90, 70], 'max')]).toEqual([1]))
  it('finds the lowest value when lower is better', () => expect([...bestIndexes([2, 0, 1], 'min')]).toEqual([1]))
  it('highlights every candidate that ties for best', () => expect([...bestIndexes([5, 9, 9], 'max')]).toEqual([1, 2]))
  it('highlights nobody when everyone is equal', () => expect(bestIndexes([4, 4, 4], 'max').size).toBe(0))
  it('ignores missing values, and needs at least two values to compare', () => {
    expect([...bestIndexes([null, 50, 70], 'max')]).toEqual([2])
    expect(bestIndexes([null, 50, null], 'max').size).toBe(0)
    expect(bestIndexes([], 'max').size).toBe(0)
  })
})

describe('CompareCandidates', () => {
  beforeEach(() => {
    h.calls.length = 0
    h.fail = null
    h.data = { jobId: 3, jobTitle: 'Backend Engineer', requiredSkills: ['Java', 'SQL'], candidates: [
      person(11, 'Asha Rao', { cgpa: 9.1, internshipMonths: 6, projectCount: 3, scorecard: { overall: 91, coveragePercent: 100, lines: lines(100, 80) } }),
      person(12, 'Wes Weak', { cgpa: 7.2, activeBacklogs: 1, requiredSkillsMatched: 1, missingRequired: ['SQL'], projectCount: 0, scorecard: { overall: 40, coveragePercent: 100, lines: lines(50, 0) } }),
    ] }
  })

  it('asks for two to four candidates when the link has none', () => {
    renderAt('/recruiter/applications/compare')
    expect(screen.getByText('Choose 2 to 4 candidates')).toBeInTheDocument()
    expect(h.calls).toHaveLength(0)
  })

  it.each(['?ids=5', '?ids=1,2,3,4,5', '?ids=a,b', '?ids=1,1', '?ids=1,2;drop'])('refuses to call the server for %s', (q) => {
    renderAt(`/recruiter/applications/compare${q}`)
    expect(screen.getByText('Choose 2 to 4 candidates')).toBeInTheDocument()
    expect(h.calls).toHaveLength(0)
  })

  it('compares the chosen candidates side by side', async () => {
    renderAt('/recruiter/applications/compare?ids=11,12')
    expect(await screen.findByRole('table', { name: /Side-by-side comparison/ })).toBeInTheDocument()
    expect(h.calls).toEqual([['11', '12']])
    expect(screen.getByRole('link', { name: 'Asha Rao' })).toHaveAttribute('href', '/recruiter/applications/11')
    expect(screen.getByRole('link', { name: 'Wes Weak' })).toHaveAttribute('href', '/recruiter/applications/12')
    expect(screen.getByText('Missing: SQL')).toBeInTheDocument()
  })

  it('marks the best value in each row, with a text cue as well as colour', async () => {
    renderAt('/recruiter/applications/compare?ids=11,12')
    const table = await screen.findByRole('table')
    const cgpa = within(table).getByRole('row', { name: /^CGPA/ })
    expect(within(cgpa).getByText('9.1', { exact: false }).closest('td')).toHaveTextContent('(best)')
    expect(within(cgpa).getByText('7.2').closest('td')).not.toHaveTextContent('(best)')
    // fewer backlogs is better
    const backlogs = within(table).getByRole('row', { name: /^Active backlogs/ })
    const cells = within(backlogs).getAllByRole('cell')
    expect(cells[0]).toHaveTextContent('(best)')
    expect(cells[1]).not.toHaveTextContent('(best)')
  })

  it('does not highlight a row where everyone is equal', async () => {
    renderAt('/recruiter/applications/compare?ids=11,12')
    const table = await screen.findByRole('table')
    const resume = within(table).getByRole('row', { name: /^Resume/ })
    within(resume).getAllByRole('cell').forEach((c) => expect(c).not.toHaveTextContent('(best)'))
  })

  it('breaks the match down by the criteria that count, leaving out weight-0 ones', async () => {
    renderAt('/recruiter/applications/compare?ids=11,12')
    const table = await screen.findByRole('table')
    expect(within(table).getByRole('rowheader', { name: 'Relevant skills (60%)' })).toBeInTheDocument()
    expect(within(table).getByRole('rowheader', { name: 'Project relevance (40%)' })).toBeInTheDocument()
    expect(within(table).queryByRole('rowheader', { name: /Assessment performance/ })).not.toBeInTheDocument()
  })

  it('shows the server\'s message when candidates cannot be compared', async () => {
    h.fail = Object.assign(new Error('x'), { response: { status: 400, data: { message: 'Candidates can only be compared for the same job.' } } })
    renderAt('/recruiter/applications/compare?ids=11,12')
    expect(await screen.findByText('Candidates can only be compared for the same job.')).toBeInTheDocument()
  })
})
