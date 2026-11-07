import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AssistantProvider, useAssistantPanel } from './AssistantProvider'
import AssistantLauncher from './AssistantLauncher'
import AssistantPanel from './AssistantPanel'
import AssistantHeroCard from './AssistantHeroCard'

const h = vi.hoisted(() => ({ user: null }))
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: h.user }) }))

const service = () => ({ status: vi.fn(async () => ({ mode: 'AI', dailyLimit: 100, usedToday: 0 })), chat: vi.fn(() => new Promise(() => {})) })
const mount = (ui, svc = service()) => render(<MemoryRouter><AssistantProvider service={svc}>{ui}</AssistantProvider></MemoryRouter>)

beforeEach(() => { localStorage.clear(); h.user = { id: 1, fullName: 'Asha Rao', role: 'STUDENT' } })

describe('AssistantLauncher', () => {
  it('shows a floating "Ask the assistant" button for a student', () => {
    mount(<AssistantLauncher />)
    const b = screen.getByRole('button', { name: 'Ask the assistant' })
    expect(b).toHaveAttribute('aria-haspopup', 'dialog')
    expect(b).toHaveAttribute('aria-expanded', 'false')
    expect(b.className).toMatch(/fixed/)
  })

  it.each(['RECRUITER', 'ADMIN'])('shows nothing for a %s', (role) => {
    h.user = { id: 2, fullName: 'Someone', role }
    mount(<><AssistantLauncher /><AssistantPanel /><AssistantHeroCard /></>)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows nothing when nobody is signed in, or outside the provider', () => {
    h.user = null
    mount(<AssistantLauncher />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('renders nothing without a provider at all (as on a page test)', () => {
    render(<MemoryRouter><AssistantLauncher /><AssistantHeroCard /></MemoryRouter>)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('hides itself while the panel is open and marks itself expanded', async () => {
    const u = userEvent.setup()
    mount(<><AssistantLauncher /><AssistantPanel /></>)
    await u.click(screen.getByRole('button', { name: 'Ask the assistant' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ask the assistant', hidden: true })).toHaveAttribute('aria-expanded', 'true')
  })

  it('ignores the keyboard shortcut for non-students', async () => {
    h.user = { id: 2, role: 'RECRUITER' }
    mount(<AssistantPanel />)
    await userEvent.setup().keyboard('{Control>}/{/Control}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('AssistantHeroCard', () => {
  it('has three sample questions; one opens the panel and sends it, and open() can be used with no question', async () => {
    const u = userEvent.setup()
    const svc = service()
    function Probe() { const { isOpen } = useAssistantPanel(); return <p>{isOpen ? 'open' : 'closed'}</p> }
    mount(<><AssistantHeroCard /><AssistantPanel /><Probe /></>, svc)
    expect(screen.getByRole('heading', { name: 'Ask CampusHire Assistant' })).toBeInTheDocument()
    const samples = screen.getAllByRole('button').filter((b) => /\?$|example$/.test(b.textContent))
    expect(samples).toHaveLength(3)
    expect(screen.getByText('closed')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'What is the STAR method?' }))
    expect(screen.getByText('open')).toBeInTheDocument()
    expect(svc.chat).toHaveBeenCalledTimes(1)
    expect(svc.chat.mock.calls[0][0].messages).toEqual([{ role: 'user', content: 'What is the STAR method?' }])
    expect(svc.chat.mock.calls[0][0].page).toBe('other') // the test router sits at "/"
  })

  it('"Open the assistant" opens without sending anything', async () => {
    const u = userEvent.setup()
    const svc = service()
    mount(<><AssistantHeroCard /><AssistantPanel /></>, svc)
    await u.click(screen.getByRole('button', { name: /Open the assistant/ }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(svc.chat).not.toHaveBeenCalled()
  })
})
