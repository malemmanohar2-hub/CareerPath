import api from './api'

const data = (r) => r.data
// The AI calls can take longer than the 20 s default on a busy day; saving and reading stay on the default.
const SLOW = { timeout: 60000 }

/** Resume Builder (docs/API_ASSISTANT.md section 2). The draft passed to save() must already be sanitised (utils/resumeDraft.js). */
export const resumeBuilderService = {
  /** { draft, saved, updatedAt }. Before anything is saved the server prefills `draft` from the profile and says saved:false. */
  get: () => api.get('/students/resume-builder').then(data),
  /** { saved: true, updatedAt } */
  save: (draft) => api.put('/students/resume-builder', draft).then(data),
  /** A fresh draft built from the profile; the saved one is not touched. */
  prefill: () => api.post('/students/resume-builder/prefill').then(data),
  /** { kind: 'summary'|'bullet'|'project'|'experience', text, context?, jobId? } -> { mode, suggestions: [up to 3] } */
  improve: ({ kind, text, context, jobId }) => api.post('/students/resume-builder/improve', {
    kind, text, ...(context ? { context } : {}), jobId: jobId == null || jobId === '' ? null : Number(jobId),
  }, SLOW).then(data),
  /** { score, grade, checks, keywords, tips, mode, aiSummary }, computed on the SAVED draft. */
  review: (jobId) => api.post('/students/resume-builder/review', { jobId: jobId == null || jobId === '' ? null : Number(jobId) }, SLOW).then(data),
  /** Generates the PDF from the saved draft and makes it the active resume; resolves to the usual ResumeResponse. */
  publish: () => api.post('/students/resume-builder/publish', null, SLOW).then(data),
}
