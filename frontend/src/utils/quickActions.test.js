import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { getQuickActions } from './quickActions'

const routes = new Set([...readFileSync(resolve(process.cwd(), 'src/routes/AppRoutes.jsx'), 'utf8').matchAll(/path="([^"]+)"/g)].map((m) => m[1]))
const theme = { dark: false, toggle: vi.fn() }

describe('getQuickActions', () => {
  it.each(['STUDENT', 'RECRUITER', 'ADMIN'])('%s actions only link to pages that exist in the router', (role) => {
    const list = getQuickActions(role, { assistant: { enabled: true, open: () => {} }, theme })
    expect(list.length).toBeGreaterThan(2)
    for (const a of list.filter((x) => x.to)) expect(routes.has(a.to), `${a.label} -> ${a.to}`).toBe(true)
  })

  it('gives students the assistant (only when enabled), practice, the resume builder and a theme toggle', () => {
    const open = vi.fn()
    const labels = (assistant) => getQuickActions('STUDENT', { assistant, theme }).map((a) => a.label)
    expect(labels({ enabled: true, open })).toEqual(expect.arrayContaining(['Ask the assistant', 'Practice aptitude', 'Build my resume', 'Toggle theme']))
    expect(labels({ enabled: false, open })).not.toContain('Ask the assistant')
    getQuickActions('STUDENT', { assistant: { enabled: true, open }, theme }).find((a) => a.label === 'Ask the assistant').action()
    expect(open).toHaveBeenCalledTimes(1)
  })

  it('gives recruiters and admins their own shortcuts', () => {
    expect(getQuickActions('RECRUITER', { theme }).map((a) => a.label)).toEqual(expect.arrayContaining(['Post a job', 'New exam', 'Review applications']))
    expect(getQuickActions('ADMIN', { theme }).map((a) => a.label)).toEqual(expect.arrayContaining(['Reports', 'Announcements', 'Audit log']))
    expect(getQuickActions('RECRUITER', { theme }).map((a) => a.label)).not.toContain('Ask the assistant')
  })

  it('toggle theme calls the toggle and is left out without a theme', () => {
    getQuickActions('ADMIN', { theme }).find((a) => a.label === 'Toggle theme').action()
    expect(theme.toggle).toHaveBeenCalled()
    expect(getQuickActions('ADMIN').map((a) => a.label)).not.toContain('Toggle theme')
  })
})
