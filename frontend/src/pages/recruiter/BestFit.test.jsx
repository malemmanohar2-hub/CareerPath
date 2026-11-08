import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import BestFit from './BestFit'

const h = vi.hoisted(() => ({
  result: null, error: null, gets: [], invites: [], inviteError: null, inviteErrors: {}, gate: null, details: [], detailError: null, toasts: [],
}))

vi.mock('../../context/ToastContext', () => ({
  useToast: () => ({ success: (m) => h.toasts.push(['ok', m]), error: (m) => h.toasts.push(['err', m]), info: (m) => h.toasts.push(['info', m]) }),
}))
vi.mock('../../services/jobService', () => ({ jobService: { list: async () => ({ items: [] }) } }))
vi.mock('../../services/bestFitService', () => ({
  bestFitService: { get: async (id, opts) => { h.gets.push([id, opts]); if (h.error) throw h.error; return h.result } },
}))
vi.mock('../../services/phase9Service', () => ({
  candidateService: {
    detail: async (id) => { h.details.push(id); if (h.detailError) throw h.detailError; return { profileId: id, name: 'Ananya Iyer', collegeName: 'Demo Institute', department: 'IT', skills: ['Java'], projects: [], internships: [], certifications: [] } },
    invite: async (id, body) => {
      h.invites.push([id, body])
      if (h.gate) await h.gate
      if (h.inviteErrors[id]) throw h.inviteErrors[id]
      if (h.inviteError) throw h.inviteError
    },
  },
}))

const apiError = (status, message) => Object.assign(new Error(message), { response: { status, data: { message } } })
const item = (id, name, over = {}) => ({
  profileId: id, name, department: 'Information Technology', graduationYear: 2026, cgpa: 8.5, score: 90, verdict: 'STRONG',
  matchedSkills: ['Java', 'SQL'], missingSkills: [], eligible: true, alreadyApplied: false, alreadyInvited: false, ...over,
})
const sample = () => ({
  jobId: 12, jobTitle: 'Backend Engineer', generatedAt: '2026-11-08T10:00:00Z', scanned: 148,
  items: [
    item(1, 'Ananya Iyer', { score: 95, matchedSkills: ['Java', 'SQL', 'Docker', 'Spring Boot', 'Git', 'Linux', 'Kafka', 'Redis'], missingSkills: ['AWS', 'Kubernetes', 'Terraform', 'Go', 'Rust', 'Scala'] }),
    item(2, 'Vikram Rao', { score: 82, cgpa: null, graduationYear: null }),
    item(3, 'Zoya Khan', { score: 74, eligible: false, missingSkills: ['SQL'], matchedSkills: ['Java'], verdict: 'GOOD' }),
    item(4, 'Dev Patel', { score: 66, alreadyInvited: true, verdict: 'GOOD' }),
    item(5, 'Mira Nair', { score: 55, alreadyApplied: true, verdict: 'PARTIAL' }),
    item(6, 'Omar Sheikh', { score: 41, verdict: 'PARTIAL' }),
    item(7, 'Lena Fox', { score: 12, verdict: 'LOW', matchedSkills: [], missingSkills: ['Java'] }),
  ],
})

const renderPage = () => render(
  <MemoryRouter initialEntries={['/recruiter/jobs/12/best-fit']}>
    <Routes><Route path="/recruiter/jobs/:id/best-fit" element={<BestFit />} /></Routes>
  </MemoryRouter>,
)
const card = (name) => screen.getByRole('article', { name })

beforeEach(() => {
  h.result = sample(); h.error = null; h.gets.length = 0; h.invites.length = 0; h.inviteError = null; h.inviteErrors = {}; h.gate = null
  h.details.length = 0; h.detailError = null; h.toasts.length = 0
})

