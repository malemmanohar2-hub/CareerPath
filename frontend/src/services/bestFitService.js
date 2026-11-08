import api from './api'

const data = (r) => r.data

/**
 * Best-fit candidates for one of the company's jobs (docs/API_BEST_FIT_LEADERBOARD.md, part 1).
 * Invitations are NOT here: they use the existing candidateService.invite (phase9Service), so there is one rule for "one invitation per job".
 */
export const bestFitService = {
  /** -> { jobId, jobTitle, generatedAt, scanned, items: [{ profileId, name, department, graduationYear, cgpa, score, verdict, matchedSkills, missingSkills, eligible, alreadyApplied, alreadyInvited }] }. limit 1..50, minScore 0..100. */
  get: (jobId, { limit = 50, minScore = 0 } = {}) => api.get(`/recruiters/jobs/${jobId}/best-fit`, { params: { limit, minScore } }).then(data),
}
