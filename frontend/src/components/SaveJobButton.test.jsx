import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SaveJobButton from './SaveJobButton'

const h = vi.hoisted(() => ({ calls: [], fail: null, gate: null, toasts: [] }))

vi.mock('../context/ToastContext', () => ({ useToast: () => ({ success: (m) => h.toasts.push(['ok', m]), error: (m) => h.toasts.push(['err', m]), info: () => {} }) }))
vi.mock('../services/jobService', () => ({
  studentJobService: {
    save: async (id) => { h.calls.push(['save', id]); if (h.gate) await h.gate; if (h.fail) throw h.fail },
    unsave: async (id) => { h.calls.push(['unsave', id]); if (h.gate) await h.gate; if (h.fail) throw h.fail },
  },
}))

describe('SaveJobButton', () => {
  beforeEach(() => { h.calls.length = 0; h.fail = null; h.gate = null; h.toasts.length = 0 })

  it('names the job it will save and reports the change', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<SaveJobButton jobId={7} title="Data Analyst" onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: 'Save Data Analyst' }))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(true))
    expect(h.calls).toEqual([['save', 7]])
    expect(h.toasts).toContainEqual(['ok', 'Job saved.'])
    expect(screen.getByRole('button', { name: 'Remove Data Analyst from saved jobs' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('unsaves a saved job', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<SaveJobButton jobId={7} title="Data Analyst" saved onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: 'Remove Data Analyst from saved jobs' }))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(false))
    expect(h.calls).toEqual([['unsave', 7]])
  })

  it('flips at once, ignores a second click while saving, and settles when done', async () => {
    const user = userEvent.setup()
    let release
    h.gate = new Promise((r) => { release = r })
    render(<SaveJobButton jobId={7} title="Data Analyst" />)
    await user.click(screen.getByRole('button', { name: 'Save Data Analyst' }))
    expect(screen.getByRole('button', { name: /Remove Data Analyst/ })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: /Remove Data Analyst/ }))
    release()
    await waitFor(() => expect(screen.getByRole('button', { name: /Remove Data Analyst/ })).toBeEnabled())
    expect(h.calls).toEqual([['save', 7]])
  })

  it('goes back and shows the server message when saving fails', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    h.fail = Object.assign(new Error('x'), { response: { status: 404, data: { message: 'Job not found.' } } })
    render(<SaveJobButton jobId={7} title="Data Analyst" onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: 'Save Data Analyst' }))
    await waitFor(() => expect(h.toasts).toContainEqual(['err', 'Job not found.']))
    expect(screen.getByRole('button', { name: 'Save Data Analyst' })).toHaveAttribute('aria-pressed', 'false')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('follows the saved flag when the parent changes it', () => {
    const { rerender } = render(<SaveJobButton jobId={7} title="Data Analyst" saved={false} />)
    rerender(<SaveJobButton jobId={7} title="Data Analyst" saved />)
    expect(screen.getByRole('button', { name: /Remove Data Analyst/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('has a labelled button form for the detail page', () => {
    const { rerender } = render(<SaveJobButton variant="button" jobId={7} saved={false} />)
    expect(screen.getByRole('button', { name: 'Save job' })).toBeInTheDocument()
    rerender(<SaveJobButton variant="button" jobId={7} saved />)
    expect(screen.getByRole('button', { name: 'Saved' })).toBeInTheDocument()
  })
})
