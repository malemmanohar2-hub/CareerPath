import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ToastStack, { MAX_TOASTS, TOAST_MS } from './Toast'
import { notificationMeta } from '../utils/notifications'

const t = (id, over = {}) => ({ id, type: 'EXAM_ASSIGNED', title: `Title ${id}`, message: `Message ${id}`, link: '/student/exams', read: false, ...over })

describe('notificationMeta', () => {
  it('picks an icon family by type prefix', () => {
    expect(notificationMeta('EXAM_ASSIGNED').kind).toBe('exam')
    expect(notificationMeta('EXAM_RESULT').kind).toBe('exam')
    expect(notificationMeta('INTERVIEW_SCHEDULED').kind).toBe('interview')
    expect(notificationMeta('OFFER_MADE').kind).toBe('offer')
    expect(notificationMeta('APPLICATION_SHORTLISTED').kind).toBe('application')
    expect(notificationMeta('JOB_ALERT').kind).toBe('job')
    expect(notificationMeta('JOB_DEADLINE').kind).toBe('deadline')
    expect(notificationMeta('SOMETHING_ELSE').kind).toBe('default')
    expect(notificationMeta(undefined).kind).toBe('default')
  })
})

describe('ToastStack', () => {
  beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }) })
  afterEach(() => { vi.useRealTimers() })

  it('is a polite live region that shows title and message', () => {
    render(<ToastStack toasts={[t(1)]} onOpen={() => {}} onDismiss={() => {}} />)
    const region = screen.getByRole('status')
    expect(region).toHaveAttribute('aria-live', 'polite')
    expect(screen.getByText('Title 1')).toBeInTheDocument()
    expect(screen.getByText('Message 1')).toBeInTheDocument()
  })

  it('stacks at most four', () => {
    const toasts = Array.from({ length: MAX_TOASTS + 3 }, (_, i) => t(i + 1))
    render(<ToastStack toasts={toasts} onOpen={() => {}} onDismiss={() => {}} />)
    expect(screen.getAllByTestId('live-toast')).toHaveLength(4)
  })

  it('opens the toast on click and dismisses with the close button', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const onOpen = vi.fn()
    const onDismiss = vi.fn()
    render(<ToastStack toasts={[t(5)]} onOpen={onOpen} onDismiss={onDismiss} />)
    await user.click(screen.getByRole('button', { name: /^Title 5/ }))
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 5, link: '/student/exams' }))
    await user.click(screen.getByRole('button', { name: 'Dismiss: Title 5' }))
    expect(onDismiss).toHaveBeenCalledWith(5)
  })

  it('dismisses itself after 7 seconds', () => {
    const onDismiss = vi.fn()
    render(<ToastStack toasts={[t(9)]} onOpen={() => {}} onDismiss={onDismiss} />)
    act(() => { vi.advanceTimersByTime(TOAST_MS - 100) })
    expect(onDismiss).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(200) })
    expect(onDismiss).toHaveBeenCalledWith(9)
  })

  it('pauses the countdown while hovered', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const onDismiss = vi.fn()
    render(<ToastStack toasts={[t(3)]} onOpen={() => {}} onDismiss={onDismiss} />)
    act(() => { vi.advanceTimersByTime(5000) })
    await user.hover(screen.getByTestId('live-toast'))
    act(() => { vi.advanceTimersByTime(20000) })
    expect(onDismiss).not.toHaveBeenCalled()
    await user.unhover(screen.getByTestId('live-toast'))
    act(() => { vi.advanceTimersByTime(2100) })
    expect(onDismiss).toHaveBeenCalledWith(3)
  })
})
