import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CandidateSearch, { filterErrors, toParams } from './CandidateSearch'

const h = vi.hoisted(() => ({
  searches: [], items: [], total: null, pages: 1, searchError: null,
  detail: null, detailError: null, detailCalls: [], jobs: [], jobCalls: [], invites: [], inviteError: null, toasts: [],
}))

vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: (m) => h.toasts.push(['ok', m]), error: (m) => h.toasts.push(['err', m]), info: () => {} }) }))
vi.mock('../../services/jobService', () => ({
  jobService: { list: async (p) => { h.jobCalls.push(p); return { items: h.jobs, page: 0, size: 100, totalElements: h.jobs.length, totalPages: 1 } } },
}))
vi.mock('../../services/phase9Service', () => ({
  candidateService: {
    search: async (p) => {
      h.searches.push(p)
      if (h.searchError) throw h.searchError
      return { items: h.items, page: p.page, size: 12, totalElements: h.total ?? h.items.length, totalPages: h.pages }
    },
    detail: async (id) => { h.detailCalls.push(id); if (h.detailError) throw h.detailError; return h.detail },
    invite: async (id, body) => { h.invites.push([id, body]); if (h.inviteError) throw h.inviteError },
  },
}))

const apiError = (status, message) => Object.assign(new Error(message), { response: { status, data: { message } } })
const cand = (over = {}) => ({
  profileId: 7, name: 'Asha Rao', department: 'Information Technology', graduationYear: 2027, cgpa: 8.4, activeBacklogs: 0,
  skills: ['Java', 'React'], projects: 3, summary: 'Builds small web tools.', ...over,
})
const detail = (over = {}) => ({
  profileId: 7, name: 'Asha Rao', collegeName: 'Demo Institute', department: 'Information Technology', graduationYear: 2027, cgpa: 8.4, activeBacklogs: 0,
  summary: 'Builds small web tools.', githubUrl: 'https://github.com/asha', linkedinUrl: 'https://www.linkedin.com/in/asha',
  skills: ['Java', 'React'],
  projects: [{ title: 'Campus Map', techStack: 'React, Leaflet', description: 'Indoor navigation.' }],
  internships: [{ companyName: 'Acme', roleTitle: 'Intern', startDate: '2026-05-01', endDate: '2026-07-01' }],
  certifications: ['AWS Cloud Practitioner'], ...over,
})
const last = () => h.searches.at(-1)

beforeEach(() => {
  h.searches.length = 0; h.items = [cand()]; h.total = null; h.pages = 1; h.searchError = null
  h.detail = detail(); h.detailError = null; h.detailCalls.length = 0; h.jobs = [{ id: 3, title: 'Backend Engineer' }, { id: 4, title: 'Data Analyst' }]; h.jobCalls.length = 0
  h.invites.length = 0; h.inviteError = null; h.toasts.length = 0
})

describe('filter helpers', () => {
  it('accept blank filters and valid values', () => {
    expect(filterErrors({ minCgpa: '', graduationYear: '', maxBacklogs: '' })).toEqual({})
    expect(filterErrors({ minCgpa: '7.5', graduationYear: '2027', maxBacklogs: '0' })).toEqual({})
  })
  it('reject out-of-range values and leave them out of the query', () => {
    const f = { name: '', skills: [], department: '', minCgpa: '10.5', graduationYear: '27', maxBacklogs: '-1' }
    expect(Object.keys(filterErrors(f))).toEqual(['minCgpa', 'graduationYear', 'maxBacklogs'])
    expect(toParams(f, 0)).toEqual({ page: 0, size: 12 })
  })
})

