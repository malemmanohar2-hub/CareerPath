import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CriteriaModal from './CriteriaModal'

const h = vi.hoisted(() => ({ saved: [], fail: null, loadFail: null }))

vi.mock('../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: () => {}, info: () => {} }) }))
vi.mock('../services/reviewService', () => ({
  reviewService: {
    criteria: async () => {
      if (h.loadFail) throw h.loadFail
      return { jobId: 3, isDefault: true, criteria: [
        { code: 'RELEVANT_SKILLS', label: 'Relevant skills', weight: 40, autoScored: true },
        { code: 'PROJECT_RELEVANCE', label: 'Project relevance', weight: 25, autoScored: true },
        { code: 'INTERNSHIP_EXPERIENCE', label: 'Internships and experience', weight: 15, autoScored: true },
        { code: 'ASSESSMENT_PERFORMANCE', label: 'Assessment performance', weight: 0, autoScored: false },
        { code: 'RESUME_COMPLETENESS', label: 'Profile and resume completeness', weight: 20, autoScored: true },
      ] }
    },
    saveCriteria: async (jobId, weights) => { if (h.fail) throw h.fail; h.saved.push([jobId, weights]); return {} },
  },
}))

const open = async () => {
  const onClose = vi.fn()
  const onSaved = vi.fn()
  render(<CriteriaModal jobId={3} jobTitle="Backend Engineer" onClose={onClose} onSaved={onSaved} />)
  await screen.findByLabelText('Relevant skills')
  return { onClose, onSaved }
}

describe('CriteriaModal', () => {
  beforeEach(() => { h.saved.length = 0; h.fail = null; h.loadFail = null })

  it('loads the current weights and starts with a valid total', async () => {
    await open()
    expect(screen.getByLabelText('Relevant skills')).toHaveValue(40)
    expect(screen.getByLabelText(/^Assessment performance/)).toHaveValue(0)
    expect(screen.getByRole('status')).toHaveTextContent('Total: 100%')
    expect(screen.getByRole('button', { name: 'Save criteria' })).toBeEnabled()
    expect(screen.getByText('You enter this score yourself')).toBeInTheDocument()
  })

  it('shows how far the total is from 100 and blocks saving until it is exact', async () => {
    const user = userEvent.setup()
    await open()
    const skills = screen.getByLabelText('Relevant skills')
    await user.clear(skills)
    await user.type(skills, '30')
    expect(screen.getByRole('status')).toHaveTextContent('Total: 90% (10 to go)')
    expect(screen.getByRole('button', { name: 'Save criteria' })).toBeDisabled()
    await user.clear(skills)
    await user.type(skills, '55')
    expect(screen.getByRole('status')).toHaveTextContent('Total: 115% (15 too much)')
    expect(screen.getByRole('button', { name: 'Save criteria' })).toBeDisabled()
  })

  it('treats an empty box as zero in the total and still blocks saving', async () => {
    const user = userEvent.setup()
    await open()
    await user.clear(screen.getByLabelText('Relevant skills'))
    expect(screen.getByRole('status')).toHaveTextContent('Total: 60%')
    expect(screen.getByRole('button', { name: 'Save criteria' })).toBeDisabled()
  })

  it('refuses fractional and negative weights even if the total happens to be 100', async () => {
    const user = userEvent.setup()
    await open()
    const skills = screen.getByLabelText('Relevant skills')
    await user.clear(skills)
    await user.type(skills, '40.5')
    const rest = screen.getByLabelText(/^Assessment performance/)
    await user.clear(rest)
    await user.type(rest, '-0.5')
    expect(screen.getByRole('button', { name: 'Save criteria' })).toBeDisabled()
  })

  it('saves numeric weights for the job and closes', async () => {
    const user = userEvent.setup()
    const { onClose, onSaved } = await open()
    const assessment = screen.getByLabelText(/^Assessment performance/)
    await user.clear(assessment)
    await user.type(assessment, '20')
    const skills = screen.getByLabelText('Relevant skills')
    await user.clear(skills)
    await user.type(skills, '20')
    await user.click(screen.getByRole('button', { name: 'Save criteria' }))
    await waitFor(() => expect(h.saved).toHaveLength(1))
    expect(h.saved[0][0]).toBe(3)
    expect(h.saved[0][1]).toEqual({ RELEVANT_SKILLS: 20, PROJECT_RELEVANCE: 25, INTERNSHIP_EXPERIENCE: 15, ASSESSMENT_PERFORMANCE: 20, RESUME_COMPLETENESS: 20 })
    expect(typeof h.saved[0][1].RELEVANT_SKILLS).toBe('number')
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onSaved).toHaveBeenCalled()
  })

  it('"Use defaults" restores 40 / 25 / 15 / 0 / 20', async () => {
    const user = userEvent.setup()
    await open()
    const skills = screen.getByLabelText('Relevant skills')
    await user.clear(skills)
    await user.type(skills, '10')
    await user.click(screen.getByRole('button', { name: 'Use defaults' }))
    expect(screen.getByLabelText('Relevant skills')).toHaveValue(40)
    expect(screen.getByRole('status')).toHaveTextContent('Total: 100%')
  })

  it('stays open and shows the server\'s message when saving fails', async () => {
    h.fail = Object.assign(new Error('x'), { response: { status: 400, data: { message: 'The weights must add up to 100 (they add up to 99).' } } })
    const user = userEvent.setup()
    const { onClose } = await open()
    await user.click(screen.getByRole('button', { name: 'Save criteria' }))
    expect(await screen.findByText(/they add up to 99/)).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('shows an error instead of a form when the criteria cannot be loaded', async () => {
    h.loadFail = Object.assign(new Error('x'), { response: { status: 404, data: { message: 'Job not found.' } } })
    render(<CriteriaModal jobId={9} jobTitle="Ghost job" onClose={() => {}} />)
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText('Job not found.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Save criteria' })).toBeDisabled()
  })
})
