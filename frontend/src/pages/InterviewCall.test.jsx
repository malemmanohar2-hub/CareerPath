import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import InterviewCall, { formatElapsed } from './InterviewCall'

const h = vi.hoisted(() => ({ role: 'RECRUITER', info: null, infoError: null, signals: [], asked: [] }))

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { role: h.role, fullName: 'X', email: 'x@y.z' } }) }))
vi.mock('../services/interviewService', () => ({
  interviewService: {
    callInfo: async (id) => { h.asked.push(String(id)); if (h.infoError) throw h.infoError; return JSON.parse(JSON.stringify(h.info)) },
    signal: async (id, body) => { h.signals.push([String(id), body]) },
  },
  callStreamUrl: (id) => `/api/interviews/${id}/call/stream`,
}))

// ---------------------------------------------------------------- fakes for the browser APIs jsdom does not have
class FakeEventSource {
  constructor(url, init) { this.url = url; this.init = init; this.listeners = {}; this.closed = false; this.readyState = 1; FakeEventSource.all.push(this) }
  addEventListener(name, fn) { (this.listeners[name] ||= []).push(fn) }
  close() { this.closed = true; this.readyState = 2 }
  emit(name, data = {}) { (this.listeners[name] || []).forEach((fn) => fn({ data: JSON.stringify(data) })) }
}
FakeEventSource.all = []

class FakePC {
  constructor(config) { this.config = config; this.senders = []; this.added = []; this.closed = false; this.connectionState = 'new'; FakePC.all.push(this) }
  addTrack(track) { const sender = { track, replaceTrack: vi.fn(async (t) => { sender.track = t }) }; this.senders.push(sender); return sender }
  addTransceiver() {}
  getSenders() { return this.senders }
  async createOffer() { return { type: 'offer', sdp: 'offer-sdp' } }
  async createAnswer() { return { type: 'answer', sdp: 'answer-sdp' } }
  async setLocalDescription(d) { this.localDescription = d }
  async setRemoteDescription(d) { this.remoteDescription = d }
  async addIceCandidate(c) { this.added.push(c) }
  close() { this.closed = true }
  state(s) { this.connectionState = s; this.onconnectionstatechange?.() }
}
FakePC.all = []

const track = (kind) => ({ kind, enabled: true, stop: vi.fn(), onended: null })
const fakeStream = (kinds) => {
  const tracks = kinds.map(track)
  return {
    tracks,
    getTracks: () => [...tracks],
    getVideoTracks: () => tracks.filter((t) => t.kind === 'video'),
    getAudioTracks: () => tracks.filter((t) => t.kind === 'audio'),
    addTrack: (t) => { if (!tracks.includes(t)) tracks.push(t) },
    removeTrack: (t) => { const i = tracks.indexOf(t); if (i >= 0) tracks.splice(i, 1) },
  }
}
const streams = []
const denied = () => Object.assign(new Error('denied'), { name: 'NotAllowedError' })
const devices = (over = {}) => ({
  getUserMedia: vi.fn(async (c) => { const s = fakeStream(c.video ? ['audio', 'video'] : ['audio']); streams.push(s); return s }),
  getDisplayMedia: vi.fn(async () => { const s = fakeStream(['video']); streams.push(s); return s }),
  ...over,
})
const setDevices = (d) => Object.defineProperty(globalThis.navigator, 'mediaDevices', { value: d, configurable: true })

const info = (over = {}) => ({
  interviewId: 7, title: 'Technical interview - Backend Engineer', mode: 'ONLINE', status: 'SCHEDULED', scheduledStart: '2030-01-01T10:00:00Z', scheduledEnd: '2030-01-01T11:00:00Z',
  me: 'RECRUITER', myName: 'Meghna Rao', peerName: 'Ananya Iyer', iceServers: [{ urls: ['stun:stun.example.org:3478'] }], ...over,
})
const apiError = (status, message) => Object.assign(new Error('x'), { response: { status, data: { message } } })

