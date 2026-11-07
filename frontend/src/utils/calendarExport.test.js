import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { downloadErrorMessage, downloadIcs, interviewFilename, safeIcsName, scheduleFilename } from './calendarExport'

describe('safeIcsName', () => {
  it('keeps safe names and always ends in .ics exactly once', () => {
    expect(safeIcsName('campushire-interview-12')).toBe('campushire-interview-12.ics')
    expect(safeIcsName('already.ics')).toBe('already.ics')
    expect(safeIcsName('Already.ICS')).toBe('Already.ics')
  })
  it('removes path tricks, spaces and unsafe characters', () => {
    expect(safeIcsName('../../etc/passwd')).toBe('etc-passwd.ics')
    expect(safeIcsName('my schedule: week 3?*')).toBe('my-schedule-week-3.ics')
    expect(safeIcsName('C:\\evil\\name')).toBe('C-evil-name.ics')
    expect(safeIcsName('naïve café')).toBe('naive-cafe.ics')
    expect(safeIcsName('"><script>')).toBe('script.ics')
  })
  it('never returns an empty or hidden name, and caps the length', () => {
    expect(safeIcsName('')).toBe('campushire-calendar.ics')
    expect(safeIcsName(null)).toBe('campushire-calendar.ics')
    expect(safeIcsName('***')).toBe('campushire-calendar.ics')
    expect(safeIcsName('.hidden')).toBe('hidden.ics')
    expect(safeIcsName('a'.repeat(300)).length).toBe(84)
  })
  it('names the downloads', () => {
    expect(scheduleFilename()).toBe('campushire-schedule.ics')
    expect(interviewFilename(12)).toBe('campushire-interview-12.ics')
    expect(interviewFilename('7/../8')).toBe('campushire-interview-7-..-8.ics')
  })
})

describe('downloadIcs', () => {
  let created
  beforeEach(() => {
    vi.useFakeTimers()
    created = []
    URL.createObjectURL = vi.fn((b) => { created.push(b); return 'blob:ics-1' })
    URL.revokeObjectURL = vi.fn()
  })
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

  it('clicks a hidden link with a safe download name, then removes it and revokes the URL', () => {
    let clicked = null
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () { clicked = { href: this.href, download: this.download, inDom: document.body.contains(this) } })
    downloadIcs(new Blob(['BEGIN:VCALENDAR'], { type: 'text/calendar' }), '../my plan')
    expect(click).toHaveBeenCalledTimes(1)
    expect(clicked).toMatchObject({ href: 'blob:ics-1', download: 'my-plan.ics', inDom: true })
    expect(document.querySelector('a[download]')).toBeNull() // removed again
    expect(URL.revokeObjectURL).not.toHaveBeenCalled() // some browsers start the download after click returns
    vi.advanceTimersByTime(1000)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:ics-1')
  })

  it('labels the data as text/calendar even if the server sent something else', () => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    downloadIcs(new Blob(['x'], { type: 'application/octet-stream' }), 'a')
    expect(created[0].type).toMatch(/^text\/calendar/)
  })

  it('still revokes the URL if the click throws', () => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => { throw new Error('blocked') })
    expect(() => downloadIcs(new Blob(['x']), 'a')).toThrow('blocked')
    vi.advanceTimersByTime(1000)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:ics-1')
  })
})

describe('downloadErrorMessage', () => {
  it('reads the server message out of a Blob error body', async () => {
    const e = { response: { status: 404, data: new Blob([JSON.stringify({ message: 'Interview not found.' })]) } }
    expect(await downloadErrorMessage(e)).toBe('Interview not found.')
  })
  it('falls back to the generic wording for a non-JSON body, a missing body and no response', async () => {
    expect(await downloadErrorMessage({ response: { status: 500, data: new Blob(['<html>']) } })).toMatch(/Something went wrong/)
    expect(await downloadErrorMessage({ response: { status: 500, data: { message: 'Plain JSON message.' } } })).toBe('Plain JSON message.')
    expect(await downloadErrorMessage(new Error('Network Error'))).toMatch(/Cannot reach the server/)
  })
})
