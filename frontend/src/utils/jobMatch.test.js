import { describe, expect, it } from 'vitest'
import { demandRows, gapRows, jobOptions, jobsLabel, normalizeJobFit, normalizeMatch, practiceLink, topicForSkill, topicsForSkills, verdictForScore, verdictMeta } from './jobMatch'
import { matchTopics } from './practice'

describe('verdicts', () => {
  it('uses the same cut-offs as the server: 80, 60, 35', () => {
    expect([100, 80, 79, 60, 59, 35, 34, 0].map(verdictForScore)).toEqual(['STRONG', 'STRONG', 'GOOD', 'GOOD', 'PARTIAL', 'PARTIAL', 'LOW', 'LOW'])
    expect(verdictForScore(undefined)).toBe('LOW')
  })
  it('gives each verdict a label and tone, and falls back to the score for an unknown one', () => {
    expect(verdictMeta('STRONG')).toMatchObject({ label: 'Strong match', tone: 'success' })
    expect(verdictMeta('LOW').tone).toBe('danger')
    expect(verdictMeta('PARTIAL').tone).toBe('warning')
    expect(verdictMeta('GOOD').tone).toBe('info')
    expect(verdictMeta('???', 85).label).toBe('Strong match')
  })
})

describe('normalizeMatch', () => {
  it('returns null for nothing', () => {
    expect(normalizeMatch(null)).toBeNull()
    expect(normalizeMatch('x')).toBeNull()
  })

  it('flattens skill objects to names and always gives arrays', () => {
    const m = normalizeMatch({
      jobId: 3, score: 72, verdict: 'GOOD', matched: [{ name: 'Java', required: true }, 'SQL', { name: '' }, null], missing: [{ name: 'Spring Boot', required: true }],
      bonus: undefined, eligibility: 'ELIGIBLE', headline: 'You match 4 of 6.', tips: ['a', 'b', 'c', 'd', 'e', '', 7], practiceTopics: ['Coding & Technical', ''],
    })
    expect(m.matched).toEqual(['Java', 'SQL'])
    expect(m.missing).toEqual(['Spring Boot'])
    expect(m.bonus).toEqual([])
    expect(m.tips).toEqual(['a', 'b', 'c', 'd']) // at most 4
    expect(m.practiceTopics).toEqual(['Coding & Technical'])
  })

  it('clamps and rounds the score and derives a missing verdict', () => {
    expect(normalizeMatch({ score: 140.4 })).toMatchObject({ score: 100, verdict: 'STRONG' })
    expect(normalizeMatch({ score: -3 })).toMatchObject({ score: 0, verdict: 'LOW' })
    expect(normalizeMatch({ score: 61.5, verdict: 'BOGUS' })).toMatchObject({ score: 62, verdict: 'GOOD' })
    expect(normalizeMatch({}).headline).toBe('')
  })
})

describe('practiceLink / matchTopics', () => {
  it('links to practice with the topics encoded, or plainly with none', () => {
    expect(practiceLink([])).toBe('/student/practice')
    expect(practiceLink(undefined)).toBe('/student/practice')
    expect(practiceLink(['Coding & Technical', 'Verbal Ability'])).toBe('/student/practice?topics=Coding%20%26%20Technical%2CVerbal%20Ability')
  })

  it('round-trips through the query string and the real topic names', () => {
    const link = practiceLink(['Coding & Technical', 'Logical Reasoning'])
    const param = new URL(link, 'http://x').searchParams.get('topics')
    expect(param).toBe('Coding & Technical,Logical Reasoning')
    const bank = [{ topic: 'Quantitative Aptitude' }, { topic: 'Logical Reasoning' }, { topic: 'Coding & Technical' }]
    expect(matchTopics(param, bank)).toEqual(['Logical Reasoning', 'Coding & Technical'])
  })

  it('matching is case-insensitive, ignores unknown names and repeats, and accepts plain strings', () => {
    expect(matchTopics('logical reasoning, nonsense ,LOGICAL REASONING', ['Logical Reasoning', 'Verbal Ability'])).toEqual(['Logical Reasoning'])
    expect(matchTopics('', ['A'])).toEqual([])
    expect(matchTopics(null, ['A'])).toEqual([])
    expect(matchTopics('A', [])).toEqual([])
  })
})

