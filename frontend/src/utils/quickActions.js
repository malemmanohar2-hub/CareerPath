import { Brain, BookOpen, ClipboardCheck, ClipboardList, FilePenLine, FileBarChart, Megaphone, Moon, PlusSquare, ScrollText, Sparkles, Sun } from 'lucide-react'

const GROUP = 'Quick actions'
const link = (label, icon, to, keywords = []) => ({ label, icon, to, keywords, group: GROUP })
const act = (label, icon, action, keywords = []) => ({ label, icon, action, keywords, group: GROUP })

/**
 * Per-role shortcuts of the command palette. Every `to` is a route that exists in routes/AppRoutes.jsx (a test checks that).
 * `assistant`: { enabled, open } from the assistant provider; `theme`: { dark, toggle }.
 */
export function getQuickActions(role, { assistant, theme } = {}) {
  const toggleTheme = theme
    ? [act('Toggle theme', theme.dark ? Sun : Moon, theme.toggle, ['dark mode', 'light mode', 'appearance', 'night'])]
    : []
  switch (role) {
    case 'STUDENT':
      return [
        ...(assistant?.enabled ? [act('Ask the assistant', Sparkles, () => assistant.open(), ['help', 'ai', 'chat', 'open assistant'])] : []),
        link('Practice aptitude', Brain, '/student/practice', ['quiz', 'mock test', 'reasoning', 'prepare']),
        link('Build my resume', FilePenLine, '/student/resume/builder', ['cv', 'resume builder', 'template']),
        link('Take an online exam', ClipboardCheck, '/student/exams', ['test', 'assessment']),
        link('Placement resources', BookOpen, '/student/resources', ['preparation', 'guides']),
        ...toggleTheme,
      ]
    case 'RECRUITER':
      return [
        link('Post a job', PlusSquare, '/recruiter/jobs/new', ['new job', 'create job', 'hire', 'opening']),
        link('New exam', ClipboardCheck, '/recruiter/exams/new', ['create exam', 'test', 'assessment']),
        link('Review applications', ClipboardList, '/recruiter/applications', ['candidates', 'pipeline', 'shortlist']),
        ...toggleTheme,
      ]
    case 'ADMIN':
      return [
        link('Reports', FileBarChart, '/admin/reports', ['download', 'export', 'csv']),
        link('Announcements', Megaphone, '/admin/announcements', ['broadcast', 'notice', 'post']),
        link('Audit log', ScrollText, '/admin/audit', ['history', 'activity', 'security']),
        ...toggleTheme,
      ]
    default:
      return [...toggleTheme]
  }
}