describe('Best-fit page: showing the ranking', () => {
  it('shows a skeleton while loading, then the header, the explanation and the ranked cards', async () => {
    renderPage()
    expect(screen.getByRole('status', { name: 'Loading best-fit candidates' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Best-fit candidates', level: 1 })).toBeInTheDocument()
    expect(screen.getByText(/Students who fit "Backend Engineer" best/)).toBeInTheDocument()
    expect(h.gets).toEqual([['12', { limit: 50 }]])
    const how = screen.getByRole('region', { name: 'How the score works' })
    expect(within(how).getByText(/70/)).toBeInTheDocument()
    expect(within(how).getByText(/No email, phone or resume is shown/)).toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'Ranked candidates' })
    expect(within(list).getAllByRole('article').map((a) => a.getAttribute('aria-label'))).toEqual(
      ['Ananya Iyer', 'Vikram Rao', 'Zoya Khan', 'Dev Patel', 'Mira Nair', 'Omar Sheikh', 'Lena Fox'])
    expect(screen.getByText(/Showing 7 of 7 ranked students/)).toBeInTheDocument()
    expect(screen.getByText(/148 searchable students looked at/)).toBeInTheDocument()
  })

  it('shows facts, score, verdict and skills on a card, with "+N more" for long lists', async () => {
    renderPage()
    await screen.findByRole('article', { name: 'Ananya Iyer' })
    const a = within(card('Ananya Iyer'))
    expect(a.getByText(/Information Technology · Class of 2026 · CGPA 8.5/)).toBeInTheDocument()
    expect(a.getByRole('progressbar', { name: 'Fit score for Ananya Iyer' })).toHaveAttribute('aria-valuenow', '95')
    expect(a.getByText('Strong fit')).toBeInTheDocument()
    expect(a.getByText('Score 95 of 100')).toBeInTheDocument()
    expect(within(a.getByRole('list', { name: 'Matched skills' })).getAllByRole('listitem').map((l) => l.textContent)).toEqual(['Java', 'SQL', 'Docker', 'Spring Boot', 'Git', 'Linux', '+2 more'])
    expect(within(a.getByRole('list', { name: 'Missing skills' })).getAllByRole('listitem').map((l) => l.textContent)).toEqual(['AWS', 'Kubernetes', 'Terraform', 'Go', '+2 more'])
    expect(a.getByText('#1')).toBeInTheDocument()
    const v = within(card('Vikram Rao'))
    expect(v.getByText('Information Technology · CGPA -')).toBeInTheDocument() // no class year or CGPA known
    expect(within(card('Lena Fox')).getByText('Low fit')).toBeInTheDocument()
    expect(within(card('Lena Fox')).getByText('Missing skills')).toBeInTheDocument()
  })

  it('flags students who are not eligible, have applied or were invited, and offers no invite for the last two', async () => {
    renderPage()
    await screen.findByRole('article', { name: 'Zoya Khan' })
    expect(within(card('Zoya Khan')).getByText('Not eligible')).toBeInTheDocument()
    expect(within(card('Zoya Khan')).getByRole('button', { name: 'Invite Zoya Khan to apply' })).toBeInTheDocument() // allowed: the company decides
    expect(within(card('Dev Patel')).getByText('Invited')).toBeInTheDocument()
    expect(within(card('Dev Patel')).queryByRole('button', { name: /^Invite / })).not.toBeInTheDocument()
    expect(within(card('Mira Nair')).getByText('Already applied')).toBeInTheDocument()
    expect(within(card('Mira Nair')).queryByRole('button', { name: /^Invite / })).not.toBeInTheDocument()
    expect(within(card('Ananya Iyer')).queryByText('Invited')).not.toBeInTheDocument()
  })

  it('never renders contact details even if the server sent them', async () => {
    h.result.items[0].email = 'ananya@college.edu'
    h.result.items[0].phone = '+91 98765 43210'
    const { container } = renderPage()
    await screen.findByRole('article', { name: 'Ananya Iyer' })
    expect(container.textContent).not.toMatch(/ananya@college|98765/)
    expect(document.body.textContent).not.toMatch(/ananya@college|98765/)
  })
})

describe('Best-fit page: filters', () => {
  const names = () => screen.queryAllByRole('article').map((a) => a.getAttribute('aria-label'))

  it('filters by minimum score and says how many are shown', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('article', { name: 'Ananya Iyer' })
    await user.selectOptions(screen.getByLabelText('Minimum score'), '70')
    expect(names()).toEqual(['Ananya Iyer', 'Vikram Rao', 'Zoya Khan'])
    expect(screen.getByText(/Showing 3 of 7 ranked students/)).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Minimum score'), '80')
    expect(names()).toEqual(['Ananya Iyer', 'Vikram Rao'])
    await user.selectOptions(screen.getByLabelText('Minimum score'), '0')
    expect(names()).toHaveLength(7)
    expect(h.gets).toHaveLength(1) // filtering is in the browser; no refetch
  })

  it('can hide students who are not eligible, and keeps their rank numbers', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('article', { name: 'Ananya Iyer' })
    const sw = screen.getByRole('switch', { name: 'Hide students who are not eligible' })
    expect(sw).toHaveAttribute('aria-checked', 'false')
    await user.click(sw)
    expect(sw).toHaveAttribute('aria-checked', 'true')
    expect(names()).not.toContain('Zoya Khan')
    expect(within(card('Dev Patel')).getByText('#4')).toBeInTheDocument() // still fourth overall
  })

  it('explains an empty result and lets the recruiter reset', async () => {
    const user = userEvent.setup()
    h.result.items = [item(1, 'Only One', { score: 40, verdict: 'PARTIAL' })]
    renderPage()
    await screen.findByRole('article', { name: 'Only One' })
    await user.selectOptions(screen.getByLabelText('Minimum score'), '80')
    expect(screen.getByText('No one matches these filters')).toBeInTheDocument()
    expect(screen.getByText(/lowering the minimum score/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Invite top 3 students' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Reset filters' }))
    expect(await screen.findByRole('article', { name: 'Only One' })).toBeInTheDocument()
  })
})

