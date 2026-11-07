import api from './api'

const data = (r) => r.data

export const recruiterService = {
  me: () => api.get('/recruiters/me').then(data),
  updateMe: (body) => api.put('/recruiters/me', body).then(data),
  updateCompany: (body) => api.put('/recruiters/company', body).then(data),
  resubmit: () => api.post('/recruiters/company/resubmit').then(data),

  documentTypes: () => api.get('/recruiters/company/document-types').then(data),
  documents: () => api.get('/recruiters/company/documents').then(data),
  uploadDocument: (documentType, file) => {
    const form = new FormData()
    form.append('documentType', documentType)
    form.append('file', file)
    return api.post('/recruiters/company/documents', form, { headers: { 'Content-Type': 'multipart/form-data' } }).then(data)
  },
  deleteDocument: (id) => api.delete(`/recruiters/company/documents/${id}`),
  documentBlob: (id, inline = false) =>
    api.get(`/recruiters/company/documents/${id}/file`, { params: { inline }, responseType: 'blob' }).then(data),
}
