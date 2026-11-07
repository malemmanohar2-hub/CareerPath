import api from './api'

const data = (r) => r.data

/** Aptitude practice (students). Answer keys stay on the server until `check`. Nothing is stored server-side. */
export const practiceService = {
  topics: () => api.get('/students/practice/topics').then(data),
  startSession: (body) => api.post('/students/practice/sessions', body).then(data),
  check: (answers) => api.post('/students/practice/check', { answers }).then(data),
}
