import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import JobForm, { toRequest } from './JobForm'

const futureLocal = () => {
  const d = new Date(Date.now() + 10 * 86400000)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T10:00`
}

async function fillBasics(user, overrides = {}) {
  await user.type(screen.getByLabelText('Job title'), overrides.title ?? 'Backend Engineer')
  await user.type(screen.getByLabelText('Job description'), 'Build services.')
  const deadline = screen.getByLabelText('Application deadline')
  await user.clear(deadline)
  await user.type(deadline, overrides.deadline ?? futureLocal())
}

describe('JobForm', () => {
  it('blocks submission and shows errors when required fields are empty', async () => {
    const onSubmit = vi.fn()
    const user = userEvent.setup()
    render(<JobForm onSubmit={onSubmit} submitting={null} />)
    await user.click(screen.getByRole('button', { name: 'Save as draft' }))
    expect(await screen.findByText('Title is required')).toBeInTheDocument()
    expect(screen.getByText('Description is required')).toBeInTheDocument()
    expect(screen.getByText('Deadline is required')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('rejects a deadline in the past and a maximum salary below the minimum', async () => {
    const onSubmit = vi.fn()
    const user = userEvent.setup()
    render(<JobForm onSubmit={onSubmit} submitting={null} />)
    await fillBasics(user, { deadline: '2020-01-01T10:00' })
    await user.type(screen.getByLabelText('Minimum salary (LPA)'), '10')
    await user.type(screen.getByLabelText('Maximum salary (LPA)'), '5')
    await user.click(screen.getByRole('button', { name: 'Save as draft' }))
    expect(await screen.findByText('The deadline must be in the future')).toBeInTheDocument()
    expect(screen.getByText('Cannot be lower than the minimum')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('submits a clean request body with the chosen intent', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    const user = userEvent.setup()
    render(<JobForm onSubmit={onSubmit} submitting={null} />)
    await fillBasics(user)
    await user.type(screen.getByLabelText('Required skills'), 'Java{Enter}')
    await user.click(screen.getByLabelText('Information Technology'))
    await user.click(screen.getByRole('button', { name: 'Add round' }))
    await user.click(screen.getByRole('button', { name: 'Save & publish' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    const [body, intent] = onSubmit.mock.calls[0]
    expect(intent).toBe('publish')
    expect(body).toMatchObject({
      title: 'Backend Engineer', jobType: 'FULL_TIME', workMode: 'ONSITE', minCgpa: 0, maxActiveBacklogs: 0, openings: 1,
      location: null, salaryMinLpa: null, graduationYear: null, requiredSkills: ['Java'], allowedDepartments: ['Information Technology'],
      rounds: [{ roundType: 'TECHNICAL', description: null }],
    })
    expect(body.applicationDeadline).toMatch(/Z$/)
  })

  it('locks the eligibility criteria and says why when students have already applied', () => {
    render(<JobForm onSubmit={() => {}} submitting={null} lockedCriteria job={{
      title: 'T', description: 'D', jobType: 'FULL_TIME', location: '', workMode: 'ONSITE', salaryMinLpa: null, salaryMaxLpa: null, minCgpa: 7.5,
      maxActiveBacklogs: 0, graduationYear: 2026, allowedDepartments: [], openings: 1, applicationDeadline: new Date(Date.now() + 86400000).toISOString(),
      requiredSkills: ['Java'], preferredSkills: [], rounds: [],
    }} mode="edit" />)
    expect(screen.getByText('Eligibility criteria are locked')).toBeInTheDocument()
    expect(screen.getByLabelText('Minimum CGPA (0-10)')).toBeDisabled()
    expect(screen.getByLabelText('Job title')).not.toBeDisabled()
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument()
  })

  it('attaches server field errors to their inputs without throwing', async () => {
    const err = Object.assign(new Error('x'), { response: { status: 400, data: { message: 'bad', fieldErrors: [{ field: 'applicationDeadline', message: 'The application deadline must be in the future.' }] } } })
    const onSubmit = vi.fn().mockRejectedValue(err)
    const user = userEvent.setup()
    render(<JobForm onSubmit={onSubmit} submitting={null} />)
    await fillBasics(user)
    await user.click(screen.getByRole('button', { name: 'Save as draft' }))
    expect(await screen.findByText('The application deadline must be in the future.')).toBeInTheDocument()
  })
})

describe('toRequest', () => {
  it('converts form strings to typed values and nulls', () => {
    const body = toRequest({
      title: ' T ', description: ' D ', jobType: 'INTERNSHIP', location: '  ', workMode: 'REMOTE', salaryMinLpa: '3.5', salaryMaxLpa: '', minCgpa: '7',
      maxActiveBacklogs: '1', graduationYear: '2026', allowedDepartments: ['A'], openings: '4', deadline: '2030-01-01T10:00',
      requiredSkills: ['Java'], preferredSkills: [], rounds: [{ roundType: 'HR', description: '  ' }],
    })
    expect(body).toMatchObject({ title: 'T', description: 'D', location: null, salaryMinLpa: 3.5, salaryMaxLpa: null, minCgpa: 7, maxActiveBacklogs: 1, graduationYear: 2026, openings: 4 })
    expect(body.rounds).toEqual([{ roundType: 'HR', description: null }])
  })
})