describe('topicForSkill', () => {
  it('maps skills to the four practice topics by simple keywords', () => {
    expect(topicForSkill('Spring Boot')).toBe('Coding & Technical')
    expect(topicForSkill('Docker')).toBe('Coding & Technical')
    expect(topicForSkill('Communication')).toBe('Verbal Ability')
    expect(topicForSkill('Business English')).toBe('Verbal Ability')
    expect(topicForSkill('Logical reasoning')).toBe('Logical Reasoning')
    expect(topicForSkill('Problem solving')).toBe('Logical Reasoning')
    expect(topicForSkill('Statistics')).toBe('Quantitative Aptitude')
    expect(topicForSkill('')).toBe('Coding & Technical')
  })
  it('lists each topic once', () => {
    expect(topicsForSkills(['Java', 'SQL', 'Communication', 'Docker'])).toEqual(['Coding & Technical', 'Verbal Ability'])
    expect(topicsForSkills(undefined)).toEqual([])
  })
})

describe('skills in demand', () => {
  const insights = {
    openJobs: 6, yourSkillCount: 7,
    inDemand: [{ skill: 'Java', jobs: 4, have: true }, { skill: 'Docker', jobs: 3, have: false }, { skill: 'SQL', jobs: 1, have: true }],
    gaps: [{ skill: 'Docker', jobs: 3 }, { skill: 'Communication', jobs: 1 }],
  }
  it('scales bars to the most wanted skill, with a visible minimum', () => {
    const rows = demandRows(insights)
    expect(rows.map((r) => r.pct)).toEqual([100, 75, 25])
    expect(rows[0]).toMatchObject({ skill: 'Java', jobs: 4, have: true })
    expect(demandRows({ inDemand: [{ skill: 'A', jobs: 100 }, { skill: 'B', jobs: 1 }] })[1].pct).toBe(6)
  })
  it('limits rows, and copes with nothing', () => {
    expect(demandRows(insights, 2)).toHaveLength(2)
    expect(demandRows(null)).toEqual([])
    expect(demandRows({ inDemand: 'x' })).toEqual([])
    expect(gapRows(undefined)).toEqual([])
  })
  it('gaps carry the practice topic that helps', () => {
    expect(gapRows(insights)).toEqual([{ skill: 'Docker', jobs: 3, topic: 'Coding & Technical' }, { skill: 'Communication', jobs: 1, topic: 'Verbal Ability' }])
    expect(gapRows(insights, 1)).toHaveLength(1)
  })
  it('says "1 job" and "3 jobs"', () => {
    expect(jobsLabel(1)).toBe('1 job')
    expect(jobsLabel(3)).toBe('3 jobs')
    expect(jobsLabel(0)).toBe('0 jobs')
  })
})

describe('resume fit', () => {
  it('normalises the jobFit block, or returns null without one', () => {
    expect(normalizeJobFit({})).toBeNull()
    expect(normalizeJobFit(null)).toBeNull()
    const fit = normalizeJobFit({ jobFit: { jobId: 3, jobTitle: 'Backend Engineer', company: 'Nimbus Labs', score: 64.4, keywordsFound: ['Java', ''], keywordsMissing: ['Docker'], advice: ['Add Docker.', 4] } })
    expect(fit).toEqual({ jobId: 3, jobTitle: 'Backend Engineer', company: 'Nimbus Labs', score: 64, keywordsFound: ['Java'], keywordsMissing: ['Docker'], advice: ['Add Docker.'] })
    expect(normalizeJobFit({ jobFit: { score: 500 } }).score).toBe(100)
  })

  it('builds picker options from a paged browse answer or a plain list', () => {
    const page = { items: [{ job: { id: 1, title: 'Backend Engineer', companyName: 'Nimbus' } }, { job: { id: 2, title: 'QA' } }, { job: { title: 'no id' } }, null] }
    expect(jobOptions(page)).toEqual([{ value: '1', label: 'Backend Engineer - Nimbus' }, { value: '2', label: 'QA' }])
    expect(jobOptions([{ id: 9, title: 'X', companyName: 'Y' }])).toEqual([{ value: '9', label: 'X - Y' }])
    expect(jobOptions(null)).toEqual([])
  })
})
