import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CalendarDownloadButton from './CalendarDownloadButton'

const h = vi.hoisted(() => ({ toasts: [], downloads: [], mineFail: null, interviewFail: null, calls: [] }))
vi.mock('../context/ToastContext', () => ({ useToast: () => ({ success: (m) => h.toasts.push(['ok', m]), error: (m) => h.toasts.push(['err', m]), info: () => {} }) }))
vi.mock('../services/calendarService', () => ({
  calendarService: {
    mine: async () => { h.calls.push('mine'); if (h.mineFail) throw h.mineFail; return new Blob(['BEGIN:VCALENDAR\r\nEND:VCALENDAR'], { type: 'text/calendar' }) },
    interview: async (id) => { h.calls.push(`interview ${id}`); if (h.interviewFail) throw h.interviewFail; return new Blob(['BEGIN:VCALENDAR'], { type: 'text/calendar' }) },
  },
}))
vi.mock('../utils/calendarExport', async (orig) => ({ ...(await orig()), downloadIcs: (blob, name) => { h.downloads.push([blob, name]) } }))

beforeEach(() => { h.toasts.length = 0; h.downloads.length = 0; h.mineFail = null; h.interviewFail = null; h.calls.length = 0 })

describe('CalendarDownloadButton', () => {
  it('downloads the whole schedule with a safe file name and says so', async () => {
    const user = userEvent.setup()
    render(<CalendarDownloadButton />)
    await user.click(screen.getByRole('button', { name: 'Download my schedule (.ics)' }))
    await waitFor(() => expect(h.downloads).toHaveLength(1))
    expect(h.calls).toEqual(['mine'])
    expect(h.downloads[0][1]).toBe('campushire-schedule.ics')
    expect(h.toasts[0][0]).toBe('ok')
  })

  it('downloads one interview as "Add to calendar"', async () => {
    const user = userEvent.setup()
    render(<CalendarDownloadButton interviewId={12} variant="ghost" />)
    await user.click(screen.getByRole('button', { name: 'Add to calendar' }))
    await waitFor(() => expect(h.downloads).toHaveLength(1))
    expect(h.calls).toEqual(['interview 12'])
    expect(h.downloads[0][1]).toBe('campushire-interview-12.ics')
  })

  it('shows the server message in the toast when it fails, and can be tried again', async () => {
    h.interviewFail = Object.assign(new Error('x'), { response: { status: 404, data: new Blob([JSON.stringify({ message: 'Interview not found.' })]) } })
    const user = userEvent.setup()
    render(<CalendarDownloadButton interviewId={9} />)
    await user.click(screen.getByRole('button', { name: 'Add to calendar' }))
    await waitFor(() => expect(h.toasts).toEqual([['err', 'Interview not found.']]))
    expect(h.downloads).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Add to calendar' })).toBeEnabled()
  })

  it('shows a connection message when the server cannot be reached', async () => {
    h.mineFail = new Error('Network Error')
    const user = userEvent.setup()
    render(<CalendarDownloadButton />)
    await user.click(screen.getByRole('button', { name: /Download my schedule/ }))
    await waitFor(() => expect(h.toasts[0][0]).toBe('err'))
    expect(h.toasts[0][1]).toMatch(/Cannot reach the server/)
  })

  it('is busy (and not clickable twice) while the file is on its way', async () => {
    let release
    h.mineFail = null
    const { calendarService } = await import('../services/calendarService')
    const original = calendarService.mine
    calendarService.mine = () => new Promise((r) => { release = () => r(new Blob(['x'])) })
    try {
      const user = userEvent.setup()
      render(<CalendarDownloadButton />)
      await user.click(screen.getByRole('button'))
      expect(screen.getByRole('button')).toBeDisabled()
      release()
      await waitFor(() => expect(screen.getByRole('button')).toBeEnabled())
      expect(h.downloads).toHaveLength(1)
    } finally {
      calendarService.mine = original
    }
  })
})
