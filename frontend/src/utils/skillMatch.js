/**
 * Matches a job's skills (free text such as "Java", "Postgres", "DSA") to questions of the built-in bank, so a short
 * skill-check can test what the company actually asks for. The bank's Coding & Technical subtopics are:
 * Debugging and Fixing Code, Output Prediction Python / JavaScript / Java, Recursion and Dry Run, Time and Space Complexity,
 * Bit Manipulation and Operators, Data Structures, Algorithms, SQL, Object-Oriented Programming, DBMS, Operating Systems,
 * Computer Networks. A question matches a skill when its subtopic is one of the skill's subtopics, or its prompt contains
 * one of the skill's keywords as a whole word.
 */

export const TECH_TOPIC = 'Coding & Technical'

const ST = {
  debug: 'Debugging and Fixing Code',
  py: 'Output Prediction Python',
  js: 'Output Prediction JavaScript',
  java: 'Output Prediction Java',
  recursion: 'Recursion and Dry Run',
  complexity: 'Time and Space Complexity',
  bits: 'Bit Manipulation and Operators',
  ds: 'Data Structures',
  algo: 'Algorithms',
  sql: 'SQL',
  oop: 'Object-Oriented Programming',
  dbms: 'DBMS',
  os: 'Operating Systems',
  net: 'Computer Networks',
}

/** Each entry: the (normalised) skill names it covers, the subtopics they map to and prompt keywords that also count. */
const ALIASES = [
  { names: ['python', 'py', 'python3', 'django', 'flask', 'fastapi', 'pandas', 'numpy'], subtopics: [ST.py], keywords: ['python'] },
  { names: ['java', 'core java', 'j2ee', 'jvm', 'jsp', 'servlets', 'spring', 'spring boot', 'springboot', 'hibernate', 'jpa', 'maven'], subtopics: [ST.java, ST.oop], keywords: ['java'] },
  { names: ['javascript', 'js', 'es6', 'typescript', 'ts', 'node', 'nodejs', 'node js', 'express', 'expressjs', 'react', 'reactjs', 'react js', 'angular', 'angularjs', 'vue', 'vuejs', 'nextjs', 'jquery', 'frontend', 'front end'], subtopics: [ST.js], keywords: ['javascript'] },
  { names: ['sql', 'mysql', 'postgres', 'postgresql', 'oracle', 'oracle sql', 'plsql', 'pl sql', 'sqlite', 'mssql', 'sql server', 'mariadb', 'tsql', 't sql', 'queries'], subtopics: [ST.sql], keywords: ['sql'] },
  { names: ['dbms', 'database', 'databases', 'database management', 'rdbms', 'nosql', 'mongodb', 'mongo', 'normalization', 'normalisation', 'transactions', 'acid'], subtopics: [ST.dbms, ST.sql], keywords: ['dbms', 'normal form', 'acid'] },
  { names: ['dsa', 'data structures and algorithms', 'data structure and algorithms', 'data structures algorithms', 'ds and algo', 'ds algo', 'ds algorithms'], subtopics: [ST.ds, ST.algo], keywords: [] },
  { names: ['data structures', 'data structure', 'ds', 'arrays', 'linked list', 'linked lists', 'trees', 'graphs', 'stacks', 'queues', 'hashing'], subtopics: [ST.ds], keywords: [] },
  { names: ['algorithms', 'algorithm', 'algo', 'problem solving', 'problem-solving', 'competitive programming', 'sorting', 'searching', 'greedy', 'coding', 'programming'], subtopics: [ST.algo, ST.ds], keywords: [] },
  { names: ['oop', 'oops', 'object oriented', 'object oriented programming', 'object-oriented programming', 'design patterns', 'solid', 'inheritance', 'polymorphism'], subtopics: [ST.oop], keywords: [] },
  { names: ['c++', 'cpp', 'c plus plus'], subtopics: [ST.oop, ST.bits], keywords: ['c++'] },
  { names: ['c', 'c language', 'embedded c', 'embedded'], subtopics: [ST.bits], keywords: [] },
  { names: ['operating system', 'operating systems', 'os', 'linux', 'unix', 'shell', 'bash', 'shell scripting', 'process scheduling'], subtopics: [ST.os], keywords: [] },
  { names: ['computer networks', 'computer network', 'networks', 'networking', 'cn', 'tcp ip', 'tcp/ip', 'http', 'dns', 'osi', 'network security', 'cisco', 'ccna'], subtopics: [ST.net], keywords: [] },
  { names: ['debugging', 'debug', 'testing', 'unit testing', 'junit', 'troubleshooting'], subtopics: [ST.debug], keywords: [] },
  { names: ['complexity', 'time complexity', 'space complexity', 'big o', 'big-o', 'asymptotic analysis'], subtopics: [ST.complexity], keywords: [] },
  { names: ['recursion', 'dynamic programming', 'dp', 'backtracking', 'divide and conquer'], subtopics: [ST.recursion, ST.algo], keywords: ['recursive'] },
  { names: ['bit manipulation', 'bitwise', 'bitwise operators', 'bits', 'operators'], subtopics: [ST.bits], keywords: ['bitwise'] },
]

const BY_NAME = new Map()
for (const entry of ALIASES) for (const name of entry.names) { const key = normaliseSkill(name); if (!BY_NAME.has(key)) BY_NAME.set(key, entry) }