describe('Candidate search page', () => {
  it('shows candidates as cards with the public facts only', async () => {
    h.items = [cand(), cand({ profileId: 8, name: 'Zara Khan', skills: [], projects: 0, summary: null, cgpa: null, graduationYear: null })]
    render(<CandidateSearch />)
    const card = await screen.findByRole('article', { name: 'Asha Rao' })
    expect(within(card).getByText('Information Technology · Class of 2027')).toBeInTheDocument()
    expect(within(card).getByText('8.4')).toBeInTheDocument()
    expect(within(card).getByText('3')).toBeInTheDocument()
    expect(within(card).getByText('Java')).toBeInTheDocument()
    expect(within(card).getByText('React')).toBeInTheDocument()
    expect(within(card).getByText('Builds small web tools.')).toBeInTheDocument()
    const bare = screen.getByRole('article', { name: 'Zara Khan' })
    expect(within(bare).getByText('No skills listed')).toBeInTheDocument()
    expect(within(bare).getByText('Information Technology')).toBeInTheDocument()
    expect(screen.getByText('2 candidates found')).toBeInTheDocument()
  })

  it('never renders an email address, phone number or resume link', async () => {
    h.items = [cand({ email: 'asha@college.edu', phone: '+91 98765 43210', resumeUrl: 'https://x.test/resume.pdf' })]
    const { container } = render(<CandidateSearch />)
    await screen.findByRole('article', { name: 'Asha Rao' })
    expect(container).not.toHaveTextContent('asha@college.edu')
    expect(container).not.toHaveTextContent('98765')
    expect(container.querySelector('a[href^="mailto:"], a[href^="tel:"]')).toBeNull()
  })

  it('explains privacy prominently', async () => {
    render(<CandidateSearch />)
    const note = await screen.findByText(/Only verified students who allow it are shown/)
    expect(note).toHaveTextContent(/Contact details are never shown/)
    expect(note).toHaveTextContent(/switch off being found/)
  })

  it('asks for the first page with no filters', async () => {
    render(<CandidateSearch />)
    await screen.findByRole('article', { name: 'Asha Rao' })
    expect(h.searches).toEqual([{ page: 0, size: 12 }])
  })

  it('sends the name (debounced), skills as one comma-joined value, and the numeric filters', async () => {
    const user = userEvent.setup()
    render(<CandidateSearch />)
    await screen.findByRole('article', { name: 'Asha Rao' })
    await user.type(screen.getByRole('searchbox', { name: 'Name' }), 'Ash')
    await user.type(screen.getByRole('textbox', { name: 'Skills' }), 'Java{Enter}')
    await user.type(screen.getByRole('textbox', { name: 'Skills' }), 'Spring Boot,')
    await user.type(screen.getByRole('textbox', { name: 'Department' }), 'IT')
    await user.type(screen.getByLabelText('Min CGPA'), '7.5')
    await user.type(screen.getByLabelText('Graduation year'), '2027')
    await user.type(screen.getByLabelText('Max active backlogs'), '1')
    await waitFor(() => expect(last()).toEqual({ q: 'Ash', skills: 'Java,Spring Boot', department: 'IT', minCgpa: 7.5, graduationYear: 2027, maxBacklogs: 1, page: 0, size: 12 }))
    // typing is debounced: no request was made for each keystroke
    expect(h.searches.length).toBeLessThan(6)
    expect(screen.getByRole('button', { name: 'Remove Java' })).toBeInTheDocument()
  })

  it('removing a skill chip removes it from the query', async () => {
    const user = userEvent.setup()
    render(<CandidateSearch />)
    await screen.findByRole('article', { name: 'Asha Rao' })
    await user.type(screen.getByRole('textbox', { name: 'Skills' }), 'Java{Enter}React{Enter}')
    await waitFor(() => expect(last().skills).toBe('Java,React'))
    await user.click(screen.getByRole('button', { name: 'Remove Java' }))
    await waitFor(() => expect(last().skills).toBe('React'))
  })

  it('allows at most 10 skills', async () => {
    const user = userEvent.setup()
    render(<CandidateSearch />)
    await screen.findByRole('article', { name: 'Asha Rao' })
    const box = screen.getByRole('textbox', { name: 'Skills' })
    for (let i = 1; i <= 10; i += 1) await user.type(box, `Skill${i}{Enter}`)
    await user.type(box, 'Eleventh{Enter}')
    expect(await screen.findByText('At most 10 items')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove Eleventh' })).not.toBeInTheDocument()
    await waitFor(() => expect(last().skills.split(',')).toHaveLength(10))
  })

  it('shows a message and does not send an invalid number filter', async () => {
    const user = userEvent.setup()
    render(<CandidateSearch />)
    await screen.findByRole('article', { name: 'Asha Rao' })
    await user.type(screen.getByLabelText('Min CGPA'), '11')
    await user.type(screen.getByLabelText('Graduation year'), '27')
    await user.type(screen.getByLabelText('Max active backlogs'), '-1')
    expect(await screen.findByText('Enter a CGPA between 0 and 10')).toBeInTheDocument()
    expect(screen.getByText('Enter a 4-digit year')).toBeInTheDocument()
    expect(screen.getByText('Enter a whole number, 0 or more')).toBeInTheDocument()
    await act(async () => { await new Promise((r) => setTimeout(r, 450)) }) // let the debounce fire
    expect(h.searches.every((p) => p.minCgpa === undefined && p.graduationYear === undefined && p.maxBacklogs === undefined)).toBe(true)
  })

  it('Reset clears every filter and searches again with the defaults', async () => {
    const user = userEvent.setup()
    render(<CandidateSearch />)
    await screen.findByRole('article', { name: 'Asha Rao' })
    const reset = screen.getByRole('button', { name: 'Reset' })
    expect(reset).toBeDisabled()
    await user.type(screen.getByRole('searchbox', { name: 'Name' }), 'Ash')
    await user.type(screen.getByRole('textbox', { name: 'Skills' }), 'Java{Enter}')
    await waitFor(() => expect(last()).toMatchObject({ q: 'Ash', skills: 'Java' }))
    await user.click(reset)
    expect(screen.getByRole('searchbox', { name: 'Name' })).toHaveValue('')
    expect(screen.queryByRole('button', { name: 'Remove Java' })).not.toBeInTheDocument()
    await waitFor(() => expect(last()).toEqual({ page: 0, size: 12 }))
  })

  it('pages through the results', async () => {
    h.pages = 3; h.total = 30
    const user = userEvent.setup()
    render(<CandidateSearch />)
    await screen.findByText('Page 1 of 3')
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(last().page).toBe(1))
    await screen.findByText('Page 2 of 3')
  })

  it('shows an empty state when nothing matches', async () => {
    h.items = []
    render(<CandidateSearch />)
    expect(await screen.findByText('No candidates match')).toBeInTheDocument()
  })

  it('shows the server message in an alert instead of an empty list when the company is not approved (403)', async () => {
    h.searchError = apiError(403, 'Your company must be approved before you can search candidates.')
    render(<CandidateSearch />)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Your company must be approved before you can search candidates.')
    expect(screen.queryByText('No candidates match')).not.toBeInTheDocument()
  })

  describe('View profile', () => {
    it('loads and shows the detail', async () => {
      const user = userEvent.setup()
      render(<CandidateSearch />)
      await user.click(await screen.findByRole('button', { name: 'View profile of Asha Rao' }))
      const dialog = await screen.findByRole('dialog', { name: 'Profile · Asha Rao' })
      expect(await within(dialog).findByText(/Demo Institute/)).toBeInTheDocument()
      expect(h.detailCalls).toEqual([7])
      expect(within(dialog).getByText('Campus Map')).toBeInTheDocument()
      expect(within(dialog).getByText('React, Leaflet')).toBeInTheDocument()
      expect(within(dialog).getByText('at Acme')).toBeInTheDocument()
      expect(within(dialog).getByText('AWS Cloud Practitioner')).toBeInTheDocument()
      const github = within(dialog).getByRole('link', { name: /github\.com\/asha/ })
      expect(github).toHaveAttribute('href', 'https://github.com/asha')
      expect(github).toHaveAttribute('target', '_blank')
      expect(github).toHaveAttribute('rel', 'noopener noreferrer')
      expect(within(dialog).getByRole('link', { name: /linkedin\.com\/in\/asha/ })).toBeInTheDocument()
      expect(dialog).not.toHaveTextContent('@')
    })

    it('never turns an unsafe URL into a link', async () => {
      h.detail = detail({ githubUrl: 'javascript:alert(1)', linkedinUrl: 'data:text/html,<b>x</b>' })
      const user = userEvent.setup()
      render(<CandidateSearch />)
      await user.click(await screen.findByRole('button', { name: 'View profile of Asha Rao' }))
      const dialog = await screen.findByRole('dialog')
      await within(dialog).findByText(/Demo Institute/)
      expect(within(dialog).queryByRole('link')).not.toBeInTheDocument()
      expect(dialog.querySelector('a')).toBeNull()
    })

    it('can be closed, and leads into the invitation', async () => {
      const user = userEvent.setup()
      render(<CandidateSearch />)
      await user.click(await screen.findByRole('button', { name: 'View profile of Asha Rao' }))
      const dialog = await screen.findByRole('dialog')
      await within(dialog).findByText(/Demo Institute/)
      await user.click(within(dialog).getByRole('button', { name: 'Invite to apply' }))
      expect(await screen.findByRole('dialog', { name: 'Invite Asha Rao to apply' })).toBeInTheDocument()
      expect(screen.queryByRole('dialog', { name: 'Profile · Asha Rao' })).not.toBeInTheDocument()
    })

    it('shows the server message with a retry when the profile cannot be loaded', async () => {
      h.detailError = apiError(404, 'Candidate not found.')
      const user = userEvent.setup()
      render(<CandidateSearch />)
      await user.click(await screen.findByRole('button', { name: 'View profile of Asha Rao' }))
      const dialog = await screen.findByRole('dialog')
      expect(await within(dialog).findByRole('alert')).toHaveTextContent('Candidate not found.')
      expect(within(dialog).getByRole('button', { name: 'Invite to apply' })).toBeDisabled()
      h.detailError = null
      await user.click(within(dialog).getByRole('button', { name: 'Try again' }))
      expect(await within(dialog).findByText(/Demo Institute/)).toBeInTheDocument()
      expect(within(dialog).getByRole('button', { name: 'Invite to apply' })).toBeEnabled()
    })
  })

  describe('Invite to apply', () => {
    const open = async (user) => {
      render(<CandidateSearch />)
      await user.click(await screen.findByRole('button', { name: 'Invite Asha Rao to apply' }))
      return screen.findByRole('dialog', { name: 'Invite Asha Rao to apply' })
    }

    it('offers only the recruiter\'s published jobs (one request for up to 100)', async () => {
      const user = userEvent.setup()
      const dialog = await open(user)
      const select = await within(dialog).findByLabelText('Job')
      expect(h.jobCalls).toEqual([{ status: 'PUBLISHED', size: 100 }])
      expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Choose a published job', 'Backend Engineer', 'Data Analyst'])
    })

    it('sends the profile id, job and trimmed message, then thanks the recruiter and closes', async () => {
      const user = userEvent.setup()
      const dialog = await open(user)
      await user.selectOptions(await within(dialog).findByLabelText('Job'), '4')
      await user.type(within(dialog).getByLabelText('Message (optional)'), '  We liked your projects.  ')
      await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }))
      await waitFor(() => expect(h.invites).toEqual([[7, { jobId: 4, message: 'We liked your projects.' }]]))
      expect(h.toasts).toContainEqual(['ok', 'Invitation sent to Asha Rao.'])
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('leaves the message out when it is blank', async () => {
      const user = userEvent.setup()
      const dialog = await open(user)
      await user.selectOptions(await within(dialog).findByLabelText('Job'), '3')
      await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }))
      await waitFor(() => expect(h.invites).toEqual([[7, { jobId: 3 }]]))
    })

    it('requires a job before anything is sent', async () => {
      const user = userEvent.setup()
      const dialog = await open(user)
      await within(dialog).findByLabelText('Job')
      await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }))
      expect(await within(dialog).findByText('Choose the job to invite them to')).toBeInTheDocument()
      expect(h.invites).toHaveLength(0)
    })

    it('rejects < and > in the message', async () => {
      const user = userEvent.setup()
      const dialog = await open(user)
      await user.selectOptions(await within(dialog).findByLabelText('Job'), '3')
      await user.type(within(dialog).getByLabelText('Message (optional)'), 'hi <b>there</b>')
      await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }))
      expect(await within(dialog).findByText('Must not contain < or >')).toBeInTheDocument()
      expect(h.invites).toHaveLength(0)
    })

    it('rejects a message over 500 characters', async () => {
      const user = userEvent.setup()
      const dialog = await open(user)
      await user.selectOptions(await within(dialog).findByLabelText('Job'), '3')
      await user.click(within(dialog).getByLabelText('Message (optional)'))
      await user.paste('a'.repeat(501))
      expect(within(dialog).getByText(/501\/500/)).toBeInTheDocument()
      await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }))
      expect(await within(dialog).findByText('At most 500 characters')).toBeInTheDocument()
      expect(h.invites).toHaveLength(0)
    })

    it.each([
      [409, 'This student has already been invited to this job.'],
      [409, 'This student has already applied to this job.'],
      [409, 'This job is closed.'],
      [404, 'Candidate not found.'],
    ])('shows the %i message and keeps the dialog open', async (status, message) => {
      h.inviteError = apiError(status, message)
      const user = userEvent.setup()
      const dialog = await open(user)
      await user.selectOptions(await within(dialog).findByLabelText('Job'), '3')
      await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }))
      expect(await within(dialog).findByRole('alert')).toHaveTextContent(message)
      expect(screen.getByRole('dialog', { name: 'Invite Asha Rao to apply' })).toBeInTheDocument()
      expect(h.toasts.some(([kind]) => kind === 'ok')).toBe(false)
      // the form stays usable: the choice is kept and the button is enabled again
      expect(within(dialog).getByLabelText('Job')).toHaveValue('3')
      expect(within(dialog).getByRole('button', { name: 'Send invitation' })).toBeEnabled()
    })

    it('says so, and cannot send, when the recruiter has no published jobs', async () => {
      h.jobs = []
      const user = userEvent.setup()
      const dialog = await open(user)
      expect(await within(dialog).findByText(/no published jobs/)).toBeInTheDocument()
      expect(within(dialog).getByRole('button', { name: 'Send invitation' })).toBeDisabled()
    })
  })
})
