import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SkillsInDemand from './SkillsInDemand'

const h = vi.hoisted(() => ({ data: null, fail: false, pending: false }))
vi.mock('../services/jobService', () => ({
  studentJobService: { skillInsights: async () => { if (h.pending) return new Promise(() => {}); if (h.fail) throw new Error('boom'); return h.data } },
}))

const insights = () => ({
  openJobs: 6, yourSkillCount: 7,
  inDemand: [{ skill: 'Java', jobs: 4, have: true }, { skill: 'Docker', jobs: 3, have: false }, { skill: 'SQL', jobs: 1, have: true }],
  gaps: [{ skill: 'Docker', jobs: 3 }, { skill: 'Communication', jobs: 1 }],
  strengths: [{ skill: 'Java', jobs: 4 }],
})
const renderIt = () => render(<MemoryRouter><SkillsInDemand /></MemoryRouter>)

beforeEach(() => { h.data = insights(); h.fail = false; h.pending = false })

describe('SkillsInDemand', () => {
  it('shows the most wanted skills as bars with the count of jobs', async () => {
    renderIt()
    expect(await screen.findByRole('heading', { name: /Skills in demand/ })).toBeInTheDocument()
    const bars = within(screen.getByRole('list', { name: 'Most wanted skills' })).getAllByRole('listitem')
    expect(bars).toHaveLength(3)
    expect(within(bars[0]).getByText('Java')).toBeInTheDocument()
    expect(within(bars[0]).getByText('4 jobs')).toBeInTheDocument()
    expect(within(bars[2]).getByText('1 job')).toBeInTheDocument()
    expect(within(bars[0]).getByRole('meter', { name: 'Java: 4 jobs' })).toHaveAttribute('aria-valuenow', '4')
    expect(screen.getByText(/6 open jobs/)).toBeInTheDocument()
  })

  it('ticks the skills the student has, and only those', async () => {
    renderIt()
    const bars = within(await screen.findByRole('list', { name: 'Most wanted skills' })).getAllByRole('listitem')
    expect(within(bars[0]).getByText('You have this')).toBeInTheDocument()
    expect(within(bars[1]).queryByText('You have this')).not.toBeInTheDocument()
    expect(within(bars[2]).getByText('You have this')).toBeInTheDocument()
  })

  it('lists the gaps with links to practice (right topic) and to the skills page', async () => {
    renderIt()
    const gaps = within(await screen.findByRole('list', { name: 'Skill gaps' })).getAllByRole('listitem')
    expect(gaps).toHaveLength(2)
    expect(within(gaps[0]).getByRole('link', { name: 'Practise Coding & Technical for Docker' })).toHaveAttribute('href', '/student/practice?topics=Coding%20%26%20Technical')
    expect(within(gaps[1]).getByRole('link', { name: 'Practise Verbal Ability for Communication' })).toHaveAttribute('href', '/student/practice?topics=Verbal%20Ability')
    expect(within(gaps[0]).getByRole('link', { name: 'Add Docker to your skills' })).toHaveAttribute('href', '/student/skills')
    expect(screen.getByRole('heading', { name: 'Skill gaps to close' })).toBeInTheDocument()
  })

  it('omits the gaps block when there are no gaps', async () => {
    h.data = { ...insights(), gaps: [] }
    renderIt()
    await screen.findByRole('list', { name: 'Most wanted skills' })
    expect(screen.queryByRole('heading', { name: 'Skill gaps to close' })).not.toBeInTheDocument()
  })

  it('shows a skeleton while loading', () => {
    h.pending = true
    renderIt()
    expect(document.querySelector('.skeleton')).not.toBeNull()
    expect(screen.queryByText('Skills in demand')).not.toBeInTheDocument()
  })

  it('shows nothing when the request fails or there are no open jobs', async () => {
    h.fail = true
    const first = renderIt()
    await vi.waitFor(() => expect(first.container.querySelector('.skeleton')).toBeNull())
    expect(first.container).toBeEmptyDOMElement()
    first.unmount()
    h.fail = false
    h.data = { openJobs: 0, yourSkillCount: 0, inDemand: [], gaps: [], strengths: [] }
    const second = renderIt()
    await vi.waitFor(() => expect(second.container.querySelector('.skeleton')).toBeNull())
    expect(second.container).toBeEmptyDOMElement()
  })
})
