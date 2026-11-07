import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider, useAuth } from './AuthContext'

const h = vi.hoisted(() => ({ session: [], refresh: [], sessionImpl: async () => ({}), refreshImpl: async () => ({}) }))
vi.mock('../services/authService', () => ({
  authService: {
    session: (...a) => { h.session.push(a); return h.sessionImpl() },
    refresh: (...a) => { h.refresh.push(a); return h.refreshImpl() },
    login: async () => ({}),
    logout: async () => ({}),
  },
}))

function Probe() {
  const { user, loading } = useAuth()
  return <div>{loading ? 'loading' : user ? `user:${user.fullName}` : 'anonymous'}</div>
}

const setHint = (on) => { document.cookie = on ? 'ch_session=1; path=/' : 'ch_session=; path=/; max-age=0' }

describe('AuthProvider session bootstrap', () => {
  beforeEach(() => { h.session.length = 0; h.refresh.length = 0; setHint(false) })
  afterEach(() => setHint(false))

  it('makes NO network calls for a visitor without the session hint', async () => {
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('anonymous')).toBeInTheDocument()
    expect(h.session).toHaveLength(0)
    expect(h.refresh).toHaveLength(0)
  })

  it('uses the user from the session probe when authenticated', async () => {
    setHint(true)
    h.sessionImpl = async () => ({ authenticated: true, user: { fullName: 'Asha' } })
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('user:Asha')).toBeInTheDocument()
    expect(h.refresh).toHaveLength(0)
  })

  it('falls back to refresh when the access token has expired (probe says not authenticated)', async () => {
    setHint(true)
    h.sessionImpl = async () => ({ authenticated: false })
    h.refreshImpl = async () => ({ fullName: 'Ravi' })
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('user:Ravi')).toBeInTheDocument()
    await waitFor(() => expect(h.refresh).toHaveLength(1))
  })

  it('ends up anonymous when the probe says no and refresh fails', async () => {
    setHint(true)
    h.sessionImpl = async () => ({ authenticated: false })
    h.refreshImpl = async () => { throw new Error('401') }
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('anonymous')).toBeInTheDocument()
  })

  it('ends up anonymous when the probe itself fails (server down)', async () => {
    setHint(true)
    h.sessionImpl = async () => { throw new Error('network') }
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('anonymous')).toBeInTheDocument()
    expect(h.refresh).toHaveLength(0)
  })
})
