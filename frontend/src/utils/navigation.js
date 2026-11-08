import {
  LayoutDashboard, User, FileText, FolderGit2, Award, Briefcase, ClipboardList, CalendarClock, Bell,
  BookOpen, Settings, Building2, PlusSquare, ListChecks, Users, Search, UserCheck, Mail, Handshake,
  BarChart3, GraduationCap, Bookmark, ShieldCheck, Megaphone, Flag, ScrollText, FileBarChart, SlidersHorizontal, CalendarDays, ClipboardCheck, Brain, FilePenLine, Mic2, Trophy,
} from 'lucide-react'

/**
 * Sidebar definitions per role. `phase` is the build phase in which the page ships; items whose
 * `ready` flag is false render disabled (clearly labelled) instead of linking to a page that does not exist.
 */
const item = (label, icon, to, phase, ready = false, end) => ({ label, icon, to, phase, ready, end })

export const NAV = {
  STUDENT: [
    item('Dashboard', LayoutDashboard, '/student', 3, true),
    item('My Profile', User, '/student/profile', 4, true),
    item('My Resume', FileText, '/student/resume', 4, true, true), // exact match: the builder below is a sibling page, not a child
    item('Resume Builder', FilePenLine, '/student/resume/builder', 13, true),
    item('My Projects', FolderGit2, '/student/projects', 4, true),
    item('Skills & Certifications', Award, '/student/skills', 4, true),
    item('Browse Jobs', Briefcase, '/student/jobs', 6, true),
    item('Saved Jobs', Bookmark, '/student/saved', 10, true),
    item('Companies', Building2, '/student/companies', 10, true),
    item('My Applications', ClipboardList, '/student/applications', 6, true),
    item('Online Exams', ClipboardCheck, '/student/exams', 11, true),
    item('Practice', Brain, '/student/practice', 12, true),
    item('Mock interview', Mic2, '/student/mock-interview', 14, true),
    item('Leaderboard', Trophy, '/student/leaderboard', 15, true),
    item('My Offers', Handshake, '/student/offers', 8, true),
    item('Interview Schedule', CalendarClock, '/student/interviews', 8, true),
    item('Notifications', Bell, '/student/notifications', 8, true),
    item('Placement Resources', BookOpen, '/student/resources', 9, true),
    item('Account Settings', Settings, '/student/settings', 4, true),
  ],
  RECRUITER: [
    item('Dashboard', LayoutDashboard, '/recruiter', 3, true),
    item('Company Profile', Building2, '/recruiter/company', 5, true),
    item('Post a Job', PlusSquare, '/recruiter/jobs/new', 6, true),
    item('Manage Jobs', ListChecks, '/recruiter/jobs', 6, true, true),
    item('Applications', ClipboardList, '/recruiter/applications', 7, true),
    item('Candidate Search', Search, '/recruiter/candidates', 7, true),
    item('Shortlisted Students', UserCheck, '/recruiter/shortlisted', 7, true),
    item('Online Exams', ClipboardCheck, '/recruiter/exams', 11, true),
    item('Interview Management', CalendarClock, '/recruiter/interviews', 8, true),
    item('Notifications', Bell, '/recruiter/notifications', 8, true),
    item('Offers', Handshake, '/recruiter/offers', 8, true),
    item('Hiring Analytics', BarChart3, '/recruiter/analytics', 9, true),
    item('Account Settings', Settings, '/recruiter/settings', 4, true),
  ],
  ADMIN: [
    item('Dashboard', LayoutDashboard, '/admin', 3, true),
    item('Notifications', Bell, '/admin/notifications', 8, true),
    item('Student Management', GraduationCap, '/admin/students', 5, true),
    item('Recruiter Verification', ShieldCheck, '/admin/recruiters', 5, true),
    item('Company Management', Building2, '/admin/companies', 5, true),
    item('Job Management', Briefcase, '/admin/jobs', 6, true),
    item('Placement Drives', Flag, '/admin/drives', 6, true),
    item('Placement Calendar', CalendarDays, '/admin/calendar', 9, true),
    item('Applications', ClipboardList, '/admin/applications', 7, true),
    item('Online Exams', ClipboardCheck, '/admin/exams', 11, true),
    item('Interview Management', CalendarClock, '/admin/interviews', 8, true),
    item('Offers', Handshake, '/admin/offers', 8, true),
    item('Announcements', Megaphone, '/admin/announcements', 9, true),
    item('Placement Resources', BookOpen, '/admin/resources', 9, true),
    item('Placement Analytics', BarChart3, '/admin/analytics', 9, true),
    item('Reports', FileBarChart, '/admin/reports', 9, true),
    item('Audit Logs', ScrollText, '/admin/audit', 9, true),
    item('Email Delivery', Mail, '/admin/emails', 8, true),
    item('System Settings', SlidersHorizontal, '/admin/settings', 9, true),
    item('Account Settings', Settings, '/admin/account', 4, true),
  ],
}

export const ROLE_ICON = { STUDENT: Users, RECRUITER: Building2, ADMIN: ShieldCheck }

const GROUPS = {
  STUDENT: [
    ['Overview', ['Dashboard']],
    ['My profile', ['My Profile', 'My Resume', 'Resume Builder', 'My Projects', 'Skills & Certifications']],
    ['Opportunities', ['Browse Jobs', 'Saved Jobs', 'Companies', 'My Applications', 'Online Exams', 'Practice', 'Mock interview', 'Leaderboard', 'My Offers', 'Interview Schedule']],
    ['More', ['Notifications', 'Placement Resources', 'Account Settings']],
  ],
  RECRUITER: [
    ['Overview', ['Dashboard', 'Company Profile']],
    ['Hiring', ['Post a Job', 'Manage Jobs', 'Applications', 'Candidate Search', 'Shortlisted Students']],
    ['Process', ['Online Exams', 'Interview Management', 'Notifications', 'Offers', 'Hiring Analytics']],
    ['More', ['Account Settings']],
  ],
  ADMIN: [
    ['Overview', ['Dashboard', 'Notifications']],
    ['People', ['Student Management', 'Recruiter Verification', 'Company Management']],
    ['Placements', ['Job Management', 'Placement Drives', 'Placement Calendar', 'Applications', 'Online Exams', 'Interview Management', 'Offers']],
    ['Insights', ['Announcements', 'Placement Resources', 'Placement Analytics', 'Reports', 'Audit Logs']],
    ['System', ['Email Delivery', 'System Settings', 'Account Settings']],
  ],
}

/** Sidebar sections per role: [{ title, items: [navItem] }]. */
export const NAV_GROUPS = Object.fromEntries(
  Object.entries(GROUPS).map(([role, groups]) => [
    role,
    groups.map(([title, labels]) => ({ title, items: labels.map((l) => NAV[role].find((i) => i.label === l)).filter(Boolean) })),
  ]),
)

/** Where each role's "Account settings" lives. */
export const SETTINGS_PATH = { STUDENT: '/student/settings', RECRUITER: '/recruiter/settings', ADMIN: '/admin/account' }

/** Where each role's notification centre lives. */
export const NOTIFICATIONS_PATH = { STUDENT: '/student/notifications', RECRUITER: '/recruiter/notifications', ADMIN: '/admin/notifications' }
