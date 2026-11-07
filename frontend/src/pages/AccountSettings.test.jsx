import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AccountSettings from './AccountSettings'
import { ALERTS_KEY } from '../utils/desktopAlerts'

const h = vi.hoisted(() => ({ calls: [], impl: async () => ({}), role: 'STUDENT', prefs: { jobAlerts: true, deadlineReminders: true }, prefCalls: [], prefImpl: null, prefLoadFail: false }))
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { email: 'asha@college.edu', role: h.role } }) }))
vi.mock('../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: () => {}, info: () => {} }) }))
vi.mock('../services/studentService', () => ({
  accountService: { changePassword: (b) => { h.calls.push(b); return h.impl(b) } },
}))

vi.mock('../services/notificationService', () => ({
  notificationService: {
    getPreferences: async () => { if (h.prefLoadFail) throw new Error('offline'); return h.prefs },
    updatePreferences: async (p) => { h.prefCalls.push(p); if (h.prefImpl) return h.prefImpl(p); return p },
  },
}))

const fill = async (user, current, next, confirm) => {
  await user.type(screen.getByLabelText('Current password'), current)
  await user.type(screen.getByLabelText('New password'), next)
  await user.type(screen.getByLabelText('Confirm new password'), confirm)
  await user.click(screen.getByRole('button', { name: 'Update password' }))
}

describe('AccountSettings', () => {
  beforeEach(() => { h.calls.length = 0; h.impl = async () => ({}); h.role = 'STUDENT'; h.prefs = { jobAlerts: true, deadlineReminders: true }; h.prefCalls.length = 0; h.prefImpl = null; h.prefLoadFail = false })

  it('shows account details from the server-validated user', async () => {
    render(<AccountSettings />)
    expect(screen.getByText('asha@college.edu')).toBeInTheDocument()
    expect(screen.getByText('Student')).toBeInTheDocument()
    await screen.findByRole('switch', { name: 'New job alerts' })
  })

  it('blocks weak passwords and mismatches client-side', async () => {
    const user = userEvent.setup()
    render(<AccountSettings />)
    await fill(user, 'Old!Passw0rd1', 'weak', 'different')
    expect(await screen.findByText('Password does not meet the requirements below')).toBeInTheDocument()
    expect(screen.getByText('Passwords do not match')).toBeInTheDocument()
    expect(h.calls).toHaveLength(0)
  })

  it('submits a valid change', async () => {
    const user = userEvent.setup()
    render(<AccountSettings />)
    await fill(user, 'Old!Passw0rd1', 'N3w!Secure#Passw0rd', 'N3w!Secure#Passw0rd')
    await waitFor(() => expect(h.calls).toHaveLength(1))
    expect(h.calls[0]).toEqual({ currentPassword: 'Old!Passw0rd1', newPassword: 'N3w!Secure#Passw0rd', confirmPassword: 'N3w!Secure#Passw0rd' })
  })

  it('maps a server error onto the current-password field', async () => {
    h.impl = async () => {
      throw Object.assign(new Error('bad'), { response: { status: 400, data: { message: 'Current password is incorrect.', fieldErrors: [{ field: 'currentPassword', message: 'Current password is incorrect.' }] } } })
    }
    const user = userEvent.setup()
    render(<AccountSettings />)
    await fill(user, 'Wrong!Passw0rd1', 'N3w!Secure#Passw0rd', 'N3w!Secure#Passw0rd')
    expect(await screen.findByText('Current password is incorrect.')).toBeInTheDocument()
  })

  describe('email notifications', () => {
    it('shows two switches for a student with their saved values, plus the always-on note', async () => {
      h.prefs = { jobAlerts: true, deadlineReminders: false }
      render(<AccountSettings />)
      expect(await screen.findByRole('switch', { name: 'New job alerts' })).toBeChecked()
      expect(screen.getByRole('switch', { name: 'Deadline reminders' })).not.toBeChecked()
      expect(screen.getByText(/Application updates, exams, interviews and offers are always emailed/)).toBeInTheDocument()
    })

    it('saves a change at once, shows a success hint and sends both values', async () => {
      const user = userEvent.setup()
      render(<AccountSettings />)
      const sw = await screen.findByRole('switch', { name: 'Deadline reminders' })
      await user.click(sw)
      expect(sw).not.toBeChecked() // optimistic
      await waitFor(() => expect(h.prefCalls).toEqual([{ jobAlerts: true, deadlineReminders: false }]))
      expect(await screen.findByText(/Your email preferences are up to date/)).toBeInTheDocument()
      expect(sw).not.toBeChecked()
    })

    it('rolls the switch back and explains when saving fails', async () => {
      h.prefImpl = async () => { throw Object.assign(new Error('x'), { response: { status: 500, data: { message: 'Server is busy.' } } }) }
      const user = userEvent.setup()
      render(<AccountSettings />)
      const sw = await screen.findByRole('switch', { name: 'New job alerts' })
      await user.click(sw)
      expect(await screen.findByText(/Could not save that change: Server is busy\./)).toBeInTheDocument()
      expect(sw).toBeChecked()
    })

    it('says so when the preferences cannot be loaded', async () => {
      h.prefLoadFail = true
      render(<AccountSettings />)
      expect(await screen.findByText(/could not load your email preferences/i)).toBeInTheDocument()
      expect(screen.queryByRole('switch', { name: 'New job alerts' })).not.toBeInTheDocument()
      expect(screen.queryByRole('switch', { name: 'Deadline reminders' })).not.toBeInTheDocument()
    })

    it.each(['RECRUITER', 'ADMIN'])('shows the explanatory note and no email switches to a %s (desktop alerts are for every role)', async (role) => {
      h.role = role
      render(<AccountSettings />)
      expect(screen.getByRole('heading', { name: 'Email notifications' })).toBeInTheDocument()
      expect(screen.getByText(/are always emailed/)).toBeInTheDocument()
      expect(screen.getAllByRole('switch').map((el) => el.getAttribute('aria-labelledby'))).toEqual(['pref-desktop'])
    })
  })
})

describe('AccountSettings: desktop alerts switch', () => {
  const NAME = 'Show desktop alerts when CampusHire is in the background'
  const fake = (perm, ask) => {
    class N {
      static permission = perm
      static requestPermission = vi.fn(async () => { N.permission = ask; return ask })
    }
    vi.stubGlobal('Notification', N)
    return N
  }
  beforeEach(() => { localStorage.clear(); h.role = 'STUDENT'; h.prefs = { jobAlerts: true, deadlineReminders: true }; h.prefLoadFail = false; h.prefImpl = null })
  afterEach(() => { vi.unstubAllGlobals(); localStorage.clear() })

  it.each(['STUDENT', 'RECRUITER', 'ADMIN'])('is offered to a %s, off at first', async (role) => {
    h.role = role
    fake('default', 'granted')
    render(<AccountSettings />)
    expect(await screen.findByRole('switch', { name: NAME })).not.toBeChecked()
  })

  it('turning it on asks for permission, remembers the choice, and turning it off forgets it', async () => {
    const N = fake('default', 'granted')
    const user = userEvent.setup()
    render(<AccountSettings />)
    const sw = await screen.findByRole('switch', { name: NAME })
    await user.click(sw)
    await waitFor(() => expect(sw).toBeChecked())
    expect(N.requestPermission).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(ALERTS_KEY)).toBe('1')
    await user.click(sw)
    await waitFor(() => expect(sw).not.toBeChecked())
    expect(localStorage.getItem(ALERTS_KEY)).toBeNull()
  })

  it('rolls back with a helpful hint when the browser denies permission', async () => {
    fake('default', 'denied')
    const user = userEvent.setup()
    render(<AccountSettings />)
    const sw = await screen.findByRole('switch', { name: NAME })
    await user.click(sw)
    expect(await screen.findByText(/blocked for this site/)).toBeInTheDocument()
    expect(sw).not.toBeChecked()
    expect(localStorage.getItem(ALERTS_KEY)).toBeNull()
  })

  it('rolls back with a hint when this browser has no notification support', async () => {
    vi.stubGlobal('Notification', undefined)
    const user = userEvent.setup()
    render(<AccountSettings />)
    const sw = await screen.findByRole('switch', { name: NAME })
    await user.click(sw)
    expect(await screen.findByText(/cannot show desktop alerts/)).toBeInTheDocument()
    expect(sw).not.toBeChecked()
  })

  it('starts on when it was saved and permission is still granted, and off when permission was withdrawn since', async () => {
    localStorage.setItem(ALERTS_KEY, '1')
    fake('granted', 'granted')
    const first = render(<AccountSettings />)
    expect(await screen.findByRole('switch', { name: NAME })).toBeChecked()
    first.unmount()
    fake('denied', 'denied')
    render(<AccountSettings />)
    expect(await screen.findByRole('switch', { name: NAME })).not.toBeChecked()
  })
})

