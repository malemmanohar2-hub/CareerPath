import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AssistantProvider } from './AssistantProvider'
import AssistantLauncher from './AssistantLauncher'
import AssistantPanel, { BASIC_NOTE } from './AssistantPanel'
import { historyKey } from '../../utils/assistant'

const h = vi.hoisted(() => ({ user: { id: 7, fullName: 'Asha Rao', role: 'STUDENT' } }))
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: h.user }) }))

function fakeService(status = { mode: 'AI', model: 'm', dailyLimit: 100, usedToday: 4 }) {
  const calls = []
  return {
    calls,
    last: () => calls[calls.length - 1],
    status: vi.fn(async () => status),
    chat: vi.fn((payload, handlers) => new Promise((resolve) => { calls.push({ payload, h: handlers, finish: resolve }) })),
  }
}

function setup({ service = fakeService(), path = '/student' } = {}) {
  const u = userEvent.setup()
  render(
    <MemoryRouter initialEntries={[path]}>
      <AssistantProvider service={service}>
        <button>Elsewhere</button>
        <AssistantLauncher />
        <AssistantPanel />
      </AssistantProvider>
    </MemoryRouter>,
  )
  return { u, service }
}
const openPanel = async (u) => { await u.click(screen.getByRole('button', { name: 'Ask the assistant' })); return screen.findByRole('dialog', { name: 'CampusHire Assistant' }) }
const answer = async (service, text, extra = {}) => {
  await act(async () => {
    const c = service.last()
    c.h.onMeta?.({ mode: 'AI' })
    c.h.onDelta(text)
    c.h.onDone({ stopReason: 'end_turn', mode: 'AI', ...extra })
    c.finish()
  })
}

beforeEach(() => {
  localStorage.clear()
  h.user = { id: 7, fullName: 'Asha Rao', role: 'STUDENT' }
})

