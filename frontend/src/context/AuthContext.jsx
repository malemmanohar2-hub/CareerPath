import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { authService } from '../services/authService'
import { setSessionExpiredHandler } from '../services/api'
import { hasSessionHint } from '../utils/session'

const AuthContext = createContext(null)

/**
 * The server is the only source of truth for "who is logged in". The user (and role) is loaded from
 * GET /auth/me and kept in memory only; nothing about identity is trusted from localStorage.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    if (!hasSessionHint()) {
      // never logged in on this browser: no network calls, no console noise
      setLoading(false)
      return undefined
    }
    authService
      .session() // always 200, so an expired access token is not logged as a failed request
      .then((s) => (s.authenticated ? s.user : authService.refresh())) // refresh cookie may still be valid
      .then((u) => !cancelled && setUser(u))
      .catch(() => !cancelled && setUser(null))
      .finally(() => !cancelled && setLoading(false))
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    setSessionExpiredHandler(() => setUser(null)) // refresh failed -> back to login
  }, [])

  const login = useCallback(async (credentials) => {
    const u = await authService.login(credentials)
    setUser(u)
    return u
  }, [])

  const logout = useCallback(async () => {
    try {
      await authService.logout()
    } finally {
      setUser(null)
    }
  }, [])

  const value = useMemo(() => ({ user, loading, login, logout }), [user, loading, login, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