describe('Best-fit page: states', () => {
  it('says so when no student can be found at all', async () => {
    h.result = { ...sample(), scanned: 0, items: [] }
    renderPage()
    expect(await screen.findByText('No searchable students yet')).toBeInTheDocument()
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
  })

  it('treats a job that is not published as a state with a way back, not an error', async () => {
    h.error = apiError(409, 'Best-fit candidates are available for published jobs that are still open for applications.')
    renderPage()
    expect(await screen.findByText('This job is not open for invitations')).toBeInTheDocument()
    expect(screen.getByText(/available for published jobs/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Manage jobs' })).toHaveAttribute('href', '/recruiter/jobs')
  })

  it('shows the server message with a retry for other errors', async () => {
    const user = userEvent.setup()
    h.error = apiError(404, 'Job not found.')
    renderPage()
    expect(await screen.findByText('Job not found.')).toBeInTheDocument()
    h.error = null
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('article', { name: 'Ananya Iyer' })).toBeInTheDocument()
    expect(h.gets).toHaveLength(2)
  })

  it('explains a network failure', async () => {
    h.error = new Error('Network Error')
    renderPage()
    expect(await screen.findByText(/cannot reach the server/i)).toBeInTheDocument()
  })
})

describe('Best-fit page: view profile', () => {
  it('opens the same profile dialog as candidate search', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('article', { name: 'Ananya Iyer' })
    await user.click(screen.getByRole('button', { name: 'View profile of Ananya Iyer' }))
    const dialog = await screen.findByRole('dialog', { name: 'Profile · Ananya Iyer' })
    expect(await within(dialog).findByText(/Demo Institute/)).toBeInTheDocument()
    expect(h.details).toEqual([1])
    await user.click(within(dialog).getByRole('button', { name: 'Invite to apply' }))
    expect(await screen.findByRole('dialog', { name: 'Invite Ananya Iyer to apply' })).toBeInTheDocument()
  })
})