describe('AssistantPanel', () => {
  it('is closed until the launcher is used, then shows a labelled dialog with the right header', async () => {
    const { u } = setup()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const dialog = await openPanel(u)
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(within(dialog).getByRole('heading', { name: 'CampusHire Assistant' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: /New chat/ })).toBeDisabled() // nothing to clear yet
    expect(within(dialog).getByRole('button', { name: 'Close assistant' })).toBeInTheDocument()
    expect(within(dialog).getByText('AI can make mistakes. Check important facts.')).toBeInTheDocument()
    expect(within(dialog).getByText(/Hi Asha, how can I help\?/)).toBeInTheDocument()
  })

  it('moves focus into the message box on open', async () => {
    const { u } = setup()
    await openPanel(u)
    expect(screen.getByRole('textbox', { name: /Ask the assistant a question/ })).toHaveFocus()
  })

  it('shows a green "AI" badge in AI mode and the usage hint', async () => {
    const { u } = setup()
    const dialog = await openPanel(u)
    expect(await within(dialog).findByText('AI')).toBeInTheDocument()
    expect(within(dialog).queryByText('Basic mode')).not.toBeInTheDocument()
    expect(await within(dialog).findByText('4 of 100 messages used today')).toBeInTheDocument()
  })

  it('shows an amber "Basic mode" badge with the explanation line in BASIC mode', async () => {
    const { u } = setup({ service: fakeService({ mode: 'BASIC', model: null, dailyLimit: 100, usedToday: 0 }) })
    const dialog = await openPanel(u)
    const badge = await within(dialog).findByText('Basic mode')
    expect(badge.parentElement).toHaveAttribute('title', BASIC_NOTE)
    expect(within(dialog).getByText(BASIC_NOTE)).toBeInTheDocument()
    expect(within(dialog).queryByText('AI')).not.toBeInTheDocument()
  })

  it('offers suggested questions for the current page and sends the one that is clicked', async () => {
    const { u, service } = setup({ path: '/student/resume' })
    const dialog = await openPanel(u)
    const chips = within(within(dialog).getByRole('list', { name: 'Suggested questions' })).getAllByRole('button')
    expect(chips).toHaveLength(4)
    await u.click(within(dialog).getByRole('button', { name: 'How do I write a strong resume summary?' }))
    expect(service.chat).toHaveBeenCalledTimes(1)
    expect(service.last().payload).toEqual({ messages: [{ role: 'user', content: 'How do I write a strong resume summary?' }], page: 'resume', includeProfile: true })
    // the chips give way to the conversation, and focus goes back to the box
    expect(within(dialog).queryByRole('list', { name: 'Suggested questions' })).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveFocus())
  })

  it('uses the dashboard questions on the dashboard', async () => {
    const { u } = setup({ path: '/student' })
    const dialog = await openPanel(u)
    expect(within(dialog).getByRole('button', { name: 'What is the STAR method?' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Explain time complexity with an example' })).toBeInTheDocument()
  })

  it('sends with Enter, adds a line with Shift+Enter, and keeps Send disabled while the box is empty', async () => {
    const { u, service } = setup()
    const dialog = await openPanel(u)
    const box = within(dialog).getByRole('textbox')
    const send = within(dialog).getByRole('button', { name: 'Send message' })
    expect(send).toBeDisabled()
    await u.type(box, 'line one{Shift>}{Enter}{/Shift}line two')
    expect(box).toHaveValue('line one\nline two')
    expect(service.chat).not.toHaveBeenCalled()
    expect(send).toBeEnabled()
    await u.keyboard('{Enter}')
    expect(service.last().payload.messages[0].content).toBe('line one\nline two')
    expect(box).toHaveValue('')
    expect(within(dialog).getByText('line one', { exact: false })).toBeInTheDocument()
  })

  it('counts characters against the 4000 limit', async () => {
    const { u } = setup()
    const dialog = await openPanel(u)
    expect(within(dialog).getByText('0/4,000')).toBeInTheDocument()
    await u.type(within(dialog).getByRole('textbox'), 'hello')
    expect(within(dialog).getByText('5/4,000')).toBeInTheDocument()
    expect(within(dialog).getByRole('textbox')).toHaveAttribute('maxlength', '4000')
  })

  it('streams into an aria-live polite region, offers Stop, and Stop keeps the partial text', async () => {
    const { u, service } = setup()
    const dialog = await openPanel(u)
    await u.type(within(dialog).getByRole('textbox'), 'Explain recursion{Enter}')
    await act(async () => { service.last().h.onDelta('Recursion is **when a function** calls itself.') })

    const live = dialog.querySelector('[aria-live="polite"]')
    expect(live).not.toBeNull()
    expect(live).toHaveAttribute('aria-busy', 'true')
    expect(live).toHaveTextContent('Recursion is when a function calls itself.')
    expect(live.querySelector('strong')).toHaveTextContent('when a function')
    expect(within(dialog).queryByRole('button', { name: 'Send message' })).not.toBeInTheDocument()

    await u.click(within(dialog).getByRole('button', { name: /Stop/ }))
    expect(service.last().h.signal.aborted).toBe(true)
    expect(within(dialog).queryByRole('button', { name: /Stop/ })).not.toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Send message' })).toBeInTheDocument()
    expect(dialog.querySelector('[aria-live="polite"]')).toHaveTextContent('Recursion is when a function calls itself.')
    expect(dialog.querySelector('[aria-live="polite"]')).toHaveAttribute('aria-busy', 'false')
    expect(within(dialog).getByText('Stopped.')).toBeInTheDocument()
  })

  it('renders answers as Markdown: lists, a table, and code with a language label and a Copy button', async () => {
    const { u, service } = setup()
    const dialog = await openPanel(u)
    await u.type(within(dialog).getByRole('textbox'), 'binary search{Enter}')
    await answer(service, 'Steps:\n1. Find the middle\n2. Compare\n\n| Case | Time |\n|---|---|\n| Worst | O(log n) |\n\n```python\nprint("hi")\n```')
    expect(within(dialog).getAllByRole('listitem').some((li) => li.textContent === 'Find the middle')).toBe(true)
    expect(within(dialog).getByRole('table')).toBeInTheDocument()
    expect(within(dialog).getByRole('columnheader', { name: 'Case' })).toBeInTheDocument()
    expect(within(dialog).getByText('python')).toBeInTheDocument()
    expect(within(dialog).getByText('print("hi")')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Copy python code' })).toBeInTheDocument()
  })

  it('copies a code block', async () => {
    const { u, service } = setup() // user-event provides a working clipboard
    const dialog = await openPanel(u)
    await u.type(within(dialog).getByRole('textbox'), 'code{Enter}')
    await answer(service, '```js\nconst a = 1\n```')
    await u.click(within(dialog).getByRole('button', { name: 'Copy js code' }))
    expect(await navigator.clipboard.readText()).toBe('const a = 1')
    expect(await within(dialog).findByText('Copied')).toBeInTheDocument()
  })

  it('never turns HTML in an answer into elements, and drops javascript: links', async () => {
    const { u, service } = setup()
    const dialog = await openPanel(u)
    await u.type(within(dialog).getByRole('textbox'), 'hack{Enter}')
    await answer(service, '<script>window.__pwned = 1</script> <img src=x onerror="window.__pwned = 2">\n\n[click](javascript:window.__pwned=3) and [ok](https://example.com/a)')
    expect(dialog.querySelector('script, img')).toBeNull()
    expect(dialog).toHaveTextContent('<script>window.__pwned = 1</script>')
    const links = within(dialog).getAllByRole('link')
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAttribute('href', 'https://example.com/a')
    expect(links[0]).toHaveAttribute('rel', expect.stringContaining('noopener'))
    expect(links[0]).toHaveAttribute('target', '_blank')
    expect(window.__pwned).toBeUndefined()
  })

  it('shows an error bubble with Retry for the last message, and Retry asks again', async () => {
    const { u, service } = setup()
    const dialog = await openPanel(u)
    await u.type(within(dialog).getByRole('textbox'), 'hello{Enter}')
    await act(async () => { service.last().h.onError('Too many messages. Try again in 20 seconds.'); service.last().finish() })
    const alert = within(dialog).getByRole('alert')
    expect(alert).toHaveTextContent('Too many messages. Try again in 20 seconds.')
    await u.click(within(alert).getByRole('button', { name: 'Retry' }))
    expect(service.chat).toHaveBeenCalledTimes(2)
    expect(service.last().payload.messages).toEqual([{ role: 'user', content: 'hello' }])
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('"New chat" empties the conversation and its stored copy', async () => {
    const { u, service } = setup()
    const dialog = await openPanel(u)
    await u.type(within(dialog).getByRole('textbox'), 'hello{Enter}')
    await answer(service, 'Hi there')
    expect(localStorage.getItem(historyKey(7))).not.toBeNull()
    await u.click(within(dialog).getByRole('button', { name: /New chat/ }))
    expect(within(dialog).queryByText('Hi there')).not.toBeInTheDocument()
    expect(within(dialog).getByRole('list', { name: 'Suggested questions' })).toBeInTheDocument()
    expect(localStorage.getItem(historyKey(7))).toBeNull()
  })

  it('has a "Use my profile" switch that is on by default, is remembered, and is sent with the question', async () => {
    const { u, service } = setup()
    const dialog = await openPanel(u)
    const sw = within(dialog).getByRole('switch', { name: 'Use my profile to personalise answers' })
    expect(sw).toBeChecked()
    await u.click(sw)
    expect(sw).not.toBeChecked()
    expect(localStorage.getItem('campushire.assistant.profile.7')).toBe('off')
    await u.type(within(dialog).getByRole('textbox'), 'hi{Enter}')
    expect(service.last().payload.includeProfile).toBe(false)
  })

  it('closes with Escape and gives focus back to the launcher', async () => {
    const { u } = setup()
    await openPanel(u)
    await u.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ask the assistant' })).toHaveFocus()
  })

  it('closes with the close button and returns focus to the element that opened it', async () => {
    const { u } = setup()
    screen.getByRole('button', { name: 'Elsewhere' }).focus()
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', ctrlKey: true, bubbles: true })) })
    const dialog = await screen.findByRole('dialog')
    await u.click(within(dialog).getByRole('button', { name: 'Close assistant' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Elsewhere' })).toHaveFocus())
  })

  it('keeps Tab inside the dialog', async () => {
    const { u } = setup()
    const dialog = await openPanel(u)
    const first = within(dialog).getByRole('button', { name: 'Close assistant' })
    first.focus()
    await u.tab({ shift: true })
    expect(dialog.contains(document.activeElement)).toBe(true)
    for (let i = 0; i < 30; i++) {
      await u.tab()
      expect(dialog.contains(document.activeElement), `tab ${i}`).toBe(true)
    }
  })

  it('toggles with Ctrl+/ and Alt+A', async () => {
    setup()
    const press = (init) => act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })) })
    await press({ key: '/', ctrlKey: true })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await press({ key: '/', ctrlKey: true })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await press({ key: 'a', code: 'KeyA', altKey: true })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await press({ key: 'a', code: 'KeyA' }) // a plain "a" does nothing
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('restores a saved conversation when it is opened', async () => {
    localStorage.setItem(historyKey(7), JSON.stringify({ v: 1, messages: [{ id: 'a', role: 'user', content: 'Earlier question' }, { id: 'b', role: 'assistant', content: 'Earlier **answer**' }] }))
    const { u } = setup()
    const dialog = await openPanel(u)
    expect(within(dialog).getByText('Earlier question')).toBeInTheDocument()
    expect(within(dialog).getByText('answer').tagName).toBe('STRONG')
    expect(within(dialog).getByRole('button', { name: /New chat/ })).toBeEnabled()
  })

  it('shows a "Jump to latest" chip after the student scrolls up', async () => {
    localStorage.setItem(historyKey(7), JSON.stringify({ v: 1, messages: [{ id: 'a', role: 'user', content: 'q' }, { id: 'b', role: 'assistant', content: 'a' }] }))
    const { u } = setup()
    const dialog = await openPanel(u)
    const region = within(dialog).getByRole('region', { name: 'Conversation' })
    expect(within(dialog).queryByRole('button', { name: /Jump to latest/ })).not.toBeInTheDocument()
    Object.defineProperty(region, 'scrollHeight', { value: 1000, configurable: true })
    Object.defineProperty(region, 'clientHeight', { value: 300, configurable: true })
    region.scrollTop = 0
    await act(async () => { region.dispatchEvent(new Event('scroll', { bubbles: true })) })
    const chip = await within(dialog).findByRole('button', { name: /Jump to latest/ })
    region.scrollTo = vi.fn()
    await u.click(chip)
    expect(region.scrollTo).toHaveBeenCalled()
    await waitFor(() => expect(within(dialog).queryByRole('button', { name: /Jump to latest/ })).not.toBeInTheDocument())
  })
})
