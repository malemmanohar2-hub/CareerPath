import { describe, expect, it } from 'vitest'
import {
  addItem, cleanInput, completeness, countBullets, countSkills, draftSignature, draftToPlainText, emptyDraft, estimatePages, getIn,
  isEmpty, LIMITS, moveInArray, moveItem, newProject, normaliseDraft, publishBlocker, removeItem, sanitizeDraft, setIn, summaryStatus, toUrl,
  urlProblem, wordCount,
} from './resumeDraft'

const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ')

const fullDraft = () => normaliseDraft({
  template: 'modern',
  personal: { fullName: 'Asha Rao', headline: 'Backend developer', email: 'asha@college.edu', phone: '9876543210', location: 'Pune', links: [{ label: 'GitHub', url: 'https://github.com/asha' }] },
  summary: words(40),
  education: [{ institution: 'Demo Institute', degree: 'B.Tech', field: 'IT', startYear: '2022', endYear: '2026', grade: '8.4 CGPA' }],
  skills: [{ category: 'Languages', items: ['Java', 'Python', 'SQL'] }, { category: 'Tools', items: ['Git', 'Docker', 'Linux'] }],
  projects: [{ name: 'CampusHire', tech: 'Spring, React', link: 'https://example.com/p', bullets: ['Built a placement portal used by 500 students'] }],
  experience: [{ company: 'Acme', role: 'Intern', start: 'May 2025', end: 'Jul 2025', bullets: ['Cut report time by 30%'] }],
  certifications: [{ name: 'AWS Cloud Practitioner', issuer: 'Amazon', year: '2025' }],
  achievements: ['Smart India Hackathon finalist'],
})

describe('emptyDraft and normaliseDraft', () => {
  it('starts empty in the classic template', () => {
    const d = emptyDraft()
    expect(d.template).toBe('classic')
    expect(d.personal.links).toEqual([])
    for (const k of ['education', 'skills', 'projects', 'experience', 'certifications', 'achievements']) expect(d[k]).toEqual([])
    expect(isEmpty(d)).toBe(true)
  })

  it('turns garbage into a well-formed draft', () => {
    for (const bad of [null, undefined, 'x', 5, [], { personal: 3, education: 'no', skills: [null, 4, 'x'], projects: {}, achievements: [1, null, {}] }]) {
      const d = normaliseDraft(bad)
      expect(d.personal).toMatchObject({ fullName: '', links: [] })
      expect(Array.isArray(d.education) && Array.isArray(d.skills) && Array.isArray(d.projects)).toBe(true)
      expect(d.template).toBe('classic')
    }
    expect(normaliseDraft({ achievements: [1, null, {}, 'ok'] }).achievements).toEqual(['1', 'ok'])
  })

  it('gives every row its own id and keeps the template when it is valid', () => {
    const d = fullDraft()
    expect(d.template).toBe('modern')
    const ids = [...d.education, ...d.skills, ...d.projects, ...d.experience, ...d.certifications, ...d.personal.links].map((r) => r._id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.every(Boolean)).toBe(true)
    expect(normaliseDraft({ template: 'fancy' }).template).toBe('classic')
  })

  it('applies the limits: rows, bullets, characters', () => {
    const many = (n, make) => Array.from({ length: n }, (_, i) => make(i))
    const d = normaliseDraft({
      summary: 'x'.repeat(2000),
      education: many(20, () => ({ institution: 'I' })), projects: many(20, () => ({ name: 'P', bullets: many(20, (i) => `b${i}`.padEnd(500, 'z')) })),
      skills: many(15, () => ({ category: 'C', items: many(50, (i) => `s${i}`) })), achievements: many(20, (i) => `a${i}`),
      personal: { fullName: 'n'.repeat(500), links: many(20, () => ({ label: 'l', url: 'https://a.b' })) },
    })
    expect(d.summary).toHaveLength(LIMITS.summaryChars)
    expect(d.education).toHaveLength(LIMITS.education)
    expect(d.projects).toHaveLength(LIMITS.projects)
    expect(d.projects[0].bullets).toHaveLength(LIMITS.bullets)
    expect(d.projects[0].bullets[0]).toHaveLength(LIMITS.bulletChars)
    expect(d.skills).toHaveLength(LIMITS.skills)
    expect(d.skills[0].items).toHaveLength(LIMITS.items)
    expect(d.achievements).toHaveLength(LIMITS.achievements)
    expect(d.personal.fullName).toHaveLength(LIMITS.field)
    expect(d.personal.links).toHaveLength(LIMITS.links)
  })
})