describe('Best-fit page: inviting one student', () => {
  const openInvite = async (user, name = 'Ananya Iyer') => {
    await screen.findByRole('article', { name })
    await user.click(screen.getByRole('button', { name: `Invite ${name} to apply` }))
    return screen.findByRole('dialog', { name: `Invite ${name} to apply` })
  }

  it('starts from an editable default message, sends it through the existing invite call and flips the row to Invited', async () => {
    const user = userEvent.setup()
    renderPage()
    const dialog = await openInvite(user)
    const box = within(dialog).getByLabelText('Message')
    expect(box.value).toContain('Hi Ananya,')
    expect(box.value).toContain('Backend Engineer')
    await user.clear(box)
    await user.type(box, 'Please apply this week.')
    await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }))
    await waitFor(() => expect(h.invites).toEqual([[1, { jobId: 12, message: 'Please apply this week.' }]]))
    expect(h.toasts).toContainEqual(['ok', 'Invitation sent to Ananya Iyer.'])
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(within(card('Ananya Iyer')).getByText('Invited')).toBeInTheDocument()
    expect(within(card('Ananya Iyer')).queryByRole('button', { name: /^Invite / })).not.toBeInTheDocument()
    expect(h.gets).toHaveLength(1) // no reload
  })

  it('sends the standard invitation when the message is emptied', async () => {
    const user = userEvent.setup()
    renderPage()
    const dialog = await openInvite(user)
    await user.clear(within(dialog).getByLabelText('Message'))
    await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }))
    await waitFor(() => expect(h.invites).toEqual([[1, { jobId: 12 }]]))
  })

  it('will not send a message with angle brackets or over 500 characters', async () => {
    const user = userEvent.setup()
    renderPage()
    const dialog = await openInvite(user)
    const box = within(dialog).getByLabelText('Message')
    await user.type(box, ' <b>')
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Please remove < and >')
    expect(within(dialog).getByRole('button', { name: 'Send invitation' })).toBeDisabled()
    await user.clear(box)
    await user.click(box)
    await user.paste('x'.repeat(501))
    expect(within(dialog).getByRole('alert')).toHaveTextContent('At most 500 characters')
    expect(within(dialog).getByRole('button', { name: 'Send invitation' })).toBeDisabled()
    expect(h.invites).toHaveLength(0)
  })

  it('treats a 409 "already invited" as done: the row flips and a toast explains', async () => {
    const user = userEvent.setup()
    h.inviteError = apiError(409, 'You have already invited this student to that job.')
    renderPage()
    const dialog = await openInvite(user)
    await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(h.toasts).toContainEqual(['info', 'Ananya Iyer has already been invited to this job.'])
    expect(within(card('Ananya Iyer')).getByText('Invited')).toBeInTheDocument()
  })

  it('treats a 409 "already applied" as done too', async () => {
    const user = userEvent.setup()
    h.inviteError = apiError(409, 'This student has already applied for that job.')
    renderPage()
    const dialog = await openInvite(user)
    await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(within(card('Ananya Iyer')).getByText('Already applied')).toBeInTheDocument()
  })

  it('keeps the dialog open and shows the server message for other 4xx errors', async () => {
    const user = userEvent.setup()
    h.inviteError = apiError(409, 'You can only invite students to a job that is open for applications.')
    renderPage()
    const dialog = await openInvite(user)
    await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }))
    expect(await within(dialog).findByText('You can only invite students to a job that is open for applications.')).toBeInTheDocument()
    expect(h.toasts).toContainEqual(['err', 'You can only invite students to a job that is open for applications.'])
    expect(screen.getByRole('dialog', { name: 'Invite Ananya Iyer to apply' })).toBeInTheDocument()
    expect(within(card('Ananya Iyer')).queryByText('Invited')).not.toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Send invitation' })).toBeEnabled() // can try again
  })

  it('explains a network failure and lets the recruiter retry', async () => {
    const user = userEvent.setup()
    h.inviteError = new Error('Network Error')
    renderPage()
    const dialog = await openInvite(user)
    await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }))
    expect(await within(dialog).findByText(/cannot reach the server/i)).toBeInTheDocument()
    expect(h.toasts.some(([kind, m]) => kind === 'err' && /cannot reach the server/i.test(m))).toBe(true)
    h.inviteError = null
    await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(within(card('Ananya Iyer')).getByText('Invited')).toBeInTheDocument()
  })

  it('can be cancelled without sending anything', async () => {
    const user = userEvent.setup()
    renderPage()
    const dialog = await openInvite(user)
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(h.invites).toHaveLength(0)
  })
})

