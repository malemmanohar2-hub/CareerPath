import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ResumeBuilder from './ResumeBuilder'
import { resumeBuilderService as svc } from '../../services/resumeBuilderService'
import { assistantService } from '../../services/assistantService'
import { studentJobService } from '../../services/jobService'
import { studentService } from '../../services/studentService'
import { saveBlob } from '../../utils/files'

const h = vi.hoisted(() => ({ toasts: [] }))
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ success: (m) => h.toasts.push(['ok', m]), error: (m) => h.toasts.push(['err', m]), info: () => {} }) }))
vi.mock('../../services/resumeBuilderService', () => ({ resumeBuilderService: { get: vi.fn(), save: vi.fn(), prefill: vi.fn(), improve: vi.fn(), review: vi.fn(), publish: vi.fn() } }))
vi.mock('../../services/assistantService', () => ({ assistantService: { status: vi.fn() } }))
vi.mock('../../services/jobService', () => ({ studentJobService: { browse: vi.fn() } }))
vi.mock('../../services/studentService', () => ({ studentService: { resumeBlob: vi.fn() } }))
vi.mock('../../utils/files', async (orig) => ({ ...(await orig()), saveBlob: vi.fn() }))

const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ')
const apiDraft = (over = {}) => ({
  template: 'classic',
  personal: { fullName: 'Asha Rao', headline: 'Backend developer', email: 'asha@college.edu', phone: '9876543210', location: 'Pune', links: [] },
  summary: 'I build things.',
  education: [{ institution: 'Demo Institute', degree: 'B.Tech', field: 'IT', startYear: '2022', endYear: '2026', grade: '8.4 CGPA' }],
  skills: [{ category: 'Languages', items: ['Java', 'Python'] }],
  projects: [], experience: [], certifications: [], achievements: [],
  ...over,
})
const apiError = (status, message) => Object.assign(new Error(message), { response: { status, data: { message } } })

function renderPage(u = userEvent.setup()) {
  render(<MemoryRouter><ResumeBuilder /></MemoryRouter>)
  return u
}
const loaded = async (u) => { const user = renderPage(u); await screen.findByRole('heading', { name: /^Personal details/ }); return user }
const preview = () => screen.getByRole('article', { name: 'Resume preview' })
const group = (name) => screen.getByRole('group', { name })
const saveCalls = () => svc.save.mock.calls.map((c) => c[0])

beforeEach(() => {
  h.toasts.length = 0
  svc.get.mockReset().mockResolvedValue({ draft: apiDraft(), saved: true, updatedAt: '2026-11-01T10:00:00Z' })
  svc.save.mockReset().mockResolvedValue({ saved: true, updatedAt: '2026-11-01T10:05:00Z' })
  svc.prefill.mockReset().mockResolvedValue(apiDraft({ summary: '', personal: { fullName: 'Imported Name', email: 'i@college.edu', phone: '1', headline: '', location: '', links: [] }, education: [], skills: [{ category: 'Skills', items: ['Go'] }] }))
  svc.improve.mockReset().mockResolvedValue({ mode: 'AI', suggestions: ['Engineered X.', 'Built Y.', 'Delivered Z.', 'A fourth that is ignored.'] })
  svc.review.mockReset().mockResolvedValue({ score: 72, grade: 'GOOD', checks: [{ id: 'summary', ok: true, message: 'Summary is the right length.' }, { id: 'numbers', ok: false, message: 'Add numbers to your bullets.' }], keywords: null, tips: ['Quantify your impact.'], mode: 'BASIC', aiSummary: null })
  svc.publish.mockReset().mockResolvedValue({ id: 31, versionNo: 4, originalFilename: 'Resume Builder - 2026-11-07.pdf', active: true })
  assistantService.status.mockReset().mockResolvedValue({ mode: 'AI', dailyLimit: 100, usedToday: 0 })
  studentJobService.browse.mockReset().mockResolvedValue({ items: [{ job: { id: 3, title: 'Backend Engineer', companyName: 'Acme' } }] })
  studentService.resumeBlob.mockReset().mockResolvedValue(new Blob(['%PDF']))
  saveBlob.mockReset()
  window.print = vi.fn()
})
afterEach(() => { document.body.classList.remove('printing-resume'); vi.useRealTimers() })

