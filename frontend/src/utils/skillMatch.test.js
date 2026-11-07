import { describe, expect, it } from 'vitest'
import { bankQuestion, seeded } from '../test/examBankFixture'
import {
  TECH_TOPIC, analyseSkills, describeSkillMatch, jobSkills, matchSummary, matchesAnySkill, normaliseSkill, pickMatching, questionMatchesSkill, resolveSkill, skillsOfQuestion,
} from './skillMatch'
import { sampleQuestions } from './questionBank'

const tech = (id, subtopic, difficulty = 'HARD', prompt = `Question ${id}`) => bankQuestion(id, TECH_TOPIC, difficulty, { subtopic, prompt })

/** A technical pool shaped like the real one: 6 Java, 6 SQL, 4 Data Structures, 4 Operating Systems, 6 Python, 8 other. */
const techBank = () => [
  ...Array.from({ length: 6 }, (_, i) => tech(`J${i}`, 'Output Prediction Java', i < 4 ? 'HARD' : 'MEDIUM')),
  ...Array.from({ length: 6 }, (_, i) => tech(`S${i}`, 'SQL', i < 4 ? 'HARD' : 'MEDIUM')),
  ...Array.from({ length: 4 }, (_, i) => tech(`D${i}`, 'Data Structures', i < 3 ? 'HARD' : 'MEDIUM')),
  ...Array.from({ length: 4 }, (_, i) => tech(`O${i}`, 'Operating Systems', i < 3 ? 'HARD' : 'MEDIUM')),
  ...Array.from({ length: 6 }, (_, i) => tech(`P${i}`, 'Output Prediction Python', i < 4 ? 'HARD' : 'MEDIUM')),
  ...Array.from({ length: 8 }, (_, i) => tech(`X${i}`, 'Computer Networks', i < 5 ? 'HARD' : 'MEDIUM')),
]
const ids = (qs) => qs.map((q) => q.id)

describe('normaliseSkill / resolveSkill', () => {
  it('lower-cases and turns punctuation into spaces, keeping + and #', () => {
    expect(normaliseSkill('  Node.JS ')).toBe('node js')
    expect(normaliseSkill('C++')).toBe('c++')
    expect(normaliseSkill('PL/SQL')).toBe('pl sql')
    expect(normaliseSkill(null)).toBe('')
  })

  it('maps the common spellings of a skill onto bank subtopics', () => {
    const subs = (s) => resolveSkill(s).subtopics
    expect(subs('JS')).toEqual(['Output Prediction JavaScript'])
    expect(subs('Postgres')).toEqual(['SQL'])
    expect(subs('MySQL')).toEqual(['SQL'])
    expect(subs('DSA')).toEqual(['Data Structures', 'Algorithms'])
    expect(subs('OOPs')).toEqual(['Object-Oriented Programming'])
    expect(subs('Spring Boot')).toContain('Output Prediction Java')
    expect(subs('TCP/IP')).toEqual(['Computer Networks'])
    expect(subs('Linux')).toEqual(['Operating Systems'])
    expect(subs('Big-O')).toEqual(['Time and Space Complexity'])
    expect(subs('Debugging')).toEqual(['Debugging and Fixing Code'])
    expect(subs('Dynamic Programming')).toContain('Recursion and Dry Run')
    expect(subs('Bitwise')).toEqual(['Bit Manipulation and Operators'])
    expect(resolveSkill('')).toBeNull()
  })

  it('lets an unknown skill match a subtopic named like it', () => {
    const q = tech('1', 'Operating Systems')
    expect(questionMatchesSkill(q, resolveSkill('operating systems'))).toBe(true)
    expect(questionMatchesSkill(tech('2', 'SQL'), resolveSkill('Kubernetes'))).toBe(false)
  })
})

