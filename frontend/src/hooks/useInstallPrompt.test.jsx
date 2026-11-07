import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import useInstallPrompt, { resetInstallCapture, startInstallCapture } from './useInstallPrompt'

const promptEvent = (outcome = 'accepted') => {
  const e = new Event('beforeinstallprompt', { cancelable: true })
  e.prompt = vi.fn().mockResolvedValue(undefined)
  e.userChoice = Promise.resolve({ outcome })
  return e
}

beforeEach(() => resetInstallCapture())
afterEach(() => { resetInstallCapture(); vi.restoreAllMocks() })

describe('useInstallPrompt', () => {
  it('is not installable until the browser offers it', () => {
    const { result } = renderHook(() => useInstallPrompt())
    expect(result.current.canInstall).toBe(false)
    expect(result.current.installed).toBe(false)
  })

  it('captures beforeinstallprompt, holds back the browser banner, and becomes installable', () => {
    const { result } = renderHook(() => useInstallPrompt())
    const e = promptEvent()
    act(() => { window.dispatchEvent(e) })
    expect(e.defaultPrevented).toBe(true)
    expect(result.current.canInstall).toBe(true)
  })

  it('remembers an event that fired before the component mounted (captured at app start)', () => {
    startInstallCapture()
    act(() => { window.dispatchEvent(promptEvent()) })
    const { result } = renderHook(() => useInstallPrompt())
    expect(result.current.canInstall).toBe(true)
  })

  it('install() shows the prompt once and reports the choice', async () => {
    const { result } = renderHook(() => useInstallPrompt())
    const e = promptEvent('accepted')
    act(() => { window.dispatchEvent(e) })
    let outcome
    await act(async () => { outcome = await result.current.install() })
    expect(e.prompt).toHaveBeenCalledTimes(1)
    expect(outcome).toBe('accepted')
    expect(result.current.canInstall).toBe(false) // a prompt event can only be used once
    await act(async () => { outcome = await result.current.install() })
    expect(outcome).toBe('unavailable')
    expect(e.prompt).toHaveBeenCalledTimes(1)
  })

  it('reports a dismissed prompt', async () => {
    const { result } = renderHook(() => useInstallPrompt())
    act(() => { window.dispatchEvent(promptEvent('dismissed')) })
    let outcome
    await act(async () => { outcome = await result.current.install() })
    expect(outcome).toBe('dismissed')
  })

  it('install() without an offer does nothing', async () => {
    const { result } = renderHook(() => useInstallPrompt())
    let outcome
    await act(async () => { outcome = await result.current.install() })
    expect(outcome).toBe('unavailable')
  })

  it('goes back to not installable, and installed, on appinstalled', () => {
    const { result } = renderHook(() => useInstallPrompt())
    act(() => { window.dispatchEvent(promptEvent()) })
    expect(result.current.canInstall).toBe(true)
    act(() => { window.dispatchEvent(new Event('appinstalled')) })
    expect(result.current.canInstall).toBe(false)
    expect(result.current.installed).toBe(true)
  })

  it('offers nothing when already running as an installed app', () => {
    const original = window.matchMedia
    window.matchMedia = vi.fn().mockReturnValue({ matches: true })
    try {
      const { result } = renderHook(() => useInstallPrompt())
      expect(result.current.installed).toBe(true)
      act(() => { window.dispatchEvent(promptEvent()) })
      expect(result.current.canInstall).toBe(false)
    } finally {
      window.matchMedia = original
    }
  })

  it('shares one listener however often it is started', () => {
    const add = vi.spyOn(window, 'addEventListener')
    startInstallCapture()
    startInstallCapture()
    renderHook(() => useInstallPrompt())
    expect(add.mock.calls.filter(([t]) => t === 'beforeinstallprompt')).toHaveLength(1)
  })
})
