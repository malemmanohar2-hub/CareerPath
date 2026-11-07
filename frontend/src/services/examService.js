import api from './api'

// Online exams. Shapes are documented in docs/API_EXAMS.md.

export const recruiterExamService = {
  list: () => api.get('/recruiters/exams').then((r) => r.data),
  get: (id) => api.get(`/recruiters/exams/${id}`).then((r) => r.data),
  create: (body) => api.post('/recruiters/exams', body).then((r) => r.data),
  update: (id, body) => api.put(`/recruiters/exams/${id}`, body).then((r) => r.data),
  remove: (id) => api.delete(`/recruiters/exams/${id}`).then(() => undefined),
  publish: (id) => api.post(`/recruiters/exams/${id}/publish`).then((r) => r.data),
  close: (id) => api.post(`/recruiters/exams/${id}/close`).then((r) => r.data),
  extend: (id, closesAt) => api.patch(`/recruiters/exams/${id}/window`, { closesAt }).then((r) => r.data),
  results: (id) => api.get(`/recruiters/exams/${id}/results`).then((r) => r.data),
  resetAttempt: (id, attemptId) => api.post(`/recruiters/exams/${id}/attempts/${attemptId}/reset`).then((r) => r.data),
  decide: (id, body) => api.post(`/recruiters/exams/${id}/decide`, body).then((r) => r.data),
  /** The built-in question bank and the ready-made exam templates (recruiters only: it carries the answer keys). */
  questionBank: () => api.get('/recruiters/question-bank').then((r) => r.data),
}

export const adminExamService = {
  list: () => api.get('/admin/exams').then((r) => r.data),
  results: (id) => api.get(`/admin/exams/${id}/results`).then((r) => r.data),
}

export const studentExamService = {
  list: () => api.get('/students/exams').then((r) => r.data),
  get: (examId) => api.get(`/students/exams/${examId}`).then((r) => r.data),
  start: (examId) => api.post(`/students/exams/${examId}/start`).then((r) => r.data),
  saveAnswer: (examId, questionId, optionIds) =>
    api.put(`/students/exams/${examId}/answers`, { questionId, optionIds }).then((r) => r.data),
  reportViolation: (examId, type = 'TAB_SWITCH') => api.post(`/students/exams/${examId}/violations`, { type }).then((r) => r.data),
  submit: (examId) => api.post(`/students/exams/${examId}/submit`).then((r) => r.data),
}
