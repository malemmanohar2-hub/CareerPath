import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Settings, { normalise, validateSetting } from './Settings'

const h = vi.hoisted(() => ({ list: [], updates: [], listCalls: 0, listFail: null, updateFail: null, updateResult: null, hang: false, toasts: [] }))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: (m) => h.toasts.push(['ok', m]), error: (m) => h.toasts.push(['err', m]), info: () => {} }) }))
vi.mock('../../services/phase9Service', () => ({
  settingsService: {
    adminList: async () => {
      h.listCalls += 1
      if (h.hang) return new Promise(() => {})
      if (h.listFail) { const f = h.listFail; h.listFail = null; throw f }
      return h.list
    },
    adminUpdate: async (values) => {
      if (h.updateFail) throw h.updateFail
      h.updates.push(values)
      return h.updateResult(values)
    },
  },
}))

const apiError = (status, message, fieldErrors = []) => Object.assign(new Error('x'), { response: { status, data: { message, fieldErrors } } })
const base = () => [
  { key: 'registration.students.open', label: 'Student sign-up open', description: 'Let new students create accounts.', type: 'BOOLEAN', value: 'true', defaultValue: 'true', min: null, max: null, customised: false },
  { key: 'registration.recruiters.open', label: 'Recruiter sign-up open', description: 'Let new recruiters register their company.', type: 'BOOLEAN', value: 'true', defaultValue: 'true', min: null, max: null, customised: false },
  { key: 'applications.max.active', label: 'Active applications per student', description: 'How many open applications one student may have.', type: 'INT', value: '5', defaultValue: '5', min: 1, max: 20, customised: false },
  { key: 'site.support.message', label: 'Support message', description: 'Shown on the help page.', type: 'TEXT', value: 'Write to us', defaultValue: 'Contact the placement cell', min: null, max: 100, customised: true },
  { key: 'site.banner', label: 'Banner text', description: 'A long note on the home page.', type: 'TEXT', value: '', defaultValue: '', min: null, max: 500, customised: false },
]
// The server returns the full list after a save, with the new values and the customised flags.
const applyUpdate = (values) => base().map((s) => (s.key in values ? { ...s, value: values[s.key], customised: values[s.key] !== s.defaultValue } : s))
const sw = (name) => screen.getByRole('switch', { name })
const save = () => screen.getByRole('button', { name: 'Save changes' })
const renderPage = async () => { render(<Settings />); await screen.findByRole('switch', { name: 'Student sign-up open' }) }

describe('helpers', () => {
  it('normalise keeps booleans as true/false strings and trims text', () => {
    const b = { type: 'BOOLEAN' }
    expect(normalise(b, true)).toBe('true')
    expect(normalise(b, 'TRUE')).toBe('true')
    expect(normalise(b, false)).toBe('false')
    expect(normalise(b, 'nope')).toBe('false')
    expect(normalise({ type: 'INT' }, ' 7 ')).toBe('7')
    expect(normalise({ type: 'TEXT' }, null)).toBe('')
  })
  it('validateSetting mirrors min, max, whole numbers, length and markup rules', () => {
    const int = { type: 'INT', min: 1, max: 20 }
    expect(validateSetting(int, '1')).toBeNull()
    expect(validateSetting(int, '20')).toBeNull()
    expect(validateSetting(int, '0')).toBe('Enter a whole number between 1 and 20')
    expect(validateSetting(int, '21')).toBe('Enter a whole number between 1 and 20')
    expect(validateSetting(int, '2.5')).toBe('Enter a whole number between 1 and 20')
    expect(validateSetting(int, '')).toBe('Enter a whole number between 1 and 20')
    expect(validateSetting({ type: 'INT', min: 3, max: null }, '2')).toBe('Enter a whole number of at least 3')
    expect(validateSetting({ type: 'INT', min: null, max: 9 }, '10')).toBe('Enter a whole number of at most 9')
    expect(validateSetting({ type: 'INT', min: -5, max: 5 }, '-5')).toBeNull()
    expect(validateSetting({ type: 'TEXT', max: 5 }, 'abcdef')).toBe('At most 5 characters')
    expect(validateSetting({ type: 'TEXT', max: 5 }, 'abcde')).toBeNull()
    expect(validateSetting({ type: 'TEXT', max: 50 }, 'a<b')).toBe('Must not contain < or >')
    expect(validateSetting({ type: 'BOOLEAN' }, 'true')).toBeNull()
  })
})