describe('Resume Builder: loading', () => {
  it('shows the saved draft in the editor and the preview, with every section card', async () => {
    await loaded()
    expect(screen.getByRole('heading', { name: 'Resume Builder', level: 1 })).toBeInTheDocument()
    for (const s of ['Personal details', 'Summary', 'Education', 'Skills', 'Projects', 'Experience', 'Certifications', 'Achievements']) expect(screen.getByRole('heading', { name: new RegExp(`^${s}`), level: 2 })).toBeInTheDocument()
    expect(screen.getByLabelText('Full name')).toHaveValue('Asha Rao')
    expect(preview()).toHaveTextContent('Asha Rao')
    expect(preview()).toHaveTextContent('I build things.')
    expect(screen.getByText('All changes saved')).toBeInTheDocument()
  })

  it('offers a retry when the draft cannot be loaded', async () => {
    svc.get.mockReset().mockRejectedValueOnce(apiError(500, 'Boom')).mockResolvedValue({ draft: apiDraft(), saved: true })
    const u = renderPage()
    expect(await screen.findByText('Boom')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: /^Personal details/ })).toBeInTheDocument()
  })

  it('says "Not saved yet" for a draft prefilled from the profile, and still saves it before publishing', async () => {
    svc.get.mockReset().mockResolvedValue({ draft: apiDraft(), saved: false, updatedAt: null })
    const u = await loaded()
    expect(screen.getByText('Not saved yet')).toBeInTheDocument()
    expect(svc.save).not.toHaveBeenCalled()
    await u.click(screen.getByRole('button', { name: 'Use as my resume' }))
    await waitFor(() => expect(svc.publish).toHaveBeenCalled())
    expect(svc.save).toHaveBeenCalledTimes(1)
    expect(svc.save.mock.invocationCallOrder[0]).toBeLessThan(svc.publish.mock.invocationCallOrder[0])
  })

  it('tolerates a missing or odd draft from the server', async () => {
    svc.get.mockReset().mockResolvedValue({ draft: null, saved: false })
    await loaded()
    expect(screen.getByLabelText('Full name')).toHaveValue('')
    expect(preview()).toHaveTextContent('Your Name')
  })
})

