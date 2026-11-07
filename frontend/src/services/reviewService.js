import api from './api'

const data = (r) => r.data

/** Recruiter-side candidate review: scorecards, notes, comparison, criteria and bulk shortlisting. */
export const reviewService = {
  get: (id) => api.get(`/recruiters/applications/${id}`).then(data),
  resumeBlob: (id, inline = false) =>
    api.get(`/recruiters/applications/${id}/resume`, { params: { inline }, responseType: 'blob' }).then(data),
  setNotes: (id, notes) => api.put(`/recruiters/applications/${id}/notes`, { notes }).then(data),
  setScore: (id, code, score, reason) => api.put(`/recruiters/applications/${id}/scores/${code}`, { score, reason }).then(data),
  clearScore: (id, code) => api.delete(`/recruiters/applications/${id}/scores/${code}`).then(data),
  compare: (ids) => api.get('/recruiters/applications/compare', { params: { ids: ids.join(',') } }).then(data),
  bulkStatus: (applicationIds, status, remarks) =>
    api.post('/recruiters/applications/bulk-status', { applicationIds, status, remarks: remarks || undefined }).then(data),
  criteria: (jobId) => api.get(`/recruiters/jobs/${jobId}/criteria`).then(data),
  saveCriteria: (jobId, weights) => api.put(`/recruiters/jobs/${jobId}/criteria`, { weights }).then(data),
}
