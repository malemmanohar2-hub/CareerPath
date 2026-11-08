import { beforeEach, describe, expect, it, vi } from 'vitest'

const get = vi.hoisted(() => vi.fn())
vi.mock('./api', () => ({ default: { get } }))

import { searchSourcesFor, SEARCH_LIMIT } from './searchService'

const signal = new AbortController().signal
const find = (role, key) => searchSourcesFor(role).find((s) => s.key === key)

beforeEach(() => get.mockReset())

describe('searchSourcesFor', () => {
  it('offers jobs and companies to students, jobs and applications to recruiters, three sources to admins', () => {
    expect(searchSourcesFor('STUDENT').map((s) => s.key)).toEqual(['jobs', 'companies'])
    expect(searchSourcesFor('RECRUITER').map((s) => s.key)).toEqual(['jobs', 'applications'])
    expect(searchSourcesFor('ADMIN').map((s) => s.key)).toEqual(['students', 'companies', 'jobs'])
    expect(searchSourcesFor('NOBODY')).toEqual([])
  })

  it('searches the student job list with q, a small page and the abort signal, and unwraps { job }', async () => {
    get.mockResolvedValue({ data: { items: [{ job: { id: 7, title: 'Backend Engineer', companyName: 'Nimbus Labs', location: 'Pune' }, eligibility: {} }] } })
    const out = await find('STUDENT', 'jobs').search('back', signal)
    expect(get).toHaveBeenCalledWith('/students/jobs', { params: { q: 'back', size: SEARCH_LIMIT }, signal })
    expect(out).toEqual([{ id: 'job-7', label: 'Backend Engineer', sub: 'Nimbus Labs · Pune', to: '/student/jobs/7' }])
  })

  it('maps companies, recruiter jobs and applications to the pages that open them', async () => {
    get.mockResolvedValueOnce({ data: { items: [{ id: 3, name: 'Acme', industry: 'Data', headquarters: null }] } })
    expect(await find('STUDENT', 'companies').search('ac', signal)).toEqual([{ id: 'company-3', label: 'Acme', sub: 'Data', to: '/student/companies/3' }])
    get.mockResolvedValueOnce({ data: { items: [{ id: 5, title: 'Intern', status: 'PUBLISHED', location: 'Delhi' }] } })
    expect(await find('RECRUITER', 'jobs').search('in', signal)).toEqual([{ id: 'job-5', label: 'Intern', sub: 'published · Delhi', to: '/recruiter/jobs/5/edit' }])
    get.mockResolvedValueOnce({ data: { items: [{ applicationId: 9, studentName: 'Ananya Iyer', jobTitle: 'Backend', status: 'HR_INTERVIEW' }] } })
    expect(await find('RECRUITER', 'applications').search('an', signal)).toEqual([{ id: 'application-9', label: 'Ananya Iyer', sub: 'Backend · hr interview', to: '/recruiter/applications/9' }])
    expect(get.mock.calls.map((c) => c[0])).toEqual(['/students/companies', '/recruiters/jobs', '/recruiters/applications'])
  })

  it('maps admin students, companies and jobs to their management lists', async () => {
    get.mockResolvedValueOnce({ data: { items: [{ profileId: 1, fullName: 'Yash Gupta', email: 'y@x.example', rollNumber: 'R1' }] } })
    expect(await find('ADMIN', 'students').search('ya', signal)).toEqual([{ id: 'student-1', label: 'Yash Gupta', sub: 'y@x.example · R1', to: '/admin/students' }])
    get.mockResolvedValueOnce({ data: { items: [{ id: 2, name: 'Veridian', industry: 'IT', status: 'APPROVED' }] } })
    expect((await find('ADMIN', 'companies').search('ve', signal))[0]).toMatchObject({ label: 'Veridian', to: '/admin/companies' })
    get.mockResolvedValueOnce({ data: { items: [{ id: 4, title: 'Full Stack', companyName: 'Veridian', status: 'PUBLISHED' }] } })
    expect((await find('ADMIN', 'jobs').search('fu', signal))[0]).toMatchObject({ label: 'Full Stack', sub: 'Veridian · published', to: '/admin/jobs' })
  })

  it('tolerates an unexpected response body', async () => {
    get.mockResolvedValue({ data: null })
    expect(await find('STUDENT', 'companies').search('zz', signal)).toEqual([])
  })
})