describe('Resume Builder: editing', () => {
  it('adds a project and a bullet, and the preview follows', async () => {
    const u = await loaded()
    await u.click(screen.getByRole('button', { name: 'Add project' }))
    const p1 = group('Project 1')
    await u.type(within(p1).getByLabelText('Project name'), 'CampusHire')
    await u.type(within(p1).getByLabelText('Technologies'), 'Spring, React')
    await u.click(within(p1).getByRole('button', { name: 'Add bullet' }))
    await u.type(within(p1).getByLabelText('bullet 1 text'), 'Built a portal used by 500 students')
    expect(within(p1).getByText('35/300')).toBeInTheDocument()
    expect(preview()).toHaveTextContent('CampusHire')
    expect(preview()).toHaveTextContent('Spring, React')
    expect(preview()).toHaveTextContent('Built a portal used by 500 students')
    expect(within(preview()).getByRole('heading', { name: 'Projects' })).toBeInTheDocument()
  })

  it('focuses the first field of a row that was just added', async () => {
    const u = await loaded()
    await u.click(screen.getByRole('button', { name: 'Add project' }))
    expect(within(group('Project 1')).getByLabelText('Project name')).toHaveFocus()
  })

  it('caps bullets at eight and says so', async () => {
    const u = await loaded()
    await u.click(screen.getByRole('button', { name: 'Add project' }))
    const add = within(group('Project 1')).getByRole('button', { name: 'Add bullet' })
    for (let i = 0; i < 8; i++) await u.click(add)
    expect(add).toBeDisabled()
    expect(within(group('Project 1')).getByText('At most 8 bullets.')).toBeInTheDocument()
    expect(within(group('Project 1')).getAllByLabelText(/bullet \d text/)).toHaveLength(8)
  })

  it('stops a bullet at 300 characters', async () => {
    const u = await loaded()
    await u.click(screen.getByRole('button', { name: 'Add project' }))
    await u.click(within(group('Project 1')).getByRole('button', { name: 'Add bullet' }))
    const field = within(group('Project 1')).getByLabelText('bullet 1 text')
    expect(field).toHaveAttribute('maxlength', '300')
  })

  it('reorders rows with buttons, keeps focus on the button, and disables the ends', async () => {
    const u = await loaded()
    for (const name of ['Alpha', 'Beta']) {
      await u.click(screen.getByRole('button', { name: 'Add project' }))
      const rows = screen.getAllByLabelText('Project name')
      await u.type(rows[rows.length - 1], name)
    }
    const names = () => [...preview().querySelectorAll('.rs-entry-title')].map((n) => n.textContent).filter((t) => t === 'Alpha' || t === 'Beta')
    expect(names()).toEqual(['Alpha', 'Beta'])
    expect(screen.getByRole('button', { name: 'Move project 1 up' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move project 2 down' })).toBeDisabled()

    await u.click(screen.getByRole('button', { name: 'Move project 2 up' }))
    expect(names()).toEqual(['Beta', 'Alpha'])
    expect(within(group('Project 1')).getByLabelText('Project name')).toHaveValue('Beta') // the typed values moved with their rows
    // the row moved up, so its "up" button is now disabled at the top: focus goes to its twin, "down"
    expect(screen.getByRole('button', { name: 'Move project 1 down' })).toHaveFocus()

    await u.click(screen.getByRole('button', { name: 'Move project 1 down' }))
    expect(names()).toEqual(['Alpha', 'Beta'])
  })

  it('removes a row', async () => {
    const u = await loaded()
    await u.click(screen.getByRole('button', { name: 'Add project' }))
    await u.type(within(group('Project 1')).getByLabelText('Project name'), 'Gone')
    expect(preview()).toHaveTextContent('Gone')
    await u.click(screen.getByRole('button', { name: 'Remove project 1' }))
    expect(preview()).not.toHaveTextContent('Gone')
    expect(screen.queryByRole('group', { name: 'Project 1' })).not.toBeInTheDocument()
  })

  it('manages skill groups with tags', async () => {
    const u = await loaded()
    await u.click(screen.getByRole('button', { name: 'Add skill group' }))
    const g = group('Skill group 2')
    await u.type(within(g).getByLabelText('Group name'), 'Tools')
    await u.type(within(g).getByLabelText('Skills in this group'), 'Git{Enter}Docker,')
    expect(preview()).toHaveTextContent('Tools')
    expect(preview()).toHaveTextContent('Git, Docker')
  })

  it('reorders and removes bullets and achievements', async () => {
    const u = await loaded()
    await u.click(screen.getByRole('button', { name: /^Achievements/ })) // open the optional section
    await u.click(screen.getByRole('button', { name: 'Add achievement' }))
    await u.type(screen.getByLabelText('Achievement 1 text'), 'First')
    await u.click(screen.getByRole('button', { name: 'Add achievement' }))
    await u.type(screen.getByLabelText('Achievement 2 text'), 'Second')
    await u.click(screen.getByRole('button', { name: 'Move achievement 2 up' }))
    expect(screen.getByLabelText('Achievement 1 text')).toHaveValue('Second')
    await u.click(screen.getByRole('button', { name: 'Remove achievement 1' }))
    expect(screen.getAllByLabelText(/Achievement \d text/)).toHaveLength(1)
    expect(preview()).toHaveTextContent('First')
    expect(preview()).not.toHaveTextContent('Second')
  })

  it('collapses and expands a section, and ticks the ones that are complete', async () => {
    const u = await loaded()
    const edu = screen.getByRole('button', { name: /^Education/ })
    expect(edu).toHaveAttribute('aria-expanded', 'true')
    expect(within(edu).getByText('Section complete')).toBeInTheDocument()
    expect(within(screen.getByRole('button', { name: /^Projects/ })).getByText('Section incomplete')).toBeInTheDocument()
    await u.click(edu)
    expect(edu).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByLabelText('Institution')).not.toBeVisible()
    expect(screen.getByRole('button', { name: /^Experience/ })).toHaveAttribute('aria-expanded', 'false') // optional sections start closed
  })

  it('counts summary words against the 25-80 target', async () => {
    await loaded()
    const box = screen.getByLabelText('Professional summary')
    expect(screen.getByText(/3 words/)).toHaveTextContent('Add 22 more words')
    fireEvent.change(box, { target: { value: words(40) } })
    expect(screen.getByText(/40 words/)).toHaveTextContent('Good length')
    fireEvent.change(box, { target: { value: words(90) } })
    expect(screen.getByText(/90 words/)).toHaveTextContent('10 over')
  })

  it('keeps < and > out of the draft as you type', async () => {
    await loaded()
    fireEvent.change(screen.getByLabelText('Headline'), { target: { value: 'C++ <script>dev' } })
    expect(screen.getByLabelText('Headline')).toHaveValue('C++ scriptdev')
  })

  it('flags a link that is not http(s)', async () => {
    const u = await loaded()
    await u.click(screen.getByRole('button', { name: 'Add link' }))
    await u.type(screen.getByLabelText('Address'), 'github.com/asha')
    expect(screen.getByText('Start the link with http:// or https://')).toBeInTheDocument()
    await u.clear(screen.getByLabelText('Address'))
    await u.type(screen.getByLabelText('Address'), 'https://github.com/asha')
    expect(screen.queryByText('Start the link with http:// or https://')).not.toBeInTheDocument()
  })
})

describe('Resume Builder: Improve', () => {
  it('asks for rewrites, shows at most three, and "Use this" replaces the text', async () => {
    const u = await loaded()
    await u.click(screen.getByRole('button', { name: 'Improve summary' }))
    expect(svc.improve).toHaveBeenCalledWith({ kind: 'summary', text: 'I build things.', context: 'Backend developer', jobId: null })
    const box = await screen.findByRole('region', { name: 'Suggestions for summary' })
    expect(within(box).getAllByRole('listitem')).toHaveLength(3)
    expect(within(box).queryByText('A fourth that is ignored.')).not.toBeInTheDocument()
    await u.click(within(box).getByRole('button', { name: 'Use suggestion 2' }))
    expect(screen.getByLabelText('Professional summary')).toHaveValue('Built Y.')
    expect(preview()).toHaveTextContent('Built Y.')
    expect(screen.queryByRole('region', { name: /Suggestions/ })).not.toBeInTheDocument()
  })

  it('dismisses the suggestions without changing the text, and Escape does too', async () => {
    const u = await loaded()
    await u.click(screen.getByRole('button', { name: 'Improve summary' }))
    const box = await screen.findByRole('region', { name: 'Suggestions for summary' })
    await u.click(within(box).getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('region', { name: /Suggestions/ })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Professional summary')).toHaveValue('I build things.')
    await u.click(screen.getByRole('button', { name: 'Improve summary' }))
    await screen.findByRole('region', { name: 'Suggestions for summary' })
    await u.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: /Suggestions/ })).not.toBeInTheDocument()
  })

  it('is disabled while the field is empty', async () => {
    const u = await loaded()
    await u.click(screen.getByRole('button', { name: 'Add project' }))
    await u.click(within(group('Project 1')).getByRole('button', { name: 'Add bullet' }))
    expect(within(group('Project 1')).getByRole('button', { name: 'Improve bullet 1' })).toBeDisabled()
  })

  it('improves a project bullet with the project as context', async () => {
    const u = await loaded()
    await u.click(screen.getByRole('button', { name: 'Add project' }))
    const p = group('Project 1')
    await u.type(within(p).getByLabelText('Project name'), 'CampusHire')
    await u.click(within(p).getByRole('button', { name: 'Add bullet' }))
    await u.type(within(p).getByLabelText('bullet 1 text'), 'made a website')
    await u.click(within(p).getByRole('button', { name: 'Improve bullet 1' }))
    expect(svc.improve).toHaveBeenCalledWith({ kind: 'project', text: 'made a website', context: 'CampusHire', jobId: null })
  })

  it('in basic mode says "Get tips" and lists the tips plainly, with nothing to apply', async () => {
    assistantService.status.mockResolvedValue({ mode: 'BASIC', dailyLimit: 100, usedToday: 0 })
    svc.improve.mockResolvedValue({ mode: 'BASIC', suggestions: ['Start with a strong verb.', 'Quantify the impact.'] })
    const u = await loaded()
    const tips = await screen.findByRole('button', { name: 'Get tips for summary' })
    expect(tips).toHaveTextContent('Get tips')
    await u.click(tips)
    const box = await screen.findByRole('region', { name: 'Tips for summary' })
    expect(within(box).getByText('Start with a strong verb.')).toBeInTheDocument()
    expect(within(box).getByText('Basic mode')).toBeInTheDocument()
    expect(within(box).queryByRole('button', { name: /Use/ })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Professional summary')).toHaveValue('I build things.')
  })

  it('shows the server\'s message when improving fails', async () => {
    svc.improve.mockRejectedValue(apiError(429, 'Too many requests. Try again in a minute.'))
    const u = await loaded()
    await u.click(screen.getByRole('button', { name: 'Improve summary' }))
    expect(await screen.findByText('Too many requests. Try again in a minute.')).toBeInTheDocument()
  })
})

describe('Resume Builder: autosave', () => {
  const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
  const advance = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

  it('shows the three states and saves once, 1.2 s after the last edit, with a clean payload', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    await loaded(userEvent.setup({ advanceTimers: vi.advanceTimersByTime }))
    expect(screen.getByText('All changes saved')).toBeInTheDocument()

    type('Headline', 'Full-stack developer')
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
    await advance(1000)
    type('Headline', 'Full-stack developer <b>')
    await advance(1000)
    expect(svc.save).not.toHaveBeenCalled() // typing again restarted the wait

    let finish
    svc.save.mockImplementationOnce(() => new Promise((r) => { finish = r }))
    await advance(300)
    expect(svc.save).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/Saving/)).toBeInTheDocument()
    const body = saveCalls()[0]
    expect(body.personal.headline).toBe('Full-stack developer b')
    expect(JSON.stringify(body)).not.toContain('_id')
    expect(body.template).toBe('classic')

    await act(async () => { finish({ saved: true }) })
    expect(screen.getByText('All changes saved')).toBeInTheDocument()
  })

  it('shows "Could not save - Retry" and saves again on click', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const u = await loaded(userEvent.setup({ advanceTimers: vi.advanceTimersByTime }))
    svc.save.mockRejectedValueOnce(apiError(500, 'down'))
    type('Headline', 'x')
    await advance(1300)
    const retry = screen.getByRole('button', { name: /Could not save/ })
    expect(retry).toHaveTextContent('Could not save – Retry')
    await u.click(retry)
    await advance(50)
    expect(svc.save).toHaveBeenCalledTimes(2)
    expect(screen.getByText('All changes saved')).toBeInTheDocument()
  })

  it('warns before the page is closed while changes are unsaved, and not otherwise', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    await loaded(userEvent.setup({ advanceTimers: vi.advanceTimersByTime }))
    const fire = () => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented }
    expect(fire()).toBe(false)
    type('Headline', 'edited')
    expect(fire()).toBe(true)
    await advance(1500)
    expect(fire()).toBe(false)
  })

  it('saves the template choice too', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const u = await loaded(userEvent.setup({ advanceTimers: vi.advanceTimersByTime }))
    await u.click(screen.getByRole('radio', { name: /Modern/ }))
    await advance(1300)
    expect(saveCalls().at(-1).template).toBe('modern')
  })
})

