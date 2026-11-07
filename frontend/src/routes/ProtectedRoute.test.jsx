import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import ProtectedRoute from './ProtectedRoute'
import PublicOnlyRoute from './PublicOnlyRoute'

let mockAuth = { user: null, loading: false }
vi.mock('../context/AuthContext', () => ({ useAuth: () => mockAuth }))

function renderAt(path, roles) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<div>login page</div>} />
        <Route path="/forbidden" element={<div>forbidden page</div>} />
        <Route path="/student" element={<div>student dashboard</div>} />
        <Route element={<ProtectedRoute roles={roles} />}>
          <Route path="/secret" element={<div>secret content</div>} />
        </Route>
        <Route element={<PublicOnlyRoute />}>
          <Route path="/public" element={<div>public form</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

describe('ProtectedRoute', () => {
  it('shows a spinner while the session is loading, not the content', () => {
    mockAuth = { user: null, loading: true }
    renderAt('/secret', ['ADMIN'])
    expect(screen.queryByText('secret content')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toBeInTheDocument()
  })

  it('redirects anonymous visitors to login', () => {
    mockAuth = { user: null, loading: false }
    renderAt('/secret', ['ADMIN'])
    expect(screen.getByText('login page')).toBeInTheDocument()
  })

  it('sends a signed-in user with the wrong role to the forbidden page', () => {
    mockAuth = { user: { role: 'STUDENT', fullName: 'A B' }, loading: false }
    renderAt('/secret', ['ADMIN'])
    expect(screen.getByText('forbidden page')).toBeInTheDocument()
  })

  it('renders content for an allowed role', () => {
    mockAuth = { user: { role: 'ADMIN', fullName: 'A B' }, loading: false }
    renderAt('/secret', ['ADMIN'])
    expect(screen.getByText('secret content')).toBeInTheDocument()
  })
})

describe('PublicOnlyRoute', () => {
  it('lets anonymous visitors see the form', () => {
    mockAuth = { user: null, loading: false }
    renderAt('/public')
    expect(screen.getByText('public form')).toBeInTheDocument()
  })

  it('redirects a signed-in user to their own dashboard', () => {
    mockAuth = { user: { role: 'STUDENT', fullName: 'A B' }, loading: false }
    renderAt('/public')
    expect(screen.getByText('student dashboard')).toBeInTheDocument()
  })
})
