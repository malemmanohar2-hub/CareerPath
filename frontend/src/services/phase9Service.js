import api from './api'

const data = (r) => r.data
const clean = (params) => Object.fromEntries(Object.entries(params || {}).filter(([, v]) => v !== '' && v != null))

/** Placement office numbers and a company's own hiring funnel. */
export const analyticsService = {
  admin: () => api.get('/admin/analytics').then(data),
  recruiter: () => api.get('/recruiters/analytics').then(data),
}

/** Exports. download() returns a Blob; save it with saveBlob(blob, filename). format: xlsx | csv | pdf. */
export const reportService = {
  types: () => api.get('/admin/reports').then(data),
  download: (type, format, params) => api.get(`/admin/reports/${type}`, { params: clean({ format, ...params }), responseType: 'blob' }).then(data),
}

/** Announcements. mine() = what the logged-in person should see; the rest is the placement office's management API. */
export const announcementService = {
  mine: () => api.get('/announcements').then(data),
  adminList: (params) => api.get('/admin/announcements', { params: clean(params) }).then(data),
  create: (body) => api.post('/admin/announcements', body).then(data),
  update: (id, body) => api.put(`/admin/announcements/${id}`, body).then(data),
  remove: (id) => api.delete(`/admin/announcements/${id}`).then(data),
}

/** Placement drives. upcoming() is readable by everyone; the rest is admin only. */
export const driveService = {
  upcoming: () => api.get('/drives/upcoming').then(data),
  adminList: () => api.get('/admin/drives').then(data),
  create: (body) => api.post('/admin/drives', body).then(data),
  update: (id, body) => api.put(`/admin/drives/${id}`, body).then(data),
  remove: (id) => api.delete(`/admin/drives/${id}`).then(data),
  jobIds: (id) => api.get(`/admin/drives/${id}/jobs`).then(data),
  setJobs: (id, jobIds) => api.put(`/admin/drives/${id}/jobs`, { jobIds }).then(data),
}

/** Preparation resources. list() is readable by every logged-in person; writing is admin only. */
export const resourceService = {
  list: (params) => api.get('/resources', { params: clean(params) }).then(data),
  create: (body) => api.post('/admin/resources', body).then(data),
  update: (id, body) => api.put(`/admin/resources/${id}`, body).then(data),
  remove: (id) => api.delete(`/admin/resources/${id}`).then(data),
}

/** System settings. publicSettings() needs no login. adminUpdate sends { key: 'value' } strings. */
export const settingsService = {
  publicSettings: () => api.get('/public/settings').then(data),
  adminList: () => api.get('/admin/settings').then(data),
  adminUpdate: (values) => api.put('/admin/settings', { values }).then(data),
}

export const auditService = {
  list: (params) => api.get('/admin/audit', { params: clean(params) }).then(data),
  actions: () => api.get('/admin/audit/actions').then(data),
}

/** Placement calendar: events between two dates (YYYY-MM-DD, at most 100 days apart). */
export const calendarService = {
  range: (from, to) => api.get('/admin/calendar', { params: { from, to } }).then(data),
}

export const adminApplicationService = {
  list: (params) => api.get('/admin/applications', { params: clean(params) }).then(data),
}

/** Recruiter candidate search and invitations; the student's own visibility switch. */
export const candidateService = {
  search: (params) => api.get('/recruiters/candidates', { params: clean(params) }).then(data),
  detail: (profileId) => api.get(`/recruiters/candidates/${profileId}`).then(data),
  invite: (profileId, body) => api.post(`/recruiters/candidates/${profileId}/invite`, body).then(data),
  visibility: () => api.get('/students/visibility').then(data),
  setVisibility: (searchable) => api.put('/students/visibility', { searchable }).then(data),
}