describe('Resume Builder: template and preview', () => {
  it('switches the preview between the three templates', async () => {
    const u = await loaded()
    expect(screen.getByRole('radio', { name: /Classic/ })).toBeChecked()
    expect(preview()).toHaveAttribute('data-template', 'classic')
    await u.click(screen.getByRole('radio', { name: /Modern/ }))
    expect(preview()).toHaveAttribute('data-template', 'modern')
    await u.click(screen.getByRole('radio', { name: /Compact/ }))
    expect(preview()).toHaveAttribute('data-template', 'compact')
    expect(preview()).toHaveTextContent('Asha Rao')
  })

  it('has Edit and Preview tabs for phones', async () => {
    const u = await loaded()
    const edit = screen.getByRole('tab', { name: 'Edit' })
    const prev = screen.getByRole('tab', { name: 'Preview' })
    expect(edit).toHaveAttribute('aria-selected', 'true')
    expect(document.getElementById('rb-panel-preview')).toHaveClass('hidden')
    await u.click(prev)
    expect(prev).toHaveAttribute('aria-selected', 'true')
    expect(document.getElementById('rb-panel-preview')).not.toHaveClass('hidden')
    expect(document.getElementById('rb-panel-edit')).toHaveClass('hidden')
    await u.click(edit)
    expect(document.getElementById('rb-panel-edit')).not.toHaveClass('hidden')
  })

  it('shows the longer-than-one-page hint for a long resume', async () => {
    svc.get.mockResolvedValue({
      draft: apiDraft({ projects: Array.from({ length: 9 }, (_, i) => ({ name: `Project ${i}`, tech: 'Java', link: '', bullets: Array.from({ length: 6 }, () => 'Implemented a feature that did something quite useful for many users in production. '.repeat(2)) })) }),
      saved: true,
    })
    await loaded()
    expect(screen.getByText('Page 2')).toBeInTheDocument()
    expect(screen.getByText(/Your resume is longer than one page/)).toBeInTheDocument()
  })
})

