import { Bell, Briefcase, CalendarClock, ClipboardCheck, ClipboardList, Handshake, Hourglass } from 'lucide-react'

/** Icon and colour for a notification type: EXAM_*, INTERVIEW_*, OFFER_*, APPLICATION_*, JOB_ALERT, JOB_DEADLINE, anything else. */
export function notificationMeta(type = '') {
  const t = String(type || '').toUpperCase()
  if (t.startsWith('EXAM')) return { icon: ClipboardCheck, tone: 'violet', kind: 'exam' }
  if (t.startsWith('INTERVIEW')) return { icon: CalendarClock, tone: 'amber', kind: 'interview' }
  if (t.startsWith('OFFER')) return { icon: Handshake, tone: 'green', kind: 'offer' }
  if (t.startsWith('APPLICATION')) return { icon: ClipboardList, tone: 'blue', kind: 'application' }
  if (t === 'JOB_DEADLINE') return { icon: Hourglass, tone: 'rose', kind: 'deadline' }
  if (t === 'JOB_ALERT') return { icon: Briefcase, tone: 'blue', kind: 'job' }
  return { icon: Bell, tone: 'navy', kind: 'default' }
}

/** Tailwind classes for the round icon bubble of each tone (all have dark-mode remaps in index.css). */
export const TONE_BUBBLE = {
  blue: 'from-sky-100 to-sky-50 text-sky-600',
  violet: 'from-violet-100 to-violet-50 text-violet-600',
  green: 'from-emerald-100 to-emerald-50 text-emerald-600',
  amber: 'from-amber-100 to-amber-50 text-amber-600',
  rose: 'from-rose-100 to-rose-50 text-rose-600',
  navy: 'from-navy-100 to-navy-50 text-navy-600',
}
