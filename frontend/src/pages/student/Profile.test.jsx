import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Profile from './Profile'

const h = vi.hoisted(() => ({ profile: null, saved: [] }))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: () => {}, info: () => {} }) }))
vi.mock('../../services/studentService', () => ({
  studentService: {
    profile: async () => h.profile,
    updateProfile: async (body) => { h.saved.push(body); return h.profile },
    academics: async () => [],
    photoBlob: async () => new Blob(),
    uploadPhoto: async () => ({}),
    addAcademic: async () => ({}),
    updateAcademic: async () => ({}),
    deleteAcademic: async () => {},
  },
}))

const profile = (over = {}) => ({
  fullName: 'Ananya Reddy', email: 'ananya@college.edu', phone: '9876543210', address: 'Hyderabad', university: 'JNTU',
  collegeName: 'Demo College', rollNumber: '21CS001', department: 'Information Technology', academicYear: 3, graduationYear: 2026,
  cgpa: 8.4, activeBacklogs: 0, backlogHistory: 1, githubUrl: 'https://github.com/ananya', linkedinUrl: '', summary: 'Backend developer', achievements: '',
  hasPhoto: false, profileCompletion: 80, enrollmentStatus: 'VERIFIED', ...over,
})

describe('Student Profile page', () => {
  beforeEach(() => { h.profile = profile(); h.saved.length = 0 })

  it('shows the saved values the moment the fields appear, so nothing typed can be overwritten later', async () => {
    render(<Profile />)
    // No waiting after the field is found: it must already hold the saved value.
    const name = await screen.findByLabelText('Full name')
    expect(name).toHaveValue('Ananya Reddy')
    expect(screen.getByLabelText('Phone number')).toHaveValue('9876543210')
    expect(screen.getByLabelText('Department')).toHaveValue('Information Technology')
    expect(screen.getByLabelText('CGPA (out of 10)')).toHaveValue(8.4)
    expect(screen.getByLabelText('Professional summary')).toHaveValue('Backend developer')
  })

  it('keeps a department saved under another spelling selectable instead of showing a blank box', async () => {
    const user = userEvent.setup()
    h.profile = profile({ department: 'Electronics and Communication' })
    render(<Profile />)
    const select = await screen.findByLabelText('Department')
    expect(select).toHaveValue('Electronics and Communication')
    expect(select).toHaveDisplayValue('Electronics and Communication')
    // The regular list is still offered, and saving does not demand a re-pick.
    expect(screen.getByRole('option', { name: 'Electronics & Communication' })).toBeInTheDocument()
    await user.type(screen.getByLabelText('Address'), ' Road 1')
    await user.click(screen.getByRole('button', { name: 'Save profile' }))
    await waitFor(() => expect(h.saved).toHaveLength(1))
    expect(h.saved[0].department).toBe('Electronics and Communication')
  })

  it('does not add an extra option when the department is one of the standard ones', async () => {
    render(<Profile />)
    const select = await screen.findByLabelText('Department')
    const names = Array.from(select.querySelectorAll('option')).map((o) => o.textContent)
    expect(names.filter((n) => n === 'Information Technology')).toHaveLength(1)
    expect(select).toHaveValue('Information Technology')
  })

  it('only enables Save once something has changed, and sends the edited value', async () => {
    const user = userEvent.setup()
    render(<Profile />)
    const name = await screen.findByLabelText('Full name')
    expect(screen.getByRole('button', { name: 'Save profile' })).toBeDisabled()
    await user.clear(name)
    await user.type(name, 'Ananya R')
    expect(screen.getByRole('button', { name: 'Save profile' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Save profile' }))
    await waitFor(() => expect(h.saved).toHaveLength(1))
    expect(h.saved[0].fullName).toBe('Ananya R')
    expect(h.saved[0].linkedinUrl).toBeNull()
  })

  it('refreshes the fields with the server answer after saving', async () => {
    const user = userEvent.setup()
    render(<Profile />)
    const name = await screen.findByLabelText('Full name')
    await user.clear(name)
    await user.type(name, '  Ananya R  ')
    h.profile = profile({ fullName: 'Ananya R' })
    await user.click(screen.getByRole('button', { name: 'Save profile' }))
    await waitFor(() => expect(screen.getByLabelText('Full name')).toHaveValue('Ananya R'))
  })

  it('refuses a profile with an invalid link', async () => {
    const user = userEvent.setup()
    render(<Profile />)
    const git = await screen.findByLabelText('GitHub profile')
    await user.clear(git)
    await user.type(git, 'javascript:alert(1)')
    await user.click(screen.getByRole('button', { name: 'Save profile' }))
    expect(await screen.findByText('Must start with http:// or https://')).toBeInTheDocument()
    expect(h.saved).toHaveLength(0)
  })
})
