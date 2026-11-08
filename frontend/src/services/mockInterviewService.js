import api from './api'

const data = (r) => r.data
// Evaluating an answer can call the AI model, which may take longer than the 20 s default on a busy day.
const SLOW = { timeout: 60000 }
const BASE = '/students/mock-interviews'

/** Mock Interview Coach (docs/API_MOCK_INTERVIEW.md). Answers are sent to the server only for feedback; nothing is kept in the browser. */
export const mockInterviewService = {
  /** { kind: 'HR'|'BEHAVIORAL'|'TECHNICAL'|'MIXED', jobId?, count? } -> session { id, mode, status, questions: [{ index, text, category, skill, tip }], ... } */
  start: ({ kind, jobId, count }) => api.post(BASE, {
    kind, jobId: jobId == null || jobId === '' ? null : Number(jobId), ...(count ? { count: Number(count) } : {}),
  }).then(data),
  /** -> { index, score 0-10, strengths, improvements, sampleAnswer, mode }. Answering the same index again replaces the answer. */
  answer: (id, index, answer) => api.post(`${BASE}/${id}/answers`, { index, answer }, SLOW).then(data),
  /** -> { id, status, overallScore 0-100, grade, summary, categoryScores, topTips, answered, total } */
  finish: (id) => api.post(`${BASE}/${id}/finish`).then(data),
  /** The last 20 sessions, newest first. */
  list: () => api.get(BASE).then(data),
  /** One full session with its answers (and the result when completed). */
  get: (id) => api.get(`${BASE}/${id}`).then(data),
  remove: (id) => api.delete(`${BASE}/${id}`),
}
