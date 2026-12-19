import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Login from './Login'

// A plain function (not vi.fn) records calls: vi.fn's result tracking reports handled rejections as test errors.
const h = vi.hoisted(() => ({ calls: [], impl: async () => ({}) }))
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ login: (...args) => { h.calls.push(args); return h.impl(...args) } }),
}))
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: () => { }, error: () => { } }) }))
vi.mock('../../services/authService', () => ({ authService: { resendVerification: async () => ({}) } }))

function setup() {
  render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/student" element={<div>student home</div>} />
        <Route path="/admin" element={<div>admin home</div>} />
      </Routes>
    </MemoryRouter>,
  )
  return userEvent.setup()
}

const apiError = (status, message) => Object.assign(new Error(message), { response: { status, data: { message } } })

async function fillAndSubmit(user, email = 'asha@college.edu', password = 'Str0ng!Passw0rd') {
  await user.type(screen.getByLabelText('Email or Mobile Number'), email)
  await user.type(screen.getByLabelText('Password'), password)
  await user.click(screen.getByRole('button', { name: 'Log in' }))
}

describe('Login page', () => {
  beforeEach(() => { h.calls.length = 0 })

  it('validates required fields before calling the server', async () => {
    const user = setup()
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByText('Email or mobile number is required')).toBeInTheDocument()
    expect(screen.getByText('Password is required')).toBeInTheDocument()
    expect(h.calls).toHaveLength(0)
  })

  it('rejects a malformed email or invalid mobile number', async () => {
    const user = setup()
    await fillAndSubmit(user, 'not-an-email', 'whatever')
    expect(await screen.findByText('Enter a valid 10-digit mobile number or email address')).toBeInTheDocument()
    expect(h.calls).toHaveLength(0)
  })

  it('allows logging in with a 10-digit mobile number', async () => {
    h.impl = async () => ({ role: 'STUDENT' })
    const user = setup()
    await fillAndSubmit(user, '9876543210')
    await waitFor(() => expect(h.calls).toHaveLength(1))
    expect(h.calls[0][0]).toEqual({ email: '9876543210', password: 'Str0ng!Passw0rd', role: 'STUDENT' })
    expect(await screen.findByText('student home')).toBeInTheDocument()
  })

  it('sends the selected role tab with the credentials and redirects by the SERVER role', async () => {
    h.impl = async () => ({ role: 'STUDENT' })
    const user = setup()
    await fillAndSubmit(user)
    await waitFor(() => expect(h.calls).toHaveLength(1))
    expect(h.calls[0][0]).toEqual({ email: 'asha@college.edu', password: 'Str0ng!Passw0rd', role: 'STUDENT' })
    expect(await screen.findByText('student home')).toBeInTheDocument()
  })

  it('switches role tab and sends that role', async () => {
    h.impl = async () => ({ role: 'ADMIN' })
    const user = setup()
    await user.click(screen.getByRole('tab', { name: /Placement Officer/ }))
    await fillAndSubmit(user, 'admin@example.com')
    await waitFor(() => expect(h.calls).toHaveLength(1))
    expect(h.calls[0][0].role).toBe('ADMIN')
    expect(await screen.findByText('admin home')).toBeInTheDocument()
  })

  it('shows the server error for bad credentials', async () => {
    h.impl = async () => { throw apiError(401, 'Invalid email or password.') }
    const user = setup()
    await fillAndSubmit(user, 'asha@college.edu', 'wrong-password')
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password.')
  })

  it('offers to resend verification when the account is unverified', async () => {
    h.impl = async () => { throw apiError(403, 'Please verify your email before logging in.') }
    const user = setup()
    await fillAndSubmit(user)
    expect(await screen.findByRole('button', { name: 'Resend verification email' })).toBeInTheDocument()
  })

  it('toggles password visibility', async () => {
    const user = setup()
    const input = screen.getByLabelText('Password')
    expect(input).toHaveAttribute('type', 'password')
    await user.click(screen.getByRole('button', { name: 'Show password' }))
    expect(input).toHaveAttribute('type', 'text')
    await user.click(screen.getByRole('button', { name: 'Hide password' }))
    expect(input).toHaveAttribute('type', 'password')
  })
})
