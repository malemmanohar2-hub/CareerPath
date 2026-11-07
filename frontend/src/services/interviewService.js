import api from './api'

const data = (r) => r.data

export const interviewService = {
  mine: (params) => api.get('/interviews/me', { params }).then(data),
  schedule: (body) => api.post('/interviews', body).then(data),
  update: (id, body) => api.put(`/interviews/${id}`, body).then(data),
  setStatus: (id, status) => api.patch(`/interviews/${id}/status`, { status }).then(data),
  feedback: (id, body) => api.post(`/interviews/${id}/feedback`, body).then(data),
  requestReschedule: (id, reason) => api.post(`/interviews/${id}/reschedule-request`, { reason }).then(data),
  /** In-app video call: who is who and the ICE servers. 404 = not yours / unknown, 409 = cancelled, completed or not online. */
  callInfo: (id) => api.get(`/interviews/${id}/call`).then(data),
  /** Relays one signalling message ({ type: 'offer'|'answer'|'candidate', payload }) to the other person. 204. */
  signal: (id, body) => api.post(`/interviews/${id}/call/signal`, body).then(() => undefined),
  callStreamUrl: (id) => callStreamUrl(id),
}

/** The server-sent-events stream that carries ready / peer / signal / replaced events of a call. */
export const callStreamUrl = (id) => `/api/interviews/${encodeURIComponent(id)}/call/stream`

/** Recruiter's applicant list (used to pick who to interview and to move candidates along). */
export const applicantService = {
  list: (params) => api.get('/recruiters/applications', { params: Object.fromEntries(Object.entries(params || {}).filter(([, v]) => v !== '' && v != null)) }).then(data),
  changeStatus: (id, status, remarks) => api.patch(`/applications/${id}/status`, { status, remarks: remarks || undefined }).then(data),
}