describe('questionMatchesSkill', () => {
  it('matches on subtopic', () => {
    expect(questionMatchesSkill(tech('1', 'SQL'), resolveSkill('MySQL'))).toBe(true)
    expect(questionMatchesSkill(tech('1', 'SQL'), resolveSkill('Java'))).toBe(false)
  })

  it('matches on a prompt keyword as a whole word', () => {
    const debugJava = tech('1', 'Debugging and Fixing Code', 'HARD', 'Fix this:\n```java\nint x = 1;\n```')
    expect(questionMatchesSkill(debugJava, resolveSkill('Java'))).toBe(true)
    // "java" must not be found inside "javascript"
    const debugJs = tech('2', 'Debugging and Fixing Code', 'HARD', 'Fix this javascript snippet')
    expect(questionMatchesSkill(debugJs, resolveSkill('Java'))).toBe(false)
    expect(questionMatchesSkill(debugJs, resolveSkill('JavaScript'))).toBe(true)
    expect(questionMatchesSkill(tech('3', 'Algorithms', 'HARD', 'Which SQL query is faster?'), resolveSkill('SQL'))).toBe(true)
  })

  it('does not match a tree "node" to the Node.js skill', () => {
    expect(questionMatchesSkill(tech('1', 'Data Structures', 'HARD', 'Insert a node into the tree'), resolveSkill('Node.js'))).toBe(false)
  })

  it('tells which of the skills a question tests', () => {
    const q = tech('1', 'SQL')
    expect(skillsOfQuestion(q, ['Java', 'Postgres', 'SQL'])).toEqual(['Postgres', 'SQL'])
    expect(matchesAnySkill(q, ['Java'])).toBe(false)
    expect(matchesAnySkill(q, [])).toBe(false)
  })
})

describe('jobSkills', () => {
  it('lists required then preferred skills once each, ignoring blanks and case', () => {
    expect(jobSkills({ requiredSkills: ['Java', ' SQL '], preferredSkills: ['java', 'Docker', '', null] })).toEqual(['Java', 'SQL', 'Docker'])
    expect(jobSkills({ requiredSkills: [{ name: 'Python' }] })).toEqual(['Python'])
    expect(jobSkills(null)).toEqual([])
  })
})

describe('analyseSkills', () => {
  it('says how many technical questions each skill has and which have none', () => {
    const bank = [...techBank(), bankQuestion('QA-1', 'Quantitative Aptitude', 'HARD', { subtopic: 'SQL' })]
    expect(analyseSkills(bank, ['Java', 'Postgres', 'Docker', 'Kubernetes'])).toEqual({
      matched: [{ skill: 'Java', count: 6 }, { skill: 'Postgres', count: 6 }], unmatched: ['Docker', 'Kubernetes'],
    })
    expect(analyseSkills([], ['Java'])).toEqual({ matched: [], unmatched: ['Java'] })
  })
})

describe('describeSkillMatch / matchSummary', () => {
  it('counts the technical questions that test a job skill', () => {
    const picked = [tech('J0', 'Output Prediction Java'), tech('S0', 'SQL'), tech('S1', 'SQL'), tech('X0', 'Computer Networks'), bankQuestion('QA-1', 'Quantitative Aptitude', 'HARD')]
    const d = describeSkillMatch(picked, ['Java', 'SQL', 'Python'])
    expect(d).toEqual({ skills: ['Java', 'SQL'], matchedCount: 3, total: 4 })
    expect(matchSummary(d)).toBe("Matched to this job's skills: Java, SQL — 3 of 4 technical questions")
  })

  it('reports no match, and nothing when there are no technical questions', () => {
    expect(matchSummary(describeSkillMatch([tech('X0', 'Computer Networks')], ['Java']))).toMatch(/No technical question matched/)
    expect(matchSummary(describeSkillMatch([bankQuestion('QA-1', 'Quantitative Aptitude', 'HARD')], ['Java']))).toBe('')
    expect(matchSummary({ skills: ['SQL'], matchedCount: 1, total: 1 })).toBe("Matched to this job's skills: SQL — 1 of 1 technical question")
  })
})

