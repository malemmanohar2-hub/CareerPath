import api from './api'

const data = (r) => r.data
const clean = (params) => Object.fromEntries(Object.entries(params || {}).filter(([, v]) => v !== '' && v != null))

/** Job offers for the three roles. The server decides what each role may see and do. */
export const offerService = {
  // recruiter
  recruiterList: (params) => api.get('/recruiters/offers', { params: clean(params) }).then(data),
  create: (body) => api.post('/recruiters/offers', body).then(data),
  update: (id, body) => api.put(`/recruiters/offers/${id}`, body).then(data),
  publish: (id) => api.post(`/recruiters/offers/${id}/publish`).then(data),
  withdraw: (id) => api.post(`/recruiters/offers/${id}/withdraw`).then(data),
  recruiterSummary: (id) => api.get(`/recruiters/offers/${id}/summary`, { responseType: 'blob' }).then(data),
  // student
  studentList: () => api.get('/students/offers').then(data),
  respond: (id, accept) => api.post(`/students/offers/${id}/respond`, { accept }).then(data),
  studentSummary: (id) => api.get(`/students/offers/${id}/summary`, { responseType: 'blob' }).then(data),
  // placement office (read only)
  adminList: (params) => api.get('/admin/offers', { params: clean(params) }).then(data),
}

/** Placement office: is email actually getting through? */
export const emailAdminService = {
  list: (params) => api.get('/admin/emails', { params: clean(params) }).then(data),
  summary: () => api.get('/admin/emails/summary').then(data),
  retry: (id) => api.post(`/admin/emails/${id}/retry`).then(data),
}
