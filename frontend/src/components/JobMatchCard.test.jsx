import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import JobMatchCard from './JobMatchCard'

const match = (over = {}) => ({
  jobId: 3, score: 72, verdict: 'GOOD',
  matched: [{ name: 'Java', required: true }, { name: 'SQL', required: true }],
  missing: [{ name: 'Spring Boot', required: true }, { name: 'Docker', required: true }],
  bonus: [{ name: 'Kubernetes', required: false }],
  eligibility: 'ELIGIBLE', headline: 'You match 4 of 6 required skills.',
  tips: ['Add Spring Boot to your skills once you have used it in a project.', 'Upload a resume.', 'Add a project.', 'Add a certification.', 'A fifth tip that must not show.'],
  practiceTopics: ['Coding & Technical', 'Logical Reasoning'], ...over,
})
const renderCard = (props) => render(<MemoryRouter><JobMatchCard {...props} /></MemoryRouter>)

describe('JobMatchCard', () => {
  it('shows the score ring, the verdict badge and the headline', () => {
    renderCard({ match: match() })
    expect(screen.getByRole('heading', { name: 'Your match' })).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Match score' })).toHaveAttribute('aria-valuenow', '72')
    expect(screen.getByText('Good match')).toBeInTheDocument()
    expect(screen.getByText('You match 4 of 6 required skills.')).toBeInTheDocument()
  })

  it.each([['STRONG', 'Strong match'], ['GOOD', 'Good match'], ['PARTIAL', 'Partial match'], ['LOW', 'Low match']])('labels a %s verdict', (verdict, label) => {
    renderCard({ match: match({ verdict }) })
    expect(screen.getByText(label)).toBeInTheDocument()
  })

  it('lists matched skills (green), missing required skills (amber, each a link to add it) and bonus skills', () => {
    renderCard({ match: match() })
    const have = screen.getByRole('list', { name: 'Skills you have' })
    expect(within(have).getAllByRole('listitem').map((li) => li.textContent.trim())).toEqual(['Java', 'SQL'])
    expect(have.firstChild.className).toMatch(/emerald/)
    const missing = screen.getByRole('list', { name: 'Required skills to add' })
    expect(within(missing).getAllByRole('link').map((a) => a.textContent.trim())).toEqual(['Spring Boot', 'Docker'])
    expect(within(missing).getByRole('link', { name: 'Add Docker to your skills' })).toHaveAttribute('href', '/student/skills')
    expect(missing.querySelector('a').className).toMatch(/amber/)
    expect(within(screen.getByRole('list', { name: 'Bonus skills you have' })).getByText('Kubernetes')).toBeInTheDocument()
  })

  it('shows at most 4 tips as a checklist', () => {
    renderCard({ match: match() })
    const tips = within(screen.getByRole('list', { name: 'Tips' })).getAllByRole('listitem')
    expect(tips).toHaveLength(4)
    expect(screen.queryByText(/fifth tip/)).not.toBeInTheDocument()
  })

  it('links "Practice for this job" to practice with the suggested topics pre-selected, and "Add skills" to the skills page', () => {
    renderCard({ match: match() })
    expect(screen.getByRole('link', { name: /Practice for this job/ })).toHaveAttribute('href', '/student/practice?topics=Coding%20%26%20Technical%2CLogical%20Reasoning')
    expect(screen.getByRole('link', { name: /Add skills/ })).toHaveAttribute('href', '/student/skills')
  })

  it('links practice without topics when there are none, and hides empty sections', () => {
    renderCard({ match: match({ practiceTopics: [], matched: [], missing: [], bonus: [], tips: [], score: 20, verdict: 'LOW' }) })
    expect(screen.getByRole('link', { name: /Practice for this job/ })).toHaveAttribute('href', '/student/practice')
    for (const name of ['Skills you have', 'Required skills to add', 'Bonus skills you have', 'Tips']) expect(screen.queryByRole('list', { name })).not.toBeInTheDocument()
  })

  it('shows a skeleton while loading', () => {
    renderCard({ match: null, loading: true })
    expect(screen.getByRole('status', { name: 'Checking your match' })).toBeInTheDocument()
    expect(screen.queryByText('Your match')).not.toBeInTheDocument()
  })

  it('renders nothing at all when there is no answer (a failed request is silent)', () => {
    const { container } = renderCard({ match: null })
    expect(container).toBeEmptyDOMElement()
  })
})