describe('pickMatching', () => {
  it('spreads the picks over the skills rather than taking them all from one', () => {
    const bank = techBank()
    const picked = pickMatching(bank, ['Java', 'SQL'], 4, { random: seeded(3) })
    expect(picked).toHaveLength(4)
    expect(picked.filter((q) => q.subtopic === 'SQL')).toHaveLength(2)
    expect(picked.filter((q) => q.subtopic === 'Output Prediction Java')).toHaveLength(2)
    expect(new Set(ids(picked)).size).toBe(4)
  })

  it('returns what there is when the pool is smaller than asked, and nothing for no skills', () => {
    expect(pickMatching(techBank(), ['Operating Systems'], 10, { random: seeded(1) })).toHaveLength(4)
    expect(pickMatching(techBank(), [], 3)).toEqual([])
    expect(pickMatching(techBank(), ['Kubernetes'], 3)).toEqual([])
  })

  it('does not hand out a question twice when two skills share it', () => {
    const picked = pickMatching(techBank(), ['Data Structures', 'DSA', 'Algorithms'], 4, { random: seeded(2) })
    expect(new Set(ids(picked)).size).toBe(picked.length)
  })
})

describe('sampleQuestions with the job\'s skills', () => {
  const slot = (count) => [{ topic: TECH_TOPIC, count }]
  const matching = (qs, skills) => qs.filter((q) => matchesAnySkill(q, skills))

  it('takes at least half of the slot, rounded up, from matching questions', () => {
    const bank = techBank()
    for (const [count, atLeast] of [[4, 2], [5, 3], [10, 5], [7, 4], [1, 1]]) {
      for (const seed of [1, 2, 3, 4, 5]) {
        const { questions } = sampleQuestions(bank, slot(count), seeded(seed), { skills: ['Java', 'SQL'] })
        expect(questions).toHaveLength(count)
        expect(matching(questions, ['Java', 'SQL']).length).toBeGreaterThanOrEqual(atLeast)
      }
    }
  })

  it('fills the rest from the general pool, never twice', () => {
    const bank = techBank()
    const { questions } = sampleQuestions(bank, slot(10), seeded(7), { skills: ['Java'] })
    expect(new Set(ids(questions)).size).toBe(10)
    // 6 Java questions exist, so at least 5 are Java and the rest come from elsewhere
    expect(questions.filter((q) => q.subtopic === 'Output Prediction Java').length).toBeGreaterThanOrEqual(5)
    expect(questions.some((q) => q.subtopic !== 'Output Prediction Java')).toBe(true)
  })

  it('uses every matching question there is when fewer than half exist, and fills up from the rest', () => {
    const bank = techBank()
    const { questions, shortfalls } = sampleQuestions(bank, slot(10), seeded(1), { skills: ['Operating Systems'] })
    expect(questions).toHaveLength(10)
    expect(shortfalls).toEqual([])
    expect(questions.filter((q) => q.subtopic === 'Operating Systems')).toHaveLength(4) // all four are in: only 5 were required
  })

  it('behaves exactly as before without skills, or when none of them match', () => {
    const bank = techBank()
    const plain = ids(sampleQuestions(bank, slot(6), seeded(5)).questions)
    expect(ids(sampleQuestions(bank, slot(6), seeded(5), { skills: [] }).questions)).toEqual(plain)
    const unmatched = sampleQuestions(bank, slot(6), seeded(5), { skills: ['Kubernetes'] }).questions
    expect(unmatched).toHaveLength(6)
    expect(new Set(ids(unmatched)).size).toBe(6)
  })

  it('only affects the Coding & Technical slot', () => {
    const bank = [...techBank(), ...Array.from({ length: 6 }, (_, i) => bankQuestion(`Q${i}`, 'Quantitative Aptitude', 'HARD', { subtopic: 'SQL' }))]
    const { questions } = sampleQuestions(bank, [{ topic: 'Quantitative Aptitude', count: 3 }, ...slot(4)], seeded(2), { skills: ['SQL'] })
    expect(questions).toHaveLength(7)
    expect(questions.filter((q) => q.topic === 'Quantitative Aptitude')).toHaveLength(3)
  })

  it('keeps about 70% of the matching picks HARD where the pool allows', () => {
    const bank = techBank()
    const { questions } = sampleQuestions(bank, slot(10), seeded(9), { skills: ['SQL', 'Java'] })
    expect(questions.filter((q) => q.difficulty === 'HARD').length).toBeGreaterThanOrEqual(6)
  })
})