describe('Best-fit page: invite top N', () => {
  const openBulk = async (user, n) => {
    await screen.findByRole('article', { name: 'Ananya Iyer' })
    if (n) await user.selectOptions(screen.getByLabelText('Invite the top'), String(n))
    await user.click(screen.getByRole('button', { name: `Invite top ${n || 3} students` }))
    return screen.findByRole('dialog')
  }

  it('offers 3, 5 and 10 and nothing else', async () => {
    renderPage()
    await screen.findByRole('article', { name: 'Ananya Iyer' })
    expect(within(screen.getByLabelText('Invite the top')).getAllByRole('option').map((o) => o.textContent)).toEqual(['3 students', '5 students', '10 students'])
  })

  it('shows exactly who will be invited, skipping invited, applied and not eligible students', async () => {
    const user = userEvent.setup()
    renderPage()
    const dialog = await openBulk(user, 5)
    expect(within(dialog).getByRole('heading', { name: 'Invite 4 students?' })).toBeInTheDocument()
    const list = within(dialog).getByRole('list', { name: 'Students to invite' })
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringContaining('Ananya Iyer'), expect.stringContaining('Vikram Rao'), expect.stringContaining('Omar Sheikh'), expect.stringContaining('Lena Fox')])
    for (const skipped of ['Zoya Khan', 'Dev Patel', 'Mira Nair']) expect(within(list).queryByText(skipped)).not.toBeInTheDocument()
    expect(h.invites).toHaveLength(0) // nothing is sent before confirming
  })

  it('sends one by one, shows progress and flips each row as it goes', async () => {
    const user = userEvent.setup()
    let release
    h.gate = new Promise((r) => { release = r })
    renderPage()
    const dialog = await openBulk(user, 3)
    await user.click(within(dialog).getByRole('button', { name: 'Send 3 invitations' }))
    const bar = await within(dialog).findByRole('progressbar', { name: 'Invitation progress' })
    expect(bar).toHaveAttribute('aria-valuemax', '3')
    expect(bar).toHaveAttribute('aria-valuenow', '0')
    expect(within(dialog).getByRole('status')).toHaveTextContent('Sending 1 of 3')
    expect(within(dialog).getByRole('button', { name: 'Sending...' })).toBeDisabled()
    release()
    expect(await within(dialog).findByText('3 invitations sent')).toBeInTheDocument()
    expect(h.invites.map(([id]) => id)).toEqual([1, 2, 6]) // in rank order, the first three that are eligible and open
    expect(h.invites[0][1]).toEqual({ jobId: 12, message: expect.stringContaining('Hi Ananya,') })
    expect(bar).toHaveAttribute('aria-valuenow', '3')
    expect(h.toasts).toContainEqual(['ok', 'Invited 3 students.'])
    await user.click(within(dialog).getByRole('button', { name: 'Done' }))
    for (const n of ['Ananya Iyer', 'Vikram Rao', 'Omar Sheikh']) expect(within(card(n)).getByText('Invited')).toBeInTheDocument()
    expect(within(card('Lena Fox')).queryByText('Invited')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Invite top 3 students' })).toBeEnabled() // Lena Fox is still invitable
  })

  it('reports successes, skipped students and failures at the end without stopping on an error', async () => {
    const user = userEvent.setup()
    h.inviteErrors = {
      2: apiError(409, 'You have already invited this student to that job.'),
      6: apiError(500, 'An unexpected error occurred.'),
    }
    renderPage()
    const dialog = await openBulk(user, 5)
    await user.click(within(dialog).getByRole('button', { name: 'Send 4 invitations' }))
    expect(await within(dialog).findByText('2 invitations sent')).toBeInTheDocument() // Ananya and Lena
    expect(within(dialog).getByText('1 skipped: already invited or already applied.')).toBeInTheDocument()
    const failure = within(dialog).getByRole('alert')
    expect(failure).toHaveTextContent('1 could not be sent')
    expect(failure).toHaveTextContent('Omar Sheikh: An unexpected error occurred.')
    expect(h.invites.map(([id]) => id)).toEqual([1, 2, 6, 7]) // it carried on after the failure
    expect(h.toasts).toContainEqual(['err', '1 of 4 invitations could not be sent.'])
    await user.click(within(dialog).getByRole('button', { name: 'Done' }))
    expect(within(card('Ananya Iyer')).getByText('Invited')).toBeInTheDocument()
    expect(within(card('Vikram Rao')).getByText('Invited')).toBeInTheDocument() // the 409 means they were already invited
    expect(within(card('Omar Sheikh')).queryByText('Invited')).not.toBeInTheDocument() // failed: still invitable
    expect(within(card('Omar Sheikh')).getByRole('button', { name: 'Invite Omar Sheikh to apply' })).toBeInTheDocument()
  })

  it('only counts students who pass the current filters', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('article', { name: 'Ananya Iyer' })
    await user.selectOptions(screen.getByLabelText('Minimum score'), '80')
    await user.click(screen.getByRole('button', { name: 'Invite top 3 students' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'Invite 2 students?' })).toBeInTheDocument()
  })

  it('can be cancelled before anything is sent', async () => {
    const user = userEvent.setup()
    renderPage()
    const dialog = await openBulk(user, 3)
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(h.invites).toHaveLength(0)
  })

  it('is disabled when nobody can be invited', async () => {
    h.result.items = [item(1, 'Done Already', { alreadyInvited: true }), item(2, 'Not Eligible', { eligible: false })]
    renderPage()
    await screen.findByRole('article', { name: 'Done Already' })
    expect(screen.getByRole('button', { name: 'Invite top 3 students' })).toBeDisabled()
  })
})
