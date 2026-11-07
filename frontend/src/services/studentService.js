import api from './api'

const data = (r) => r.data

export const studentService = {
  profile: () => api.get('/students/me').then(data),
  updateProfile: (body) => api.put('/students/me', body).then(data),
  dashboard: () => api.get('/students/me/dashboard').then(data),

  uploadPhoto: (file) => {
    const form = new FormData()
    form.append('file', file)
    return api.post('/students/me/photo', form, { headers: { 'Content-Type': 'multipart/form-data' } })
  },
  photoBlob: () => api.get('/students/me/photo', { responseType: 'blob' }).then(data),

  academics: () => api.get('/students/academics').then(data),
  addAcademic: (b) => api.post('/students/academics', b).then(data),
  updateAcademic: (id, b) => api.put(`/students/academics/${id}`, b).then(data),
  deleteAcademic: (id) => api.delete(`/students/academics/${id}`),

  projects: () => api.get('/students/projects').then(data),
  addProject: (b) => api.post('/students/projects', b).then(data),
  updateProject: (id, b) => api.put(`/students/projects/${id}`, b).then(data),
  deleteProject: (id) => api.delete(`/students/projects/${id}`),

  certifications: () => api.get('/students/certifications').then(data),
  addCertification: (b) => api.post('/students/certifications', b).then(data),
  updateCertification: (id, b) => api.put(`/students/certifications/${id}`, b).then(data),
  deleteCertification: (id) => api.delete(`/students/certifications/${id}`),

  internships: () => api.get('/students/internships').then(data),
  addInternship: (b) => api.post('/students/internships', b).then(data),
  updateInternship: (id, b) => api.put(`/students/internships/${id}`, b).then(data),
  deleteInternship: (id) => api.delete(`/students/internships/${id}`),

  skills: () => api.get('/students/skills').then(data),
  saveSkills: (skills) => api.put('/students/skills', { skills }).then(data),
  searchSkills: (q) => api.get('/skills', { params: { q } }).then(data),

  resumes: () => api.get('/students/resumes').then(data),
  uploadResume: (file, label) => {
    const form = new FormData()
    form.append('file', file)
    if (label) form.append('label', label)
    return api.post('/students/resume', form, { headers: { 'Content-Type': 'multipart/form-data' } }).then(data)
  },
  activateResume: (id) => api.put(`/students/resume/${id}/activate`).then(data),
  /** Rule-based feedback on one resume. With `jobId` the answer also carries `jobFit` for that job (docs/API_ADVANCED.md section 2). */
  resumeAnalysis: (id, jobId) => api.get(`/students/resume/${id}/analysis`, jobId != null && jobId !== '' ? { params: { jobId } } : undefined).then(data),
  resumeBlob: (id, inline = false) =>
    api.get(`/students/resume/${id}/file`, { params: { inline }, responseType: 'blob' }).then(data),
}

export const accountService = {
  changePassword: (body) => api.post('/auth/change-password', body).then(data),
}
