import { Briefcase, Building2, ClipboardList, GraduationCap } from 'lucide-react'
import api from './api'

/**
 * Live sources for the command palette. Each one calls an endpoint the matching list page already uses (same `q` parameter,
 * same response shape) and maps its rows to { id, label, sub, to, meta }. They take an AbortSignal so a superseded
 * search is really cancelled, not just ignored.
 */
export const SEARCH_LIMIT = 5

const rows = (url, q, signal) => api.get(url, { params: { q, size: SEARCH_LIMIT }, signal }).then((r) => (Array.isArray(r.data?.items) ? r.data.items : []))
const join = (...parts) => parts.filter(Boolean).join(' · ')
const words = (v) => (v ? String(v).replace(/_/g, ' ').toLowerCase() : '')

const SOURCES = {
  STUDENT: [
    {
      key: 'jobs', label: 'Jobs', icon: Briefcase,
      // /students/jobs wraps each row: { job, eligibility }
      search: (q, signal) => rows('/students/jobs', q, signal).then((list) => list.filter((r) => r.job).map(({ job }) => ({
        id: `job-${job.id}`, label: job.title, sub: join(job.companyName, job.location), to: `/student/jobs/${job.id}`,
      }))),
    },
    {
      key: 'companies', label: 'Companies', icon: Building2,
      search: (q, signal) => rows('/students/companies', q, signal).then((list) => list.map((c) => ({
        id: `company-${c.id}`, label: c.name, sub: join(c.industry, c.headquarters), to: `/student/companies/${c.id}`,
      }))),
    },
  ],
  RECRUITER: [
    {
      key: 'jobs', label: 'Your jobs', icon: Briefcase,
      search: (q, signal) => rows('/recruiters/jobs', q, signal).then((list) => list.map((j) => ({
        id: `job-${j.id}`, label: j.title, sub: join(words(j.status), j.location), to: `/recruiter/jobs/${j.id}/edit`,
      }))),
    },
    {
      key: 'applications', label: 'Applications', icon: ClipboardList,
      search: (q, signal) => rows('/recruiters/applications', q, signal).then((list) => list.map((a) => ({
        id: `application-${a.applicationId}`, label: a.studentName, sub: join(a.jobTitle, words(a.status)), to: `/recruiter/applications/${a.applicationId}`,
      }))),
    },
  ],
  ADMIN: [
    {
      key: 'students', label: 'Students', icon: GraduationCap,
      search: (q, signal) => rows('/admin/students', q, signal).then((list) => list.map((s) => ({
        id: `student-${s.profileId}`, label: s.fullName, sub: join(s.email, s.rollNumber), to: '/admin/students',
      }))),
    },
    {
      key: 'companies', label: 'Companies', icon: Building2,
      search: (q, signal) => rows('/admin/companies', q, signal).then((list) => list.map((c) => ({
        id: `company-${c.id}`, label: c.name, sub: join(c.industry, words(c.status)), to: '/admin/companies',
      }))),
    },
    {
      key: 'jobs', label: 'Jobs', icon: Briefcase,
      search: (q, signal) => rows('/admin/jobs', q, signal).then((list) => list.map((j) => ({
        id: `job-${j.id}`, label: j.title, sub: join(j.companyName, words(j.status)), to: '/admin/jobs',
      }))),
    },
  ],
}

const EMPTY = Object.freeze([])

/** The live sources for a role (stable array, so it can be a hook dependency). */
export const searchSourcesFor = (role) => SOURCES[role] || EMPTY