const renderCall = () => render(
  <MemoryRouter initialEntries={['/call/7']}>
    <Routes>
      <Route path="/call/:id" element={<InterviewCall />} />
      <Route path="/recruiter/interviews" element={<div>recruiter interviews page</div>} />
      <Route path="/student/interviews" element={<div>student interviews page</div>} />
      <Route path="/admin/interviews" element={<div>admin interviews page</div>} />
    </Routes>
  </MemoryRouter>,
)
const emit = (name, data) => act(async () => { FakeEventSource.all.at(-1).emit(name, data) })
const join = async (user) => { await user.click(await screen.findByRole('button', { name: 'Join call' })); await waitFor(() => expect(FakeEventSource.all).toHaveLength(1)) }

describe('InterviewCall', () => {
  beforeEach(() => {
    h.role = 'RECRUITER'; h.info = info(); h.infoError = null; h.signals.length = 0; h.asked.length = 0
    FakeEventSource.all = []; FakePC.all = []; streams.length = 0
    globalThis.EventSource = FakeEventSource
    globalThis.RTCPeerConnection = FakePC
    setDevices(devices())
  })
  afterEach(() => { delete globalThis.EventSource; delete globalThis.RTCPeerConnection; setDevices(undefined) })

  describe('before the lobby', () => {
    it('shows a friendly not-found page for a 404, with the way back', async () => {
      h.infoError = apiError(404, 'Not found')
      renderCall()
      expect(await screen.findByRole('heading', { name: 'We could not find this call' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /Back to interviews/ })).toHaveAttribute('href', '/recruiter/interviews')
      expect(FakeEventSource.all).toHaveLength(0)
    })

    it('shows the server\'s reason for a 409 (cancelled, completed, not online) with a link back', async () => {
      h.role = 'STUDENT'
      h.infoError = apiError(409, 'This interview has been cancelled.')
      renderCall()
      expect(await screen.findByRole('heading', { name: 'This call cannot be joined' })).toBeInTheDocument()
      expect(screen.getByText('This interview has been cancelled.')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /Back to interviews/ })).toHaveAttribute('href', '/student/interviews')
    })

    it('offers to try again after any other failure', async () => {
      const user = userEvent.setup()
      h.infoError = apiError(500, 'The server had a problem.')
      renderCall()
      expect(await screen.findByText('The server had a problem.')).toBeInTheDocument()
      h.infoError = null
      await user.click(screen.getByRole('button', { name: 'Try again' }))
      expect(await screen.findByRole('button', { name: 'Join call' })).toBeInTheDocument()
      expect(h.asked).toEqual(['7', '7'])
    })

    it('sends an admin back to the admin interviews page', async () => {
      h.role = 'ADMIN'
      h.infoError = apiError(404, 'Not found')
      renderCall()
      expect(await screen.findByRole('link', { name: /Back to interviews/ })).toHaveAttribute('href', '/admin/interviews')
    })
  })

  describe('the lobby', () => {
    it('shows who you are meeting and a preview, and asks for the camera and microphone', async () => {
      renderCall()
      expect(await screen.findByRole('heading', { name: 'Technical interview - Backend Engineer' })).toBeInTheDocument()
      expect(screen.getByText(/Meghna Rao/)).toBeInTheDocument()
      expect(screen.getByText(/Ananya Iyer will join/)).toBeInTheDocument()
      const preview = screen.getByRole('region', { name: 'Camera preview' })
      expect(within(preview).getByLabelText('You')).toBeInTheDocument()
      expect(await screen.findByRole('button', { name: 'Join call' })).toBeEnabled()
      expect(globalThis.navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(1)
      expect(FakeEventSource.all).toHaveLength(0) // nothing is joined yet
    })

    it('has microphone and camera toggles that say their state and really switch the tracks', async () => {
      const user = userEvent.setup()
      renderCall()
      await screen.findByRole('button', { name: 'Join call' })
      const mic = screen.getByRole('button', { name: 'Microphone' })
      const cam = screen.getByRole('button', { name: 'Camera' })
      expect(mic).toHaveAttribute('aria-pressed', 'true')
      expect(cam).toHaveAttribute('aria-pressed', 'true')
      await user.click(mic)
      await user.click(cam)
      expect(mic).toHaveAttribute('aria-pressed', 'false')
      expect(cam).toHaveAttribute('aria-pressed', 'false')
      const [audio, video] = streams[0].tracks
      expect(audio.enabled).toBe(false)
      expect(video.enabled).toBe(false)
      expect(screen.getByText('Camera is off')).toBeInTheDocument()
      await user.click(mic)
      expect(audio.enabled).toBe(true)
    })

    it('explains blocked permissions and offers audio only, without devices and try again; it never crashes', async () => {
      const user = userEvent.setup()
      const md = devices({ getUserMedia: vi.fn().mockRejectedValue(denied()) })
      setDevices(md)
      renderCall()
      expect(await screen.findByText('Camera and microphone are blocked')).toBeInTheDocument()
      expect(screen.getByText(/you will still see and hear Ananya Iyer/)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Join call' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Join with audio only' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Join without devices' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Microphone' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Camera' })).toBeDisabled()

      // audio only works once the person allows the microphone
      md.getUserMedia.mockImplementation(async (c) => { const s = fakeStream(c.video ? ['audio', 'video'] : ['audio']); streams.push(s); return s })
      await user.click(screen.getByRole('button', { name: 'Join with audio only' }))
      expect(md.getUserMedia).toHaveBeenLastCalledWith({ audio: true, video: false })
      expect(await screen.findByRole('button', { name: 'Join call' })).toBeEnabled()
      expect(screen.getByRole('button', { name: 'Camera' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Microphone' })).toBeEnabled()
    })

    it('joins without devices straight from the blocked state', async () => {
      const user = userEvent.setup()
      setDevices(devices({ getUserMedia: vi.fn().mockRejectedValue(denied()) }))
      renderCall()
      await user.click(await screen.findByRole('button', { name: 'Join without devices' }))
      await waitFor(() => expect(FakeEventSource.all).toHaveLength(1))
      expect(await screen.findByRole('button', { name: 'Hang up' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Microphone' })).toBeDisabled()
    })

    it('falls back to audio only on its own when there is no camera, and says so', async () => {
      const notFound = Object.assign(new Error('x'), { name: 'NotFoundError' })
      const getUserMedia = vi.fn().mockRejectedValueOnce(notFound).mockImplementation(async () => fakeStream(['audio']))
      setDevices(devices({ getUserMedia }))
      renderCall()
      expect(await screen.findByText('No camera found')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Join call' })).toBeEnabled()
      expect(screen.getByRole('button', { name: 'Camera' })).toBeDisabled()
    })

    it('still lets you join when the browser has no camera API at all', async () => {
      setDevices(undefined)
      renderCall()
      expect(await screen.findByText('This browser cannot use a camera here')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Join call' })).toBeEnabled()
    })

    it('says so, and offers no Join button, when the browser cannot make calls', async () => {
      delete globalThis.RTCPeerConnection
      renderCall()
      expect(await screen.findByText('This browser cannot make video calls')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Join call' })).not.toBeInTheDocument()
    })
  })

  describe('in the call (recruiter)', () => {
    it('opens the stream first, waits for ready and for the student, then offers with the server\'s ICE servers', async () => {
      const user = userEvent.setup()
      renderCall()
      await join(user)
      const es = FakeEventSource.all[0]
      expect(es.url).toBe('/api/interviews/7/call/stream')
      expect(es.init).toEqual({ withCredentials: true })
      expect(FakePC.all).toHaveLength(0) // nothing before ready
      expect(screen.getByText('Connecting…')).toBeInTheDocument()

      await emit('ready', { me: 'RECRUITER', peerPresent: false })
      expect(screen.getByText('Waiting for Ananya Iyer…')).toBeInTheDocument()
      expect(FakePC.all).toHaveLength(0)

      await emit('peer', { present: true })
      await waitFor(() => expect(h.signals).toHaveLength(1))
      expect(h.signals[0]).toEqual(['7', { type: 'offer', payload: { type: 'offer', sdp: 'offer-sdp' } }])
      expect(FakePC.all[0].config).toEqual({ iceServers: [{ urls: ['stun:stun.example.org:3478'] }] })
      expect(FakePC.all[0].senders.map((s) => s.track.kind)).toEqual(['audio', 'video'])
      expect(screen.getByText('Connecting…')).toBeInTheDocument()

      await emit('signal', { type: 'answer', payload: { type: 'answer', sdp: 'their-answer' } })
      await emit('signal', { type: 'candidate', payload: { candidate: 'c1' } })
      await waitFor(() => expect(FakePC.all[0].added).toEqual([{ candidate: 'c1' }]))
      act(() => FakePC.all[0].state('connected'))
      expect(screen.getByText('Connected')).toBeInTheDocument()
      act(() => FakePC.all[0].state('disconnected'))
      expect(screen.getByText('Reconnecting…')).toBeInTheDocument()
    })

    it('shows a "peer left" state and offers again when the student returns', async () => {
      const user = userEvent.setup()
      renderCall()
      await join(user)
      await emit('ready', { peerPresent: true })
      await waitFor(() => expect(h.signals).toHaveLength(1))
      act(() => FakePC.all[0].state('connected'))
      await emit('peer', { present: false })
      expect(screen.getByText(/left the call/)).toBeInTheDocument()
      expect(screen.getByText('Waiting for Ananya Iyer…')).toBeInTheDocument()
      expect(FakePC.all[0].closed).toBe(true)
      await emit('peer', { present: true })
      await waitFor(() => expect(h.signals).toHaveLength(2))
      expect(FakePC.all).toHaveLength(2)
      expect(screen.queryByText(/left the call/)).not.toBeInTheDocument()
    })

    it('shows a timer and a local picture in picture', async () => {
      const user = userEvent.setup()
      renderCall()
      await join(user)
      expect(screen.getByLabelText('Time in the call')).toHaveTextContent('00:00')
      const people = screen.getByRole('region', { name: 'Participants' })
      expect(within(people).getByLabelText('You')).toBeInTheDocument()
      expect(within(people).getByLabelText('Ananya Iyer')).toBeInTheDocument()
    })

    it('mutes and turns the camera off during the call, with the state on the buttons', async () => {
      const user = userEvent.setup()
      renderCall()
      await join(user)
      const mic = screen.getByRole('button', { name: 'Microphone' })
      await user.click(mic)
      expect(mic).toHaveAttribute('aria-pressed', 'false')
      expect(streams[0].tracks[0].enabled).toBe(false)
      expect(within(screen.getByRole('region', { name: 'Participants' })).getByLabelText('Microphone off')).toBeInTheDocument()
    })

    it('shares the screen in place of the camera and goes back when stopped', async () => {
      const user = userEvent.setup()
      renderCall()
      await join(user)
      await emit('ready', { peerPresent: true })
      await waitFor(() => expect(h.signals).toHaveLength(1))
      const share = screen.getByRole('button', { name: 'Share screen' })
      expect(share).toHaveAttribute('aria-pressed', 'false')
      await user.click(share)
      expect(globalThis.navigator.mediaDevices.getDisplayMedia).toHaveBeenCalledWith({ video: true })
      await waitFor(() => expect(share).toHaveAttribute('aria-pressed', 'true'))
      const videoSender = FakePC.all[0].senders.find((s) => s.track.kind === 'video')
      expect(videoSender.replaceTrack).toHaveBeenCalledTimes(1)
      const screenTrack = streams.at(-1).tracks[0]
      await user.click(share)
      await waitFor(() => expect(share).toHaveAttribute('aria-pressed', 'false'))
      expect(screenTrack.stop).toHaveBeenCalled()
      expect(videoSender.replaceTrack).toHaveBeenCalledTimes(2)
      expect(videoSender.track).toBe(streams[0].tracks.find((t) => t.kind === 'video'))
    })

    it('has the share button disabled when the browser cannot share a screen', async () => {
      const user = userEvent.setup()
      setDevices(devices({ getDisplayMedia: undefined }))
      renderCall()
      await join(user)
      expect(screen.getByRole('button', { name: 'Share screen' })).toBeDisabled()
    })

    it('hangs up: releases everything and goes to the role\'s interviews page', async () => {
      const user = userEvent.setup()
      renderCall()
      await join(user)
      await emit('ready', { peerPresent: true })
      await waitFor(() => expect(h.signals).toHaveLength(1))
      await user.click(screen.getByRole('button', { name: 'Hang up' }))
      expect(await screen.findByText('recruiter interviews page')).toBeInTheDocument()
      expect(FakeEventSource.all[0].closed).toBe(true)
      expect(FakePC.all[0].closed).toBe(true)
      expect(streams[0].tracks.every((t) => t.stop.mock.calls.length > 0)).toBe(true)
    })

    it('stops when the same person joins from another tab, and says so', async () => {
      const user = userEvent.setup()
      renderCall()
      await join(user)
      await emit('ready', { peerPresent: true })
      await waitFor(() => expect(h.signals).toHaveLength(1))
      await emit('replaced', {})
      expect(await screen.findByRole('heading', { name: 'You joined from another tab' })).toBeInTheDocument()
      expect(FakeEventSource.all[0].closed).toBe(true)
      expect(FakePC.all[0].closed).toBe(true)
      expect(streams[0].tracks.every((t) => t.stop.mock.calls.length > 0)).toBe(true)
      expect(screen.getByRole('link', { name: /Back to interviews/ })).toHaveAttribute('href', '/recruiter/interviews')
    })

    it('releases the stream, the connection and the devices when the page is closed', async () => {
      const user = userEvent.setup()
      const { unmount } = renderCall()
      await join(user)
      await emit('ready', { peerPresent: true })
      await waitFor(() => expect(h.signals).toHaveLength(1))
      unmount()
      expect(FakeEventSource.all[0].closed).toBe(true)
      expect(FakePC.all[0].closed).toBe(true)
      expect(streams[0].tracks.every((t) => t.stop.mock.calls.length > 0)).toBe(true)
    })

    it('offers a manual rejoin when the signalling stream is closed for good, and opens a new one', async () => {
      const user = userEvent.setup()
      renderCall()
      await join(user)
      await emit('ready', { peerPresent: false })
      await act(async () => { const es = FakeEventSource.all[0]; es.readyState = 2; es.onerror() })
      expect(await screen.findByText('Lost the connection to the call server')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Rejoin the call' }))
      await waitFor(() => expect(FakeEventSource.all).toHaveLength(2))
      expect(FakeEventSource.all[0].closed).toBe(true)
      expect(await screen.findByRole('button', { name: 'Hang up' })).toBeInTheDocument()
    })
  })

  describe('in the call (student)', () => {
    beforeEach(() => { h.role = 'STUDENT'; h.info = info({ me: 'STUDENT', myName: 'Ananya Iyer', peerName: 'Meghna Rao' }) })

    it('never offers; it answers the recruiter\'s offer and returns to its own interviews page on hang up', async () => {
      const user = userEvent.setup()
      renderCall()
      await join(user)
      await emit('ready', { me: 'STUDENT', peerPresent: true })
      expect(FakePC.all).toHaveLength(0)
      expect(h.signals).toEqual([])
      expect(screen.getByText('Connecting…')).toBeInTheDocument()

      await emit('signal', { type: 'offer', payload: { type: 'offer', sdp: 'their-offer' } })
      await waitFor(() => expect(h.signals).toHaveLength(1))
      expect(h.signals[0]).toEqual(['7', { type: 'answer', payload: { type: 'answer', sdp: 'answer-sdp' } }])
      expect(FakePC.all[0].remoteDescription).toEqual({ type: 'offer', sdp: 'their-offer' })

      await user.click(screen.getByRole('button', { name: 'Hang up' }))
      expect(await screen.findByText('student interviews page')).toBeInTheDocument()
    })

    it('waits for the recruiter when they are not there yet', async () => {
      const user = userEvent.setup()
      renderCall()
      await join(user)
      await emit('ready', { peerPresent: false })
      expect(screen.getByText('Waiting for Meghna Rao…')).toBeInTheDocument()
      await emit('peer', { present: true })
      expect(FakePC.all).toHaveLength(0)
      expect(h.signals).toEqual([])
    })
  })
})

describe('formatElapsed', () => {
  it('shows minutes and seconds, and hours once there are some', () => {
    expect(formatElapsed(0)).toBe('00:00')
    expect(formatElapsed(65.9)).toBe('01:05')
    expect(formatElapsed(3725)).toBe('1:02:05')
    expect(formatElapsed(-4)).toBe('00:00')
  })
})
