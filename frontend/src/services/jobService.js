import api from './api'

const data = (r) => r.data
const clean = (p = {}) => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== '' && v !== null && v !== undefined))

/** Recruiter side: manage the company's job postings. */
export const jobService = {
  list: (params) => api.get('/recruiters/jobs', { params: clean(params) }).then(data),
  summary: () => api.get('/recruiters/jobs/summary').then(data),
  get: (id) => api.get(`/recruiters/jobs/${id}`).then(data),
  create: (body) => api.post('/recruiters/jobs', body).then(data),
  update: (id, body) => api.put(`/recruiters/jobs/${id}`, body).then(data),
  setStatus: (id, status) => api.patch(`/recruiters/jobs/${id}/status`, { status }).then(data),
  remove: (id) => api.delete(`/recruiters/jobs/${id}`),
  duplicate: (id) => api.post(`/recruiters/jobs/${id}/duplicate`).then(data),
}

/** Student side: browse jobs (with server-computed eligibility) and manage own applications. */
export const studentJobService = {
  browse: (params) => api.get('/students/jobs', { params: clean(params) }).then(data),
  detail: (id) => api.get(`/students/jobs/${id}`).then(data),
  eligible: () => api.get('/students/eligible-jobs').then(data),
  summary: () => api.get('/students/jobs/summary').then(data),
  saved: () => api.get('/students/saved-jobs').then(data),
  save: (id) => api.put(`/students/jobs/${id}/save`),
  unsave: (id) => api.delete(`/students/jobs/${id}/save`),
  similar: (id) => api.get(`/students/jobs/${id}/similar`).then(data),
  /** How well the student fits one job: score, verdict, matched / missing skills, tips (docs/API_ADVANCED.md section 1). */
  jobMatch: (id) => api.get(`/students/jobs/${id}/match`).then(data),
  /** Skills in demand across open jobs, and which of them the student has (section 1). */
  skillInsights: () => api.get('/students/insights/skills').then(data),
  companies: (params) => api.get('/students/companies', { params: clean(params) }).then(data),
  company: (id) => api.get(`/students/companies/${id}`).then(data),
  apply: (jobId) => api.post('/applications', { jobId }).then(data),
  applications: () => api.get('/applications/me').then(data),
  changeStatus: (id, status, remarks) => api.patch(`/applications/${id}/status`, { status, remarks: remarks || undefined }).then(data),
}