/** "  Node.JS " -> "node js", "C++" -> "c++", "PL/SQL" -> "pl sql". Lower case, punctuation (except + and #) turned into spaces. */
export function normaliseSkill(skill) {
  return String(skill ?? '').toLowerCase().replace(/[^a-z0-9+#]+/g, ' ').trim().replace(/\s+/g, ' ')
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const wordRe = (word) => new RegExp(`(^|[^a-z0-9+#])${escapeRe(word)}($|[^a-z0-9+#])`, 'i')
const KEYWORD_RES = new Map()
const keywordRe = (word) => { if (!KEYWORD_RES.has(word)) KEYWORD_RES.set(word, wordRe(word)); return KEYWORD_RES.get(word) }

/** The plain skill names of a job: required first, then preferred, tidied and without repeats (case-insensitive). */
export function jobSkills(job) {
  const seen = new Set()
  const out = []
  for (const s of [...(job?.requiredSkills || []), ...(job?.preferredSkills || [])]) {
    const name = String((s && typeof s === 'object' ? s.name : s) ?? '').trim()
    const key = normaliseSkill(name)
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(name)
  }
  return out
}

/**
 * What a skill stands for in the bank: { skill, subtopics, keywords }. An unknown skill still matches a subtopic
 * that is named like it (for example "Operating Systems"), so new subtopics work without touching the alias map.
 */
export function resolveSkill(skill) {
  const key = normaliseSkill(skill)
  if (!key) return null
  const entry = BY_NAME.get(key)
  if (entry) return { skill, subtopics: entry.subtopics, keywords: entry.keywords }
  return { skill, subtopics: [], keywords: [], text: key }
}

/** Does this bank question test this (resolved) skill? */
export function questionMatchesSkill(question, resolved) {
  if (!resolved) return false
  const sub = String(question.subtopic || '')
  if (resolved.subtopics.includes(sub)) return true
  if (resolved.text && resolved.text.length >= 3 && normaliseSkill(sub).includes(resolved.text)) return true
  const prompt = String(question.prompt || '')
  return resolved.keywords.some((k) => keywordRe(k).test(prompt))
}

const resolveAll = (skills) => (skills || []).map(resolveSkill).filter(Boolean)

/** Names of the skills (in the order given) that a question tests. */
export function skillsOfQuestion(question, skills) {
  return resolveAll(skills).filter((r) => questionMatchesSkill(question, r)).map((r) => r.skill)
}

/** Does the question test at least one of the skills? */
export function matchesAnySkill(question, skills) {
  return resolveAll(skills).some((r) => questionMatchesSkill(question, r))
}

/**
 * What the bank can offer for these skills, among the Coding & Technical questions:
 * { matched: [{ skill, count }], unmatched: [skill] } where unmatched skills have no question at all.
 */
export function analyseSkills(bank, skills, topic = TECH_TOPIC) {
  const pool = (bank || []).filter((q) => q.topic === topic)
  const matched = []
  const unmatched = []
  for (const r of resolveAll(skills)) {
    const count = pool.filter((q) => questionMatchesSkill(q, r)).length
    if (count > 0) matched.push({ skill: r.skill, count })
    else unmatched.push(r.skill)
  }
  return { matched, unmatched }
}

/**
 * For the questions actually chosen: the skills that got at least one question and how many of the slot's questions
 * test a job skill, e.g. { skills: ['Java', 'SQL'], matchedCount: 3, total: 4 }. Only the technical slot is counted.
 */
export function describeSkillMatch(questions, skills, topic = TECH_TOPIC) {
  const tech = (questions || []).filter((q) => q.topic === topic)
  const resolved = resolveAll(skills)
  const hit = new Set()
  let matchedCount = 0
  for (const q of tech) {
    let any = false
    for (const r of resolved) if (questionMatchesSkill(q, r)) { hit.add(r.skill); any = true }
    if (any) matchedCount++
  }
  return { skills: resolved.map((r) => r.skill).filter((s) => hit.has(s)), matchedCount, total: tech.length }
}

/** The sentence shown after a template is applied, or '' when there is nothing to say. */
export function matchSummary({ skills, matchedCount, total }) {
  if (!total) return ''
  if (!skills.length) return "No technical question matched this job's skills, so they were picked at random."
  return `Matched to this job's skills: ${skills.join(', ')} — ${matchedCount} of ${total} technical question${total === 1 ? '' : 's'}`
}

/**
 * Chooses `count` questions from `pool` that match the skills, spreading them over the skills (required ones first) rather than
 * taking them all from one, and keeping to about `hardShare` HARD. `random` is injectable.
 */
export function pickMatching(pool, skills, count, { random = Math.random, hardShare = 0.7 } = {}) {
  const shuf = (list) => {
    const a = [...list]
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
    return a
  }
  const resolved = resolveAll(skills)
  const taken = new Set()
  const groups = resolved
    .map((r) => ({ skill: r.skill, hard: shuf(pool.filter((q) => q.difficulty === 'HARD' && questionMatchesSkill(q, r))), rest: shuf(pool.filter((q) => q.difficulty !== 'HARD' && questionMatchesSkill(q, r))) }))
    .filter((g) => g.hard.length + g.rest.length > 0)
  const hardTarget = Math.round(count * hardShare)
  const chosen = []
  let hardPicked = 0
  const take = (list) => { while (list.length) { const q = list.shift(); if (!taken.has(q.id)) { taken.add(q.id); return q } } return null }
  for (let k = 0; chosen.length < count && groups.length; k++) {
    let got = null
    for (let g = 0; g < groups.length && !got; g++) {
      const group = groups[(k + g) % groups.length]
      const order = hardPicked < hardTarget ? [group.hard, group.rest] : [group.rest, group.hard]
      got = take(order[0]) || take(order[1])
    }
    if (!got) break // nothing left in any group
    if (got.difficulty === 'HARD') hardPicked++
    chosen.push(got)
  }
  return chosen
}