describe('Resume Builder: publish', () => {
  it('is disabled with a visible reason until the draft has a name', async () => {
    svc.get.mockResolvedValue({ draft: apiDraft({ personal: { fullName: '', headline: '', email: 'a@b.co', phone: '', location: '', links: [] } }), saved: true })
    await loaded()
    const btn = screen.getByRole('button', { name: 'Use as my resume' })
    expect(btn).toBeDisabled()
    expect(btn).toHaveAccessibleDescription('Add your full name to publish.')
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Asha' } })
    expect(btn).toBeEnabled()
    expect(screen.queryByText('Add your full name to publish.')).not.toBeInTheDocument()
  })

  it('saves, publishes, then offers a link to My resume and a Download', async () => {
    const u = await loaded()
    await u.click(screen.getByRole('button', { name: 'Use as my resume' }))
    expect(await screen.findByText('Your resume was published as version 4')).toBeInTheDocument()
    expect(svc.publish).toHaveBeenCalledTimes(1)
    expect(h.toasts).toContainEqual(['ok', 'Published as version 4 and set as your active resume.'])
    expect(screen.getByRole('link', { name: /View it in My resume/ })).toHaveAttribute('href', '/student/resume')
    await u.click(screen.getByRole('button', { name: 'Download' }))
    await waitFor(() => expect(saveBlob).toHaveBeenCalled())
    expect(studentService.resumeBlob).toHaveBeenCalledWith(31, false)
    expect(saveBlob.mock.calls[0][1]).toBe('Resume Builder - 2026-11-07.pdf')
  })

  it('publishes the edits that were still waiting to be saved', async () => {
    const u = await loaded()
    fireEvent.change(screen.getByLabelText('Headline'), { target: { value: 'Just typed' } })
    await u.click(screen.getByRole('button', { name: 'Use as my resume' }))
    await waitFor(() => expect(svc.publish).toHaveBeenCalled())
    expect(saveCalls().at(-1).personal.headline).toBe('Just typed')
  })

  it('does not publish when the save fails, and says why', async () => {
    svc.save.mockRejectedValue(apiError(500, 'down'))
    const u = await loaded()
    fireEvent.change(screen.getByLabelText('Headline'), { target: { value: 'x' } })
    await u.click(screen.getByRole('button', { name: 'Use as my resume' }))
    await waitFor(() => expect(h.toasts.some(([k, m]) => k === 'err' && /could not be saved/.test(m))).toBe(true))
    expect(svc.publish).not.toHaveBeenCalled()
  })

  it('shows the server\'s message when publishing fails (409)', async () => {
    svc.publish.mockRejectedValue(apiError(409, 'Add your name and some content first.'))
    const u = await loaded()
    await u.click(screen.getByRole('button', { name: 'Use as my resume' }))
    await waitFor(() => expect(h.toasts).toContainEqual(['err', 'Add your name and some content first.']))
    expect(screen.queryByText(/was published/)).not.toBeInTheDocument()
  })
})