describe('sanitizeDraft', () => {
  it('removes private ids and keeps the contract shape', () => {
    const s = sanitizeDraft(fullDraft())
    expect(JSON.stringify(s)).not.toContain('_id')
    expect(Object.keys(s).sort()).toEqual(['achievements', 'certifications', 'education', 'experience', 'personal', 'projects', 'skills', 'summary', 'template'])
    expect(Object.keys(s.education[0]).sort()).toEqual(['degree', 'endYear', 'field', 'grade', 'institution', 'startYear'])
    expect(Object.keys(s.projects[0]).sort()).toEqual(['bullets', 'link', 'name', 'tech'])
    expect(s.personal.links).toEqual([{ label: 'GitHub', url: 'https://github.com/asha' }])
  })

  it('strips < > and control characters, trims and collapses spaces', () => {
    const d = fullDraft()
    d.personal.fullName = '  Asha\u0000 <b>Rao</b>\n '
    d.projects[0].bullets = ['Used <script>x</script>  C++ templates\tand\nmore']
    const s = sanitizeDraft(d)
    expect(s.personal.fullName).toBe('Asha bRao/b')
    expect(s.projects[0].bullets[0]).toBe('Used scriptx/script C++ templates and more')
    expect(JSON.stringify(s)).not.toMatch(/[<>]/)
  })

  it('drops empty rows, blank bullets and rows that hold only an unusable link', () => {
    const d = fullDraft()
    d.education.push({ ...d.education[0], institution: '', degree: '', field: '', startYear: '', endYear: '', grade: '' })
    d.projects.push({ _id: 'x', name: '', tech: '', link: 'not a link', bullets: ['   '] })
    d.skills.push({ _id: 'y', category: '', items: [] })
    d.achievements = ['  ', 'Kept', '']
    d.experience[0].bullets = ['', 'Real bullet']
    const s = sanitizeDraft(d)
    expect(s.education).toHaveLength(1)
    expect(s.projects).toHaveLength(1)
    expect(s.skills).toHaveLength(2)
    expect(s.achievements).toEqual(['Kept'])
    expect(s.experience[0].bullets).toEqual(['Real bullet'])
  })

  it('only sends http(s) links, adds https to bare domains, labels links by host', () => {
    const d = emptyDraft()
    d.personal.fullName = 'A'
    d.personal.links = [
      { _id: '1', label: 'Me', url: 'github.com/asha' }, { _id: '2', label: '', url: 'https://www.linkedin.com/in/asha' },
      { _id: '3', label: 'Bad', url: 'javascript:alert(1)' }, { _id: '4', label: 'Empty', url: '' }, { _id: '5', label: 'Mail', url: 'mailto:a@b.co' },
    ]
    expect(sanitizeDraft(d).personal.links).toEqual([
      { label: 'Me', url: 'https://github.com/asha' }, { label: 'linkedin.com', url: 'https://www.linkedin.com/in/asha' },
    ])
  })

  it('removes repeated skills and invalid templates, and respects row limits', () => {
    const d = fullDraft()
    d.skills[0].items = ['Java', 'java', 'JAVA', 'Python']
    expect(sanitizeDraft(d).skills[0].items).toEqual(['Java', 'Python'])
    d.template = 'weird'
    expect(sanitizeDraft(d).template).toBe('classic')
  })

  it('has a signature that ignores ids and changes with content', () => {
    const a = fullDraft()
    const b = normaliseDraft(sanitizeDraft(a))
    expect(draftSignature(a)).toBe(draftSignature(b))
    b.summary += ' more'
    expect(draftSignature(a)).not.toBe(draftSignature(b))
  })
})

