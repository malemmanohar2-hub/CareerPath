import { describe, expect, it } from 'vitest'
import AppRoutes from './AppRoutes'
import { NAV, NAV_GROUPS } from '../utils/navigation'

// The route table is only ever loaded by the app itself, so a slip here (two pages imported under one name, a bad path)
// would otherwise show up only in the browser or the production build.
describe('route table', () => {
  it('loads without clashing names', () => {
    expect(AppRoutes).toBeTypeOf('function')
  })

  it('shows every ready menu item in the sidebar of its role', () => {
    for (const role of Object.keys(NAV)) {
      const shown = new Set(NAV_GROUPS[role].flatMap((g) => g.items.map((i) => i.label)))
      for (const item of NAV[role].filter((i) => i.ready)) {
        expect(shown.has(item.label), `${role}: "${item.label}" is defined but not placed in a sidebar group`).toBe(true)
      }
    }
  })

  it('has a page behind every sidebar link of every role', async () => {
    const source = await import('./AppRoutes.jsx?raw').then((m) => m.default)
    for (const role of Object.keys(NAV)) {
      for (const item of NAV[role].filter((i) => i.ready)) {
        expect(source, `${role}: ${item.label} -> ${item.to}`).toContain(`path="${item.to}"`)
      }
    }
  })

  it('offers aptitude practice to students only, in the Opportunities group', async () => {
    const practice = NAV.STUDENT.find((i) => i.label === 'Practice')
    expect(practice).toMatchObject({ to: '/student/practice', ready: true, phase: 12 })
    const group = NAV_GROUPS.STUDENT.find((g) => g.items.some((i) => i.label === 'Practice'))
    expect(group.title).toBe('Opportunities')
    for (const role of ['RECRUITER', 'ADMIN']) expect(NAV[role].some((i) => i.label === 'Practice')).toBe(false)
    const source = await import('./AppRoutes.jsx?raw').then((m) => m.default)
    expect(source).toContain('path="/student/practice"')
  })

  it('puts the video call on a full-screen route behind the login guard for any role, outside the dashboard layout', async () => {
    const source = await import('./AppRoutes.jsx?raw').then((m) => m.default)
    const at = source.indexOf('path="/call/:id"')
    expect(at).toBeGreaterThan(-1)
    // the nearest route element above it is the plain guard (no roles list), and the dashboard layout is not between them
    const before = source.slice(0, at)
    const guard = before.lastIndexOf('<Route element={<ProtectedRoute')
    expect(before.slice(guard, guard + 60)).toContain('<ProtectedRoute />')
    expect(before.slice(guard)).not.toContain('DashboardLayout')
    expect(source.slice(at, at + 80)).toContain('<InterviewCall />')
  })

  it('serves the certificate and verify pages publicly: outside every guard and outside the dashboard layout', async () => {
    const source = await import('./AppRoutes.jsx?raw').then((m) => m.default)
    for (const [path, page] of [['/certificate/:code', '<Certificate />'], ['/verify/:code', '<VerifyCertificate />']]) {
      const at = source.indexOf(`path="${path}"`)
      expect(at, path).toBeGreaterThan(-1)
      expect(source.slice(at, at + 90)).toContain(page)
      // walk back to the nearest route that opens a group: it must be the whole <Routes>, not a guard or a layout
      const before = source.slice(0, at)
      const opens = [...before.matchAll(/^\s*<Route element=\{.*\}>\s*$|^\s*<\/Route>\s*$/gm)]
      let depth = 0
      for (let i = opens.length - 1; i >= 0; i--) depth += opens[i][0].trim() === '</Route>' ? -1 : 1
      expect(depth, `${path} must not sit inside a guarded group`).toBe(0)
    }
  })

  it('serves the resume builder to students only, inside the dashboard layout, and links it under My profile', async () => {
    const source = await import('./AppRoutes.jsx?raw').then((m) => m.default)
    const at = source.indexOf('path="/student/resume/builder"')
    expect(at).toBeGreaterThan(-1)
    expect(source.slice(at, at + 90)).toContain('<ResumeBuilder />')
    // the nearest guard above it is the STUDENT one, and the dashboard layout sits between that guard and the route
    const before = source.slice(0, at)
    const guard = before.lastIndexOf('<Route element={<ProtectedRoute')
    expect(before.slice(guard, guard + 70)).toContain("roles={['STUDENT']}")
    expect(before.slice(guard)).toContain('<DashboardLayout />')

    const item = NAV.STUDENT.find((i) => i.label === 'Resume Builder')
    expect(item).toMatchObject({ to: '/student/resume/builder', ready: true })
    const group = NAV_GROUPS.STUDENT.find((g) => g.items.some((i) => i.label === 'Resume Builder'))
    expect(group.title).toBe('My profile')
    expect(group.items.map((i) => i.label).indexOf('Resume Builder')).toBe(group.items.map((i) => i.label).indexOf('My Resume') + 1)
    for (const role of ['RECRUITER', 'ADMIN']) expect(NAV[role].some((i) => i.label === 'Resume Builder')).toBe(false)
  })

  it('keeps "My Resume" from lighting up on the builder page (exact match)', () => {
    expect(NAV.STUDENT.find((i) => i.label === 'My Resume').end).toBe(true)
  })

  it('serves the leaderboard to students only, inside the dashboard layout, in the menu right after Mock interview', async () => {
    const source = await import('./AppRoutes.jsx?raw').then((m) => m.default)
    const at = source.indexOf('path="/student/leaderboard"')
    expect(at).toBeGreaterThan(-1)
    expect(source.slice(at, at + 90)).toContain('<StudentLeaderboard />')
    const before = source.slice(0, at)
    const guard = before.lastIndexOf('<Route element={<ProtectedRoute')
    expect(before.slice(guard, guard + 70)).toContain("roles={['STUDENT']}")
    expect(before.slice(guard)).toContain('<DashboardLayout />')
    expect(NAV.STUDENT.find((i) => i.label === 'Leaderboard')).toMatchObject({ to: '/student/leaderboard', ready: true })
    const group = NAV_GROUPS.STUDENT.find((g) => g.items.some((i) => i.label === 'Leaderboard'))
    expect(group.title).toBe('Opportunities')
    const labels = group.items.map((i) => i.label)
    expect(labels.indexOf('Leaderboard')).toBe(labels.indexOf('Mock interview') + 1)
    for (const role of ['RECRUITER', 'ADMIN']) expect(NAV[role].some((i) => i.label === 'Leaderboard')).toBe(false)
  })

  it('serves best-fit candidates to recruiters only, inside the dashboard layout', async () => {
    const source = await import('./AppRoutes.jsx?raw').then((m) => m.default)
    const at = source.indexOf('path="/recruiter/jobs/:id/best-fit"')
    expect(at).toBeGreaterThan(-1)
    expect(source.slice(at, at + 90)).toContain('<BestFit />')
    const before = source.slice(0, at)
    const guard = before.lastIndexOf('<Route element={<ProtectedRoute')
    expect(before.slice(guard, guard + 70)).toContain("roles={['RECRUITER']}")
    expect(before.slice(guard)).toContain('<DashboardLayout />')
  })
})
