import api from './api'

export const authService = {
  me: () => api.get('/auth/me').then((r) => r.data),
  /** Always 200: { authenticated, user }. Used on first load so an expired session is not a console error. */
  session: () => api.get('/auth/session').then((r) => r.data),
  login: (payload) => api.post('/auth/login', payload).then((r) => r.data),
  logout: () => api.post('/auth/logout'),
  refresh: () => api.post('/auth/refresh').then((r) => r.data),
  registerStudent: (payload) => api.post('/auth/register/student', payload).then((r) => r.data),
  registerRecruiter: (payload) => api.post('/auth/register/recruiter', payload).then((r) => r.data),
  verifyEmail: (token) => api.post('/auth/verify-email', { token }).then((r) => r.data),
  resendVerification: (email) => api.post('/auth/resend-verification', { email }).then((r) => r.data),
  forgotPassword: (email) => api.post('/auth/forgot-password', { email }).then((r) => r.data),
  forgotPasswordOtp: (identifier) => api.post('/auth/forgot-password/otp', { identifier }).then((r) => r.data),
  verifyOtp: (payload) => api.post('/auth/verify-otp', payload).then((r) => r.data),
  resetPassword: (payload) => api.post('/auth/reset-password', payload).then((r) => r.data),
  resetPasswordOtp: (payload) => api.post('/auth/reset-password/otp', payload).then((r) => r.data),
}
