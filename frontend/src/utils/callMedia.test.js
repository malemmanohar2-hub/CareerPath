import { afterEach, describe, expect, it, vi } from 'vitest'
import { acquireMedia, canUseDevices, classifyMediaError, mediaProblemText, stopStream } from './callMedia'

const track = (kind) => ({ kind, stop: vi.fn() })
const stream = (kinds) => { const tracks = kinds.map(track); return { getTracks: () => tracks, getVideoTracks: () => tracks.filter((t) => t.kind === 'video'), getAudioTracks: () => tracks.filter((t) => t.kind === 'audio') } }
const err = (name) => Object.assign(new Error(name), { name })
const setDevices = (mediaDevices) => Object.defineProperty(globalThis.navigator, 'mediaDevices', { value: mediaDevices, configurable: true })

afterEach(() => { setDevices(undefined) })

describe('classifyMediaError', () => {
  it('sorts browser errors into denied, no-device, busy and unknown', () => {
    expect(classifyMediaError(err('NotAllowedError'))).toBe('denied')
    expect(classifyMediaError(err('SecurityError'))).toBe('denied')
    expect(classifyMediaError(err('NotFoundError'))).toBe('no-device')
    expect(classifyMediaError(err('OverconstrainedError'))).toBe('no-device')
    expect(classifyMediaError(err('NotReadableError'))).toBe('busy')
    expect(classifyMediaError(err('Weird'))).toBe('unknown')
    expect(classifyMediaError(null)).toBe('unknown')
  })
})

describe('acquireMedia', () => {
  it('reports an unsupported browser instead of throwing', async () => {
    setDevices(undefined)
    expect(canUseDevices()).toBe(false)
    expect(await acquireMedia()).toEqual({ stream: null, hasVideo: false, hasAudio: false, problem: 'unsupported' })
  })

  it('returns the camera and microphone when both are granted', async () => {
    const s = stream(['audio', 'video'])
    setDevices({ getUserMedia: vi.fn().mockResolvedValue(s) })
    expect(await acquireMedia()).toEqual({ stream: s, hasVideo: true, hasAudio: true, problem: null })
  })

  it('reports denied, without trying again by itself', async () => {
    const getUserMedia = vi.fn().mockRejectedValue(err('NotAllowedError'))
    setDevices({ getUserMedia })
    expect(await acquireMedia()).toMatchObject({ stream: null, problem: 'denied' })
    expect(getUserMedia).toHaveBeenCalledTimes(1)
  })

  it('falls back to audio only when there is no camera', async () => {
    const audio = stream(['audio'])
    const getUserMedia = vi.fn().mockRejectedValueOnce(err('NotFoundError')).mockResolvedValueOnce(audio)
    setDevices({ getUserMedia })
    expect(await acquireMedia()).toEqual({ stream: audio, hasVideo: false, hasAudio: true, problem: 'no-camera' })
    expect(getUserMedia.mock.calls[1][0]).toEqual({ audio: true, video: false })
  })

  it('says the camera is busy when another app holds it', async () => {
    setDevices({ getUserMedia: vi.fn().mockRejectedValueOnce(err('NotReadableError')).mockResolvedValueOnce(stream(['audio'])) })
    expect(await acquireMedia()).toMatchObject({ hasVideo: false, hasAudio: true, problem: 'camera-busy' })
  })

  it('reports no device when neither works', async () => {
    setDevices({ getUserMedia: vi.fn().mockRejectedValue(err('NotFoundError')) })
    expect(await acquireMedia()).toMatchObject({ stream: null, problem: 'no-device' })
  })

  it('reports denied when the audio-only fallback is the one that is refused', async () => {
    setDevices({ getUserMedia: vi.fn().mockRejectedValueOnce(err('NotFoundError')).mockRejectedValueOnce(err('NotAllowedError')) })
    expect(await acquireMedia()).toMatchObject({ stream: null, problem: 'denied' })
  })

  it('asks only for audio when asked for audio only, and never falls back further', async () => {
    const getUserMedia = vi.fn().mockRejectedValue(err('NotFoundError'))
    setDevices({ getUserMedia })
    expect(await acquireMedia({ video: false, audio: true })).toMatchObject({ stream: null, problem: 'no-device' })
    expect(getUserMedia).toHaveBeenCalledTimes(1)
    expect(getUserMedia.mock.calls[0][0]).toEqual({ audio: true, video: false })
  })

  it('does nothing when asked for nothing', async () => {
    const getUserMedia = vi.fn()
    setDevices({ getUserMedia })
    expect(await acquireMedia({ video: false, audio: false })).toMatchObject({ stream: null, problem: null })
    expect(getUserMedia).not.toHaveBeenCalled()
  })
})

describe('stopStream / mediaProblemText', () => {
  it('stops every track, and copes with nothing', () => {
    const s = stream(['audio', 'video'])
    stopStream(s)
    expect(s.getTracks().every((t) => t.stop.mock.calls.length === 1)).toBe(true)
    expect(() => stopStream(null)).not.toThrow()
  })

  it('has an explanation for every problem and none for no problem', () => {
    for (const p of ['denied', 'no-camera', 'camera-busy', 'no-device', 'unsupported', 'unknown']) expect(mediaProblemText(p, 'Ananya').title).toBeTruthy()
    expect(mediaProblemText('denied', 'Ananya').text).toContain('Ananya')
    expect(mediaProblemText(null)).toBeNull()
  })
})