describe('urls', () => {
  it('urlProblem and toUrl', () => {
    expect(urlProblem('')).toBeNull()
    expect(urlProblem('https://a.co/x')).toBeNull()
    expect(urlProblem('ftp://a.co')).toMatch(/http/)
    expect(urlProblem('github.com/me')).toMatch(/http/)
    expect(toUrl('github.com/me')).toBe('https://github.com/me')
    expect(toUrl('http://a.co')).toBe('http://a.co')
    expect(toUrl('javascript:alert(1)')).toBe('')
    expect(toUrl('no spaces allowed.com')).toBe('')
    expect(toUrl('   ')).toBe('')
  })
  it('cleanInput removes only the unsafe characters, keeping newlines', () => {
    expect(cleanInput('a <b> c\u0000\nd')).toBe('a b c\nd')
  })
})

describe('counts and status', () => {
  it('counts words', () => {
    expect(wordCount('')).toBe(0)
    expect(wordCount('  one   two\nthree ')).toBe(3)
    expect(wordCount(null)).toBe(0)
  })
  it('judges the summary against 25-80 words', () => {
    expect(summaryStatus('')).toBe('empty')
    expect(summaryStatus(words(24))).toBe('short')
    expect(summaryStatus(words(25))).toBe('good')
    expect(summaryStatus(words(80))).toBe('good')
    expect(summaryStatus(words(81))).toBe('long')
  })
  it('counts skills and bullets', () => {
    const d = fullDraft()
    expect(countSkills(d)).toBe(6)
    expect(countBullets(d)).toBe(2)
  })
  it('reports which sections are complete and the percentage of the required ones', () => {
    const c = completeness(fullDraft())
    expect(c.sections).toEqual({ personal: true, summary: true, education: true, skills: true, projects: true, experience: true, certifications: true, achievements: true })
    expect(c).toMatchObject({ done: 5, total: 5, percent: 100 })
    const e = completeness(emptyDraft())
    expect(Object.values(e.sections).every((v) => v === false)).toBe(true)
    expect(e.percent).toBe(0)
    const d = fullDraft()
    d.summary = words(10)
    d.skills[1].items = []
    const part = completeness(d)
    expect(part.sections.summary).toBe(false)
    expect(part.sections.skills).toBe(false) // 3 skills is fewer than the 6 the review asks for
    expect(part.percent).toBe(60)
  })
})

describe('isEmpty and publishBlocker', () => {
  it('is empty until anything real is typed (the template does not count)', () => {
    const d = emptyDraft()
    d.template = 'compact'
    expect(isEmpty(d)).toBe(true)
    d.personal.fullName = '   '
    expect(isEmpty(d)).toBe(true)
    d.achievements = ['x']
    expect(isEmpty(d)).toBe(false)
    expect(isEmpty(fullDraft())).toBe(false)
  })
  it('blocks publishing without a name or without content, with a reason', () => {
    const d = emptyDraft()
    expect(publishBlocker(d)).toMatch(/full name/)
    d.personal.fullName = 'Asha'
    expect(publishBlocker(d)).toMatch(/content/)
    d.summary = 'Hello'
    expect(publishBlocker(d)).toBeNull()
    d.personal.fullName = '  '
    expect(publishBlocker(d)).toMatch(/full name/)
  })
})