describe('Settings page', () => {
  beforeEach(() => { h.list = base(); h.updates.length = 0; h.listCalls = 0; h.listFail = null; h.updateFail = null; h.updateResult = applyUpdate; h.hang = false; h.toasts.length = 0 })

  it('renders the right control for each type, with descriptions', async () => {
    await renderPage()
    expect(sw('Student sign-up open')).toBeChecked()
    expect(sw('Recruiter sign-up open')).toBeChecked()
    const num = screen.getByRole('spinbutton', { name: 'Active applications per student' })
    expect(num).toHaveValue(5)
    expect(num).toHaveAttribute('min', '1')
    expect(num).toHaveAttribute('max', '20')
    const short = screen.getByRole('textbox', { name: 'Support message' })
    expect(short.tagName).toBe('INPUT')
    expect(short).toHaveValue('Write to us')
    expect(short).toHaveAttribute('maxlength', '100')
    const long = screen.getByRole('textbox', { name: 'Banner text' })
    expect(long.tagName).toBe('TEXTAREA')
    expect(long).toHaveAttribute('maxlength', '500')
    expect(screen.getByText('Let new students create accounts.')).toBeInTheDocument()
    expect(num).toHaveAccessibleDescription(/How many open applications/)
    expect(screen.getByText('Allowed: 1 to 20')).toBeInTheDocument()
  })

  it('accepts real booleans from the server as well as strings', async () => {
    h.list = base().map((s, i) => (s.type === 'BOOLEAN' ? { ...s, value: i === 0, defaultValue: true } : s))
    await renderPage()
    expect(sw('Student sign-up open')).toBeChecked()
    expect(sw('Recruiter sign-up open')).not.toBeChecked()
  })

  it('marks only customised settings, and offers Reset to default only when the value differs', async () => {
    await renderPage()
    expect(screen.getAllByText('Customised')).toHaveLength(1)
    expect(within(screen.getByText('Support message').closest('li')).getByText('Customised')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Reset to default/ })).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Reset to default: Support message' })).toBeInTheDocument()
  })

  it('has Save and Discard disabled until something changes', async () => {
    const user = userEvent.setup()
    await renderPage()
    expect(save()).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Discard changes' })).toBeDisabled()
    expect(screen.getByText('No changes yet.')).toBeInTheDocument()
    await user.click(sw('Student sign-up open'))
    expect(save()).toBeEnabled()
    expect(screen.getByText('1 unsaved change.')).toBeInTheDocument()
    await user.click(sw('Student sign-up open'))
    expect(save()).toBeDisabled()
  })

  it('sends only the changed keys, as strings, then refreshes from the returned list', async () => {
    const user = userEvent.setup()
    await renderPage()
    await user.click(sw('Recruiter sign-up open'))
    const num = screen.getByRole('spinbutton', { name: 'Active applications per student' })
    await user.clear(num)
    await user.type(num, '12')
    await user.click(save())
    await waitFor(() => expect(h.updates).toHaveLength(1))
    expect(h.updates[0]).toEqual({ 'registration.recruiters.open': 'false', 'applications.max.active': '12' })
    expect(h.toasts).toContainEqual(['ok', 'Settings saved.'])
    // refreshed: the saved values are now the baseline, so nothing is pending and the new flags show
    await waitFor(() => expect(save()).toBeDisabled())
    expect(within(screen.getByText('Active applications per student').closest('li')).getByText('Customised')).toBeInTheDocument()
    expect(within(screen.getByText('Recruiter sign-up open').closest('li')).getByText('Customised')).toBeInTheDocument()
    expect(screen.getByRole('spinbutton', { name: 'Active applications per student' })).toHaveValue(12)
    expect(h.listCalls).toBe(1) // refreshed from the response, no extra fetch needed
  })

  it('sends text changes trimmed', async () => {
    const user = userEvent.setup()
    await renderPage()
    const msg = screen.getByRole('textbox', { name: 'Support message' })
    await user.clear(msg)
    await user.type(msg, '  Call 100  ')
    await user.type(screen.getByRole('textbox', { name: 'Banner text' }), 'Welcome')
    await user.click(save())
    await waitFor(() => expect(h.updates).toHaveLength(1))
    expect(h.updates[0]).toEqual({ 'site.support.message': 'Call 100', 'site.banner': 'Welcome' })
  })

  it('sends an emptied text setting as an empty string, and ignores a whitespace-only edit', async () => {
    const user = userEvent.setup()
    await renderPage()
    await user.type(screen.getByRole('textbox', { name: 'Banner text' }), '   ')
    expect(save()).toBeDisabled()
    await user.clear(screen.getByRole('textbox', { name: 'Support message' }))
    await user.click(save())
    await waitFor(() => expect(h.updates).toEqual([{ 'site.support.message': '' }]))
  })

  it('Reset to default puts the default value back in the field and sends it on save', async () => {
    const user = userEvent.setup()
    await renderPage()
    await user.click(screen.getByRole('button', { name: 'Reset to default: Support message' }))
    expect(screen.getByRole('textbox', { name: 'Support message' })).toHaveValue('Contact the placement cell')
    expect(screen.queryByRole('button', { name: /Reset to default/ })).not.toBeInTheDocument()
    expect(screen.getByText('Unsaved change')).toBeInTheDocument()
    await user.click(save())
    await waitFor(() => expect(h.updates).toEqual([{ 'site.support.message': 'Contact the placement cell' }]))
  })

  it('Reset to default on a switch and a number works too', async () => {
    h.list = base().map((s) => (s.key === 'applications.max.active' ? { ...s, value: '9', customised: true } : s.key === 'registration.students.open' ? { ...s, value: 'false', customised: true } : s))
    const user = userEvent.setup()
    await renderPage()
    await user.click(screen.getByRole('button', { name: 'Reset to default: Student sign-up open' }))
    await user.click(screen.getByRole('button', { name: 'Reset to default: Active applications per student' }))
    expect(sw('Student sign-up open')).toBeChecked()
    expect(screen.getByRole('spinbutton', { name: 'Active applications per student' })).toHaveValue(5)
    await user.click(save())
    await waitFor(() => expect(h.updates).toEqual([{ 'registration.students.open': 'true', 'applications.max.active': '5' }]))
  })

  it('Discard changes restores the saved values and sends nothing', async () => {
    const user = userEvent.setup()
    await renderPage()
    await user.click(sw('Student sign-up open'))
    await user.click(screen.getByRole('button', { name: 'Discard changes' }))
    expect(sw('Student sign-up open')).toBeChecked()
    expect(save()).toBeDisabled()
    expect(h.updates).toHaveLength(0)
  })

  it.each([['0'], ['21'], ['2.5'], ['']])('rejects %j for a number limited to 1-20 and sends nothing', async (value) => {
    const user = userEvent.setup()
    await renderPage()
    const num = screen.getByRole('spinbutton', { name: 'Active applications per student' })
    await user.clear(num)
    if (value) await user.type(num, value)
    expect(await screen.findByText('Enter a whole number between 1 and 20')).toBeInTheDocument()
    expect(num).toHaveAttribute('aria-invalid', 'true')
    await user.click(save())
    expect(await screen.findByText('Fix the highlighted settings, then save again.')).toBeInTheDocument()
    expect(h.updates).toHaveLength(0)
  })

  it('rejects text that is too long or contains < or >', async () => {
    const user = userEvent.setup()
    await renderPage()
    const msg = screen.getByRole('textbox', { name: 'Support message' })
    fireEvent.change(msg, { target: { value: 'x'.repeat(101) } })
    expect(await screen.findByText('At most 100 characters')).toBeInTheDocument()
    fireEvent.change(msg, { target: { value: 'say <b>hi</b>' } })
    expect(await screen.findByText('Must not contain < or >')).toBeInTheDocument()
    await user.click(save())
    expect(h.updates).toHaveLength(0)
    fireEvent.change(msg, { target: { value: 'fine again' } })
    await waitFor(() => expect(screen.queryByText('Must not contain < or >')).not.toBeInTheDocument())
  })

  it('warns when sign-up is switched off for students or recruiters, and the warning follows the switch', async () => {
    const user = userEvent.setup()
    await renderPage()
    expect(screen.queryByText(/new people cannot sign up/)).not.toBeInTheDocument()
    await user.click(sw('Student sign-up open'))
    expect(screen.getByText(/"Student sign-up open" is switched off, so new people cannot sign up as students/)).toBeInTheDocument()
    await user.click(sw('Recruiter sign-up open'))
    expect(screen.getByText(/"Recruiter sign-up open" is switched off, so new people cannot sign up as recruiters/)).toBeInTheDocument()
    await user.click(sw('Student sign-up open'))
    expect(screen.queryByText(/as students/)).not.toBeInTheDocument()
    expect(screen.getByText(/as recruiters/)).toBeInTheDocument()
  })

  it('shows the warning on load when sign-up is already off', async () => {
    h.list = base().map((s) => (s.key === 'registration.students.open' ? { ...s, value: 'false', customised: true } : s))
    await renderPage()
    expect(screen.getByText(/new people cannot sign up as students/)).toBeInTheDocument()
  })

  it('does not warn about switches that are not registration switches', async () => {
    h.list = [{ key: 'feature.chat', label: 'Chat', description: 'Enable chat.', type: 'BOOLEAN', value: 'false', defaultValue: 'true', min: null, max: null, customised: true }]
    render(<Settings />)
    await screen.findByRole('switch', { name: 'Chat' })
    expect(screen.queryByText(/cannot sign up/)).not.toBeInTheDocument()
  })

  it('shows the server message when saving fails, keeps the edits and refreshes nothing', async () => {
    h.updateFail = apiError(400, 'Active applications per student must be at most 15.')
    const user = userEvent.setup()
    await renderPage()
    const num = screen.getByRole('spinbutton', { name: 'Active applications per student' })
    await user.clear(num)
    await user.type(num, '18')
    await user.click(save())
    const banner = await screen.findByRole('alert')
    expect(banner).toHaveTextContent('Nothing was saved')
    expect(banner).toHaveTextContent('Active applications per student must be at most 15.')
    expect(num).toHaveValue(18)
    expect(save()).toBeEnabled()
    expect(h.updates).toHaveLength(0)
    expect(h.toasts).toHaveLength(0)
    // fixing the value and trying again works
    h.updateFail = null
    await user.clear(num)
    await user.type(num, '15')
    await user.click(save())
    await waitFor(() => expect(h.updates).toEqual([{ 'applications.max.active': '15' }]))
  })

  it('maps a server field error onto the setting it names', async () => {
    h.updateFail = apiError(400, 'Validation failed', [{ field: 'site.support.message', message: 'Contains words that are not allowed' }])
    const user = userEvent.setup()
    await renderPage()
    await user.type(screen.getByRole('textbox', { name: 'Support message' }), '!')
    await user.click(save())
    const li = screen.getByText('Support message').closest('li')
    expect(await within(li).findByText('Contains words that are not allowed')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Support message' })).toHaveAttribute('aria-invalid', 'true')
  })

  it('shows a loading state, then an error with retry', async () => {
    h.hang = true
    const { unmount } = render(<Settings />)
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
    unmount()
    h.hang = false
    h.listFail = apiError(500, 'Settings are unavailable.')
    const user = userEvent.setup()
    render(<Settings />)
    expect(await screen.findByText('Settings are unavailable.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('switch', { name: 'Student sign-up open' })).toBeInTheDocument()
  })
})