describe('Resume Builder: import from profile', () => {
  it('asks before replacing content, and does nothing on Cancel', async () => {
    const u = await loaded()
    await u.click(screen.getByRole('button', { name: 'Import from my profile' }))
    const dialog = await screen.findByRole('dialog', { name: 'Replace your content with your profile?' })
    expect(dialog).toHaveTextContent('replaces everything you have written here')
    await u.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(svc.prefill).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Full name')).toHaveValue('Asha Rao')
  })

  it('replaces the content when confirmed, keeps the chosen template, and autosaves it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const u = await loaded(userEvent.setup({ advanceTimers: vi.advanceTimersByTime }))
    await u.click(screen.getByRole('radio', { name: /Compact/ }))
    await u.click(screen.getByRole('button', { name: 'Import from my profile' }))
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Replace content' }))
    await waitFor(() => expect(screen.getByLabelText('Full name')).toHaveValue('Imported Name'))
    expect(svc.prefill).toHaveBeenCalledTimes(1)
    expect(preview()).toHaveAttribute('data-template', 'compact')
    expect(preview()).toHaveTextContent('Imported Name')
    expect(preview()).not.toHaveTextContent('Demo Institute')
    expect(h.toasts).toContainEqual(['ok', 'Imported the details from your profile.'])
    await act(async () => { await vi.advanceTimersByTimeAsync(1400) })
    expect(saveCalls().at(-1).personal.fullName).toBe('Imported Name')
  })

  it('imports straight away, with no question, when there is nothing to lose', async () => {
    svc.get.mockResolvedValue({ draft: null, saved: false })
    const u = await loaded()
    await u.click(screen.getByRole('button', { name: 'Import from my profile' }))
    await waitFor(() => expect(screen.getByLabelText('Full name')).toHaveValue('Imported Name'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('reports a failed import and keeps the current content', async () => {
    svc.prefill.mockRejectedValue(apiError(500, 'Profile unavailable'))
    const u = await loaded()
    await u.click(screen.getByRole('button', { name: 'Import from my profile' }))
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Replace content' }))
    await waitFor(() => expect(h.toasts).toContainEqual(['err', 'Profile unavailable']))
    expect(screen.getByLabelText('Full name')).toHaveValue('Asha Rao')
  })
})

describe('Resume Builder: review', () => {
  it('offers a review when first opened, saves first, then shows score, grade, checklist, tips', async () => {
    const u = await loaded()
    await u.click(screen.getByRole('button', { name: 'Review my resume' }))
    const panel = await screen.findByRole('dialog', { name: 'Review my resume' })
    expect(within(panel).getByText('Want a quick check before you apply?')).toBeInTheDocument()
    expect(svc.review).not.toHaveBeenCalled() // offered, not run
    await u.click(within(panel).getByRole('button', { name: 'Review now' }))
    expect(await within(panel).findByText('Good')).toBeInTheDocument()
    expect(svc.review).toHaveBeenCalledWith(null)
    expect(within(panel).getByRole('progressbar', { name: 'Resume score' })).toHaveAttribute('aria-valuenow', '72')
    const list = within(panel).getByRole('list', { name: 'Checklist' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)
    expect(within(list).getByText('Passed:')).toBeInTheDocument()
    expect(within(list).getByText('Needs attention:')).toBeInTheDocument()
    expect(within(panel).getByText('Quantify your impact.')).toBeInTheDocument()
    expect(within(panel).queryByText('Keywords found')).not.toBeInTheDocument()
    expect(within(panel).queryByText('Overall assessment')).not.toBeInTheDocument()
  })

  it('reviews the saved copy: pending edits are saved first', async () => {
    const u = await loaded()
    fireEvent.change(screen.getByLabelText('Headline'), { target: { value: 'New headline' } })
    await u.click(screen.getByRole('button', { name: 'Review my resume' }))
    await u.click(within(await screen.findByRole('dialog', { name: 'Review my resume' })).getByRole('button', { name: 'Review now' }))
    await waitFor(() => expect(svc.review).toHaveBeenCalled())
    expect(saveCalls().at(-1).personal.headline).toBe('New headline')
    expect(svc.save.mock.invocationCallOrder[0]).toBeLessThan(svc.review.mock.invocationCallOrder[0])
  })

  it('with a job picked, sends its id and shows keyword chips and the AI summary', async () => {
    svc.review.mockResolvedValue({ score: 88, grade: 'STRONG', checks: [], keywords: { found: ['Java'], missing: ['Kubernetes'] }, tips: [], mode: 'AI', aiSummary: 'A solid fresher resume with clear projects.' })
    const u = await loaded()
    await u.click(screen.getByRole('button', { name: 'Review my resume' }))
    const panel = await screen.findByRole('dialog', { name: 'Review my resume' })
    await within(panel).findByRole('option', { name: 'Backend Engineer - Acme' })
    await u.selectOptions(within(panel).getByLabelText('Target a job (optional)'), 'Backend Engineer - Acme')
    await u.click(within(panel).getByRole('button', { name: 'Review now' }))
    expect(await within(panel).findByText('Strong')).toBeInTheDocument()
    expect(svc.review).toHaveBeenCalledWith('3')
    expect(within(within(panel).getByRole('list', { name: 'Keywords found' })).getByText('Java')).toBeInTheDocument()
    expect(within(within(panel).getByRole('list', { name: 'Keywords missing' })).getByText('Kubernetes')).toBeInTheDocument()
    expect(within(panel).getByText('A solid fresher resume with clear projects.')).toBeInTheDocument()
    expect(within(panel).getByText('AI review')).toBeInTheDocument()
    expect(within(panel).getByText(/checked against Backend Engineer - Acme/)).toBeInTheDocument()
  })

  it('targets Improve suggestions at the picked job', async () => {
    const u = await loaded()
    await u.click(screen.getByRole('button', { name: 'Review my resume' }))
    const panel = await screen.findByRole('dialog', { name: 'Review my resume' })
    await within(panel).findByRole('option', { name: 'Backend Engineer - Acme' })
    await u.selectOptions(within(panel).getByLabelText('Target a job (optional)'), '3')
    await u.click(within(panel).getByRole('button', { name: 'Close review' }))
    await u.click(screen.getByRole('button', { name: 'Improve summary' }))
    expect(svc.improve).toHaveBeenCalledWith(expect.objectContaining({ kind: 'summary', jobId: '3' }))
  })

  it('shows an error and a way to try again', async () => {
    svc.review.mockRejectedValueOnce(apiError(500, 'Review is down')).mockResolvedValue({ score: 50, grade: 'GOOD', checks: [], keywords: null, tips: [], mode: 'BASIC' })
    const u = await loaded()
    await u.click(screen.getByRole('button', { name: 'Review my resume' }))
    const panel = await screen.findByRole('dialog', { name: 'Review my resume' })
    await u.click(within(panel).getByRole('button', { name: 'Review now' }))
    expect(await within(panel).findByText('Review is down')).toBeInTheDocument()
    await u.click(within(panel).getByRole('button', { name: 'Review again' }))
    expect(await within(panel).findByText('Good')).toBeInTheDocument()
  })

  it('says the review is out of date after more edits', async () => {
    const u = await loaded()
    await u.click(screen.getByRole('button', { name: 'Review my resume' }))
    const panel = await screen.findByRole('dialog', { name: 'Review my resume' })
    await u.click(within(panel).getByRole('button', { name: 'Review now' }))
    await within(panel).findByText('Good')
    expect(within(panel).queryByText(/You have edited your resume/)).not.toBeInTheDocument()
    await u.click(within(panel).getByRole('button', { name: 'Close review' }))
    fireEvent.change(screen.getByLabelText('Headline'), { target: { value: 'changed' } })
    await u.click(screen.getByRole('button', { name: 'Review my resume' }))
    expect(await screen.findByText(/You have edited your resume since this review/)).toBeInTheDocument()
  })

  it('closes with Escape and returns focus to the button that opened it', async () => {
    const u = await loaded()
    const opener = screen.getByRole('button', { name: 'Review my resume' })
    await u.click(opener)
    await screen.findByRole('dialog', { name: 'Review my resume' })
    await u.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
  })
})

describe('Resume Builder: Download PDF', () => {
  it('mounts a print copy under <body>, marks the page for printing and opens the print dialog', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const u = await loaded(userEvent.setup({ advanceTimers: vi.advanceTimersByTime }))
    await u.click(screen.getByRole('button', { name: 'Download PDF' }))
    const root = document.body.querySelector(':scope > .resume-print-root')
    expect(root).not.toBeNull()
    expect(root.querySelector('.rs-sheet')).toHaveTextContent('Asha Rao')
    expect(document.body).toHaveClass('printing-resume')
    expect(document.head.querySelector('style[data-resume-print]').textContent).toContain('A4 portrait')
    await act(async () => { await vi.advanceTimersByTimeAsync(100) })
    expect(window.print).toHaveBeenCalledTimes(1)
    // when the dialog closes everything is put back
    act(() => { window.dispatchEvent(new Event('afterprint')) })
    expect(document.body.querySelector('.resume-print-root')).toBeNull()
    expect(document.body).not.toHaveClass('printing-resume')
    expect(document.head.querySelector('style[data-resume-print]')).toBeNull()
  })

  it('is disabled for an empty draft', async () => {
    svc.get.mockResolvedValue({ draft: null, saved: false })
    await loaded()
    expect(screen.getByRole('button', { name: 'Download PDF' })).toBeDisabled()
  })
})