describe('list editing', () => {
  it('moveInArray moves by one and ignores impossible moves', () => {
    expect(moveInArray([1, 2, 3], 1, -1)).toEqual([2, 1, 3])
    expect(moveInArray([1, 2, 3], 1, 1)).toEqual([1, 3, 2])
    const same = [1, 2, 3]
    expect(moveInArray(same, 0, -1)).toBe(same)
    expect(moveInArray(same, 2, 1)).toBe(same)
    expect(moveInArray(same, 5, 1)).toBe(same)
    expect(moveInArray(same, 1, 0)).toBe(same)
  })

  it('setIn and getIn work through arrays and objects without mutating', () => {
    const d = fullDraft()
    const next = setIn(d, ['projects', 0, 'bullets', 0], 'changed')
    expect(getIn(next, ['projects', 0, 'bullets', 0])).toBe('changed')
    expect(getIn(d, ['projects', 0, 'bullets', 0])).not.toBe('changed')
    expect(next.education).toBe(d.education) // untouched branches are shared
    expect(getIn(d, ['nope', 3, 'x'])).toBeUndefined()
  })

  it('adds the right kind of row to each list', () => {
    let d = emptyDraft()
    d = addItem(d, ['projects'])
    d = addItem(d, ['education'])
    d = addItem(d, ['skills'])
    d = addItem(d, ['achievements'])
    d = addItem(d, ['personal', 'links'])
    expect(d.projects[0]).toMatchObject({ name: '', bullets: [] })
    expect(d.projects[0]._id).toBeTruthy()
    expect(d.education[0]).toHaveProperty('institution', '')
    expect(d.skills[0]).toMatchObject({ category: '', items: [] })
    expect(d.achievements).toEqual([''])
    expect(d.personal.links[0]).toMatchObject({ label: '', url: '' })
    d = addItem(d, ['projects', 0, 'bullets'])
    expect(d.projects[0].bullets).toEqual([''])
  })

  it('refuses to add past the limit and returns the same draft', () => {
    let d = emptyDraft()
    for (let i = 0; i < LIMITS.projects + 3; i++) d = addItem(d, ['projects'])
    expect(d.projects).toHaveLength(LIMITS.projects)
    const same = addItem(d, ['projects'])
    expect(same).toBe(d)
    let b = addItem(emptyDraft(), ['projects'])
    for (let i = 0; i < LIMITS.bullets + 2; i++) b = addItem(b, ['projects', 0, 'bullets'], 'x')
    expect(b.projects[0].bullets).toHaveLength(LIMITS.bullets)
  })

  it('removes and moves rows, ignoring bad indexes', () => {
    let d = emptyDraft()
    d.projects = ['a', 'b', 'c'].map((name) => ({ ...newProject(), name }))
    expect(removeItem(d, ['projects'], 1).projects.map((p) => p.name)).toEqual(['a', 'c'])
    expect(removeItem(d, ['projects'], 9)).toBe(d)
    expect(moveItem(d, ['projects'], 2, -1).projects.map((p) => p.name)).toEqual(['a', 'c', 'b'])
    expect(moveItem(d, ['projects'], 0, -1)).toBe(d)
    d = moveItem(d, ['projects'], 0, 1)
    expect(d.projects.map((p) => p.name)).toEqual(['b', 'a', 'c'])
    // a moved row keeps its id, so React moves the same row
    expect(d.projects[1]._id).toBeTruthy()
  })
})

describe('draftToPlainText', () => {
  it('lists the content a keyword check should read, and nothing private', () => {
    const t = draftToPlainText(fullDraft())
    for (const bit of ['Asha Rao', 'Backend developer', 'Languages: Java, Python, SQL', 'CampusHire', 'Built a placement portal', 'Intern, Acme', 'AWS Cloud Practitioner', 'Smart India Hackathon']) expect(t).toContain(bit)
    expect(t).not.toContain('_id')
    expect(draftToPlainText(emptyDraft())).toBe('')
  })
})

describe('estimatePages', () => {
  it('is one page for a normal resume and grows with long content', () => {
    expect(estimatePages(emptyDraft())).toBe(1)
    expect(estimatePages(fullDraft())).toBe(1)
    const big = fullDraft()
    big.projects = Array.from({ length: 8 }, (_, i) => ({ ...newProject(), name: `Project ${i}`, bullets: Array.from({ length: 6 }, () => 'Implemented a feature that did something quite useful for many users in production'.repeat(2)) }))
    big.experience = Array.from({ length: 4 }, (_, i) => ({ _id: `e${i}`, company: 'Co', role: 'Dev', start: '', end: '', bullets: Array.from({ length: 6 }, () => 'Led the migration of a legacy service and cut costs significantly each month'.repeat(2)) }))
    expect(estimatePages(big)).toBeGreaterThanOrEqual(2)
    expect(estimatePages(big, 'compact')).toBeLessThanOrEqual(estimatePages(big, 'modern'))
  })
})
