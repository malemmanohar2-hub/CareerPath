import api from './api'

const data = (r) => r.data

export const adminService = {
  dashboard: () => api.get('/admin/dashboard').then(data),

  students: (params) => api.get('/admin/students', { params: clean(params) }).then(data),
  reviewEnrollment: (profileId, body) => api.patch(`/admin/students/${profileId}/enrollment`, body),
  setAccountStatus: (userId, body) => api.patch(`/admin/users/${userId}/status`, body),

  recruiters: (params) => api.get('/admin/recruiters', { params: clean(params) }).then(data),
  decideRecruiter: (recruiterId, body) => api.patch(`/admin/recruiters/${recruiterId}/approval`, body),

  companies: (params) => api.get('/admin/companies', { params: clean(params) }).then(data),
  setCompanyStatus: (companyId, body) => api.patch(`/admin/companies/${companyId}/status`, body),
  jobs: (params) => api.get('/admin/jobs', { params: clean(params) }).then(data),
  setJobStatus: (jobId, status) => api.patch(`/admin/jobs/${jobId}/status`, { status }).then(data),

  mailConfig: () => api.get('/admin/emails/config').then(data),
  sendTestEmail: (to) => api.post('/admin/emails/test', to ? { to } : {}).then(data),

  documents: (companyId) => api.get(`/admin/companies/${companyId}/documents`).then(data),
  documentBlob: (companyId, documentId, inline = false) =>
    api.get(`/admin/companies/${companyId}/documents/${documentId}/file`, { params: { inline }, responseType: 'blob' }).then(data),
}

/** Drops empty filter values so they are not sent as "q=" / "status=". */
function clean(params = {}) {
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined))
}
