import { afterEach, describe, expect, it, vi } from 'vitest'
import api, { NO_REFRESH, setSessionExpiredHandler } from './api'
import { certificateService } from './certificateService'
import { calendarService } from './calendarService'

const original = api.defaults.adapter
afterEach(() => { api.defaults.adapter = original; setSessionExpiredHandler(() => {}) })

/** Replaces the network: `answers(config)` returns { status, data }. Records every request. */
function fakeNetwork(answers) {
  const seen = []
  api.defaults.adapter = async (config) => {
    seen.push({ method: config.method, url: config.url, params: config.params, responseType: config.responseType })
    const { status, data } = answers(config)
    const response = { status, data, headers: {}, config, statusText: String(status) }
    if (status >= 400) throw Object.assign(new Error(`HTTP ${status}`), { config, response, isAxiosError: true })
    return response
  }
  return seen
}

describe('session refresh', () => {
  it('exempts the public area (certificate verification) from the silent 401 refresh', () => {
    expect(NO_REFRESH).toContain('/public/')
  })

  it('does not call /auth/refresh when a public request fails with 401 or 429', async () => {
    const seen = fakeNetwork(() => ({ status: 401, data: { message: 'no' } }))
    await expect(certificateService.verify('abc12345')).rejects.toMatchObject({ response: { status: 401 } })
    expect(seen.map((r) => r.url)).toEqual(['/public/verify/abc12345'])
    const seen2 = fakeNetwork(() => ({ status: 429, data: { message: 'slow down' } }))
    await expect(certificateService.verify('abc12345')).rejects.toMatchObject({ response: { status: 429 } })
    expect(seen2).toHaveLength(1)
  })

  it('still refreshes once for a normal request that gets 401, then retries it', async () => {
    let first = true
    const seen = fakeNetwork((c) => {
      if (c.url === '/auth/refresh') return { status: 200, data: {} }
      if (first) { first = false; return { status: 401, data: {} } }
      return { status: 200, data: [{ code: 'x' }] }
    })
    expect(await certificateService.mine()).toEqual([{ code: 'x' }])
    expect(seen.map((r) => r.url)).toEqual(['/students/certificates', '/auth/refresh', '/students/certificates'])
  })
})

describe('new endpoints', () => {
  it('encodes the verification code in the path', async () => {
    const seen = fakeNetwork(() => ({ status: 200, data: { valid: true } }))
    await certificateService.verify('a/b c')
    expect(seen[0].url).toBe('/public/verify/a%2Fb%20c')
  })

  it('creates a certificate with POST and lists them with GET', async () => {
    const seen = fakeNetwork(() => ({ status: 200, data: {} }))
    await certificateService.create(7)
    await certificateService.mine()
    expect(seen.map((r) => `${r.method} ${r.url}`)).toEqual(['post /students/offers/7/certificate', 'get /students/certificates'])
  })

  it('downloads calendars as blobs', async () => {
    const seen = fakeNetwork(() => ({ status: 200, data: new Blob(['x']) }))
    await calendarService.mine()
    await calendarService.interview(12)
    expect(seen.map((r) => `${r.url}|${r.responseType}`)).toEqual(['/calendar/me.ics|blob', '/interviews/12/calendar.ics|blob'])
  })

  it('sends jobId only when given, to the resume analysis, and has the new student endpoints', async () => {
    const { studentService } = await import('./studentService')
    const { studentJobService } = await import('./jobService')
    const seen = fakeNetwork(() => ({ status: 200, data: {} }))
    await studentService.resumeAnalysis(4)
    await studentService.resumeAnalysis(4, 9)
    await studentJobService.jobMatch(3)
    await studentJobService.skillInsights()
    expect(seen.map((r) => `${r.url}|${JSON.stringify(r.params ?? null)}`)).toEqual([
      '/students/resume/4/analysis|null', '/students/resume/4/analysis|{"jobId":9}', '/students/jobs/3/match|null', '/students/insights/skills|null',
    ])
  })
})
