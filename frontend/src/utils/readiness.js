/**
 * Placement readiness (0-100), computed in the browser from what the student dashboard already loads. No new backend calls.
 *
 * Points (total 100):
 *   profile completeness 30 · resume 15 · skills 15 (5 or more) · projects 10 (2 or more)
 *   certifications / internships 10 (2 or more) · applications 10 (3 or more) · enrolment verified 5 · practice or exam taken 5
 */
export const READINESS_WEIGHTS = { profile: 30, resume: 15, skills: 15, projects: 10, extras: 10, applications: 10, verified: 5, practice: 5 }

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const part = (value, goal, weight) => Math.round(weight * Math.min(1, n(value) / goal) * 100) / 100

/**
 * @param profile  the student dashboard payload: { profileCompletion, skills, projects, resumes, certifications, internships, enrollmentStatus }
 * @param activity { applications, examsTaken, practiceSessions }
 * @returns { score, level, steps: [{ key, label, to, points, gain, done }] }  steps are the unfinished items, biggest gain first
 */
export function computeReadiness(profile = {}, activity = {}) {
  const w = READINESS_WEIGHTS
  const completion = Math.max(0, Math.min(100, n(profile.profileCompletion)))
  const extras = n(profile.certifications) + n(profile.internships)
  const practiced = n(activity.examsTaken) > 0 || n(activity.practiceSessions) > 0

  const rows = [
    { key: 'profile', got: part(completion, 100, w.profile), max: w.profile, to: '/student/profile',
      label: completion >= 100 ? 'Profile complete' : `Complete your profile (${Math.round(completion)}% done)` },
    { key: 'resume', got: n(profile.resumes) > 0 ? w.resume : 0, max: w.resume, to: '/student/resume', label: 'Upload your resume' },
    { key: 'skills', got: part(profile.skills, 5, w.skills), max: w.skills, to: '/student/skills',
      label: n(profile.skills) >= 5 ? 'Skills added' : `Add ${5 - n(profile.skills)} more ${5 - n(profile.skills) === 1 ? 'skill' : 'skills'} (aim for 5)` },
    { key: 'projects', got: part(profile.projects, 2, w.projects), max: w.projects, to: '/student/projects',
      label: n(profile.projects) >= 2 ? 'Projects added' : `Add ${2 - n(profile.projects)} ${2 - n(profile.projects) === 1 ? 'project' : 'projects'} to show your work` },
    { key: 'extras', got: part(extras, 2, w.extras), max: w.extras, to: '/student/skills',
      label: extras >= 2 ? 'Certifications and internships added' : 'Add a certification or internship' },
    { key: 'applications', got: part(activity.applications, 3, w.applications), max: w.applications, to: '/student/jobs',
      label: n(activity.applications) >= 3 ? 'Applied to jobs' : `Apply to ${3 - n(activity.applications)} more ${3 - n(activity.applications) === 1 ? 'job' : 'jobs'}` },
    { key: 'practice', got: practiced ? w.practice : 0, max: w.practice, to: '/student/practice', label: 'Take an aptitude practice test' },
    { key: 'verified', got: profile.enrollmentStatus === 'VERIFIED' ? w.verified : 0, max: w.verified, to: '/student/profile', label: 'Get your enrolment verified' },
  ]

  const score = Math.max(0, Math.min(100, Math.round(rows.reduce((sum, r) => sum + r.got, 0))))
  const steps = rows
    .map((r) => ({ key: r.key, label: r.label, to: r.to, points: r.max, gain: Math.round((r.max - r.got) * 10) / 10, done: r.got >= r.max }))
    .filter((r) => !r.done)
    .sort((a, b) => b.gain - a.gain)
  return { score, level: readinessLevel(score), steps }
}

export function readinessLevel(score) {
  if (score >= 90) return 'Placement ready'
  if (score >= 70) return 'Almost ready'
  if (score >= 40) return 'Building momentum'
  return 'Getting started'
}
