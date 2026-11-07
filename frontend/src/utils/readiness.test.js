import { describe, expect, it } from 'vitest'
import { READINESS_WEIGHTS, computeReadiness, readinessLevel } from './readiness'

const full = { profileCompletion: 100, skills: 6, projects: 3, resumes: 1, certifications: 1, internships: 1, enrollmentStatus: 'VERIFIED' }

describe('computeReadiness', () => {
  it('weights add up to 100', () => {
    expect(Object.values(READINESS_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100)
  })

  it('scores a brand new student 0 and lists every step', () => {
    const r = computeReadiness({}, {})
    expect(r.score).toBe(0)
    expect(r.level).toBe('Getting started')
    expect(r.steps.map((s) => s.key)).toEqual(['profile', 'resume', 'skills', 'projects', 'extras', 'applications', 'practice', 'verified'])
  })

  it('scores a complete, active student 100 with nothing left to do', () => {
    const r = computeReadiness(full, { applications: 5, examsTaken: 1, practiceSessions: 0 })
    expect(r.score).toBe(100)
    expect(r.level).toBe('Placement ready')
    expect(r.steps).toEqual([])
  })

  it('gives partial credit, capped at the goal', () => {
    const r = computeReadiness({ ...full, profileCompletion: 50, skills: 2, projects: 10 }, { applications: 1 })
    // profile 15 + resume 15 + skills 6 + projects 10 + extras 10 + applications 3.33 + verified 5 + practice 0
    expect(r.score).toBe(64)
    expect(r.steps.map((s) => s.key)).toEqual(['profile', 'skills', 'applications', 'practice'])
  })

  it('orders steps by how many points they are worth, with specific links and wording', () => {
    const r = computeReadiness({ ...full, profileCompletion: 80, resumes: 0, skills: 4 }, { applications: 2, practiceSessions: 0 })
    expect(r.steps[0]).toMatchObject({ key: 'resume', to: '/student/resume', gain: 15 })
    const byKey = Object.fromEntries(r.steps.map((s) => [s.key, s]))
    expect(byKey.profile.label).toBe('Complete your profile (80% done)')
    expect(byKey.profile.to).toBe('/student/profile')
    expect(byKey.skills.label).toBe('Add 1 more skill (aim for 5)')
    expect(byKey.applications.label).toBe('Apply to 1 more job')
    expect(byKey.practice).toMatchObject({ to: '/student/practice', gain: 5 })
  })

  it('counts either an exam or a practice session as practice', () => {
    expect(computeReadiness(full, { applications: 3, examsTaken: 2 }).score).toBe(100)
    expect(computeReadiness(full, { applications: 3, practiceSessions: 1 }).score).toBe(100)
    expect(computeReadiness(full, { applications: 3 }).score).toBe(95)
  })

  it('sums certifications and internships toward one goal', () => {
    const a = computeReadiness({ certifications: 1, internships: 1 }, {})
    const b = computeReadiness({ certifications: 2, internships: 0 }, {})
    expect(a.score).toBe(b.score)
    expect(a.score).toBe(10)
  })

  it('ignores garbage numbers', () => {
    expect(computeReadiness({ profileCompletion: 'abc', skills: null, projects: undefined }, { applications: NaN }).score).toBe(0)
    expect(computeReadiness({ profileCompletion: 400 }, {}).score).toBe(30)
  })
})

describe('readinessLevel', () => {
  it.each([[0, 'Getting started'], [39, 'Getting started'], [40, 'Building momentum'], [69, 'Building momentum'], [70, 'Almost ready'], [89, 'Almost ready'], [90, 'Placement ready'], [100, 'Placement ready']])(
    '%i is "%s"', (score, level) => expect(readinessLevel(score)).toBe(level),
  )
})
