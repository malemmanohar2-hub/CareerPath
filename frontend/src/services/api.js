import axios from 'axios'

/**
 * One axios instance for the whole app.
 *  - Auth lives in HttpOnly cookies set by the backend, so there is no token handling in JavaScript.
 *  - axios copies the XSRF-TOKEN cookie into the X-XSRF-TOKEN header on state-changing requests.
 *  - A 401 on a normal request triggers exactly one silent refresh, then the request is retried.
 */
const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  xsrfCookieName: 'XSRF-TOKEN',
  xsrfHeaderName: 'X-XSRF-TOKEN',
  headers: { 'Content-Type': 'application/json' },
  timeout: 20000,
})

// Paths where a 401 is a legitimate answer (wrong password...) and must not trigger a refresh.
// '/public/' is the unauthenticated area (certificate verification): there is no session to refresh, so a 401 or 429 there is final.
export const NO_REFRESH = [
  '/auth/login',
  '/auth/refresh',
  '/auth/logout',
  '/auth/me',
  '/auth/register',
  '/auth/forgot-password',
  '/auth/verify-otp',
  '/auth/reset-password',
  '/public/',
]

let refreshing = null
let onSessionExpired = () => {}

export function setSessionExpiredHandler(fn) {
  onSessionExpired = fn
}

/**
 * The one silent refresh, shared by axios requests and by code that cannot use axios (the streamed assistant answer uses fetch).
 * Concurrent callers wait for the same request. Resolves true when the session was renewed; on failure it signs the user out
 * (through the session-expired handler) and resolves false.
 */
export async function refreshSession() {
  try {
    refreshing = refreshing || api.post('/auth/refresh').finally(() => { refreshing = null })
    await refreshing
    return true
  } catch {
    onSessionExpired()
    return false
  }
}

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const { config, response } = error
    const skip = !config || NO_REFRESH.some((p) => config.url?.startsWith(p))
    if (response?.status === 401 && !skip && !config._retried) {
      config._retried = true
      if (await refreshSession()) return api(config)
    }
    return Promise.reject(error)
  },
)

/** Turns any axios error into { message, status, fieldErrors } the UI can show directly. */
export function parseApiError(error) {
  if (error?.response?.data) {
    const d = error.response.data
    return {
      status: error.response.status,
      message: d.message || 'Something went wrong. Please try again.',
      fieldErrors: Array.isArray(d.fieldErrors) ? d.fieldErrors : [],
    }
  }
  if (error?.code === 'ECONNABORTED') {
    return { status: 0, message: 'The server took too long to respond.', fieldErrors: [] }
  }
  return { status: 0, message: 'Cannot reach the server. Check your connection and try again.', fieldErrors: [] }
}

export default api
