import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CALL_STATUS, createNegotiator, serialiseCandidate } from './callNegotiator'

class FakePC {
  constructor() {
    FakePC.all.push(this)
    this.senders = []
    this.transceivers = []
    this.added = []
    this.remoteDescription = null
    this.localDescription = null
    this.closed = false
    this.connectionState = 'new'
  }
  addTrack(track) { const sender = { track, replaceTrack: vi.fn(async (t) => { sender.track = t }) }; this.senders.push(sender); return sender }
  addTransceiver(kind, init) { this.transceivers.push({ kind, ...init }) }
  getSenders() { return this.senders }
  async createOffer() { return { type: 'offer', sdp: `offer-${FakePC.all.indexOf(this)}` } }
  async createAnswer() { return { type: 'answer', sdp: 'answer-sdp' } }
  async setLocalDescription(d) { this.localDescription = d }
  async setRemoteDescription(d) { this.remoteDescription = d }
  async addIceCandidate(c) { if (!this.remoteDescription) throw new Error('no remote description yet'); this.added.push(c) }
  close() { this.closed = true }
  // test helpers
  emitCandidate(c) { this.onicecandidate?.({ candidate: c }) }
  setState(state) { this.connectionState = state; this.onconnectionstatechange?.() }
}
FakePC.all = []

const stream = (kinds = ['audio', 'video']) => ({ getTracks: () => kinds.map((kind) => ({ kind })) })
const tick = () => new Promise((r) => setTimeout(r, 0))

function setup(role, over = {}) {
  const sent = []
  const statuses = []
  const remote = []
  const errors = []
  const peers = []
  const n = createNegotiator({
    role,
    createPeerConnection: () => new FakePC(),
    send: async (type, payload) => { sent.push({ type, payload }) },
    onStatus: (s) => statuses.push(s),
    onRemoteStream: (s) => remote.push(s),
    onPeerPresence: (p) => peers.push(p),
    onError: (e) => errors.push(e),
    ...over,
  })
  return { n, sent, statuses, remote, errors, peers, last: () => FakePC.all.at(-1) }
}
const types = (sent) => sent.map((s) => s.type)

describe('createNegotiator', () => {
  beforeEach(() => { FakePC.all = [] })
  afterEach(() => { vi.useRealTimers() })

  describe('the recruiter', () => {
    it('creates the offer when the peer is already present at ready, with its camera and microphone', async () => {
      const t = setup('RECRUITER')
      t.n.setLocalStream(stream())
      await t.n.handleEvent('ready', { me: 'RECRUITER', peerPresent: true })
      expect(FakePC.all).toHaveLength(1)
      expect(t.last().senders.map((s) => s.track.kind)).toEqual(['audio', 'video'])
      expect(t.last().localDescription).toEqual({ type: 'offer', sdp: 'offer-0' })
      expect(t.sent).toEqual([{ type: 'offer', payload: { type: 'offer', sdp: 'offer-0' } }])
      expect(t.n.status).toBe(CALL_STATUS.CONNECTING)
    })

    it('waits when the peer is not there yet, and offers as soon as they appear', async () => {
      const t = setup('RECRUITER')
      await t.n.handleEvent('ready', { peerPresent: false })
      expect(t.n.status).toBe(CALL_STATUS.WAITING)
      expect(FakePC.all).toHaveLength(0)
      await t.n.handleEvent('peer', { present: true })
      expect(types(t.sent)).toEqual(['offer'])
      expect(t.peers).toEqual([false, true])
    })

    it('still asks to receive audio and video when it has no devices', async () => {
      const t = setup('RECRUITER')
      await t.n.handleEvent('ready', { peerPresent: true })
      expect(t.last().senders).toHaveLength(0)
      expect(t.last().transceivers).toEqual([{ kind: 'audio', direction: 'recvonly' }, { kind: 'video', direction: 'recvonly' }])
    })

    it('only asks to receive the kind it cannot send (audio-only join)', async () => {
      const t = setup('RECRUITER')
      t.n.setLocalStream(stream(['audio']))
      await t.n.handleEvent('ready', { peerPresent: true })
      expect(t.last().transceivers).toEqual([{ kind: 'video', direction: 'recvonly' }])
    })

    it('applies the answer, then the candidates that came before it', async () => {
      const t = setup('RECRUITER')
      await t.n.handleEvent('ready', { peerPresent: true })
      await t.n.handleEvent('signal', { type: 'candidate', payload: { candidate: 'c1' } })
      await t.n.handleEvent('signal', { type: 'candidate', payload: { candidate: 'c2' } })
      expect(t.last().added).toEqual([]) // queued: no remote description yet
      await t.n.handleEvent('signal', { type: 'answer', payload: { type: 'answer', sdp: 'a' } })
      expect(t.last().remoteDescription).toEqual({ type: 'answer', sdp: 'a' })
      expect(t.last().added).toEqual([{ candidate: 'c1' }, { candidate: 'c2' }])
      await t.n.handleEvent('signal', { type: 'candidate', payload: { candidate: 'c3' } })
      expect(t.last().added.at(-1)).toEqual({ candidate: 'c3' }) // later ones go straight in
    })

    it('relays its own ICE candidates, and ignores the end-of-candidates marker', async () => {
      const t = setup('RECRUITER')
      await t.n.handleEvent('ready', { peerPresent: true })
      t.last().emitCandidate({ toJSON: () => ({ candidate: 'mine', sdpMid: '0', sdpMLineIndex: 0 }) })
      t.last().emitCandidate(null)
      await tick()
      expect(t.sent.at(-1)).toEqual({ type: 'candidate', payload: { candidate: 'mine', sdpMid: '0', sdpMLineIndex: 0 } })
      expect(types(t.sent)).toEqual(['offer', 'candidate'])
    })

    it('ignores an offer, since only the student answers', async () => {
      const t = setup('RECRUITER')
      await t.n.handleEvent('ready', { peerPresent: false })
      await t.n.handleEvent('signal', { type: 'offer', payload: { type: 'offer', sdp: 'x' } })
      expect(FakePC.all).toHaveLength(0)
      expect(t.sent).toEqual([])
    })

    it('tears the connection down when the peer leaves, and offers again with a fresh connection when they return', async () => {
      const t = setup('RECRUITER')
      t.n.setLocalStream(stream())
      await t.n.handleEvent('ready', { peerPresent: true })
      const first = t.last()
      first.ontrack({ streams: ['remote-1'] })
      await t.n.handleEvent('peer', { present: false })
      expect(first.closed).toBe(true)
      expect(t.n.status).toBe(CALL_STATUS.WAITING)
      expect(t.remote).toEqual(['remote-1', null]) // the picture is cleared
      await t.n.handleEvent('peer', { present: true })
      expect(FakePC.all).toHaveLength(2)
      expect(t.last()).not.toBe(first)
      expect(types(t.sent)).toEqual(['offer', 'offer'])
      expect(t.sent[1].payload.sdp).toBe('offer-1')
    })

    it('offers again whenever a peer { present: true } arrives, even if a connection exists (the peer reopened the page)', async () => {
      const t = setup('RECRUITER')
      await t.n.handleEvent('ready', { peerPresent: true })
      t.last().setState('connected')
      await t.n.handleEvent('peer', { present: true })
      expect(FakePC.all).toHaveLength(2)
      expect(FakePC.all[0].closed).toBe(true)
    })

    it('does not disturb a working call when the stream reconnects and says ready again', async () => {
      const t = setup('RECRUITER')
      await t.n.handleEvent('ready', { peerPresent: true })
      t.last().setState('connected')
      t.n.signalLost()
      expect(t.n.status).toBe(CALL_STATUS.CONNECTED) // media is peer to peer, so it keeps going
      await t.n.handleEvent('ready', { peerPresent: true })
      expect(FakePC.all).toHaveLength(1)
      expect(t.n.status).toBe(CALL_STATUS.CONNECTED)
    })

    it('goes through connected, reconnecting and back; and re-offers when the connection fails', async () => {
      const t = setup('RECRUITER')
      await t.n.handleEvent('ready', { peerPresent: true })
      const pc = t.last()
      pc.setState('connected')
      expect(t.n.status).toBe(CALL_STATUS.CONNECTED)
      pc.setState('disconnected')
      expect(t.n.status).toBe(CALL_STATUS.RECONNECTING)
      pc.setState('connected')
      expect(t.n.status).toBe(CALL_STATUS.CONNECTED)
      pc.setState('failed')
      await tick()
      expect(t.n.status).toBe(CALL_STATUS.CONNECTING)
      expect(FakePC.all).toHaveLength(2)
      expect(pc.closed).toBe(true)
    })

    it('falls back to iceConnectionState where connectionState does not exist', async () => {
      const t = setup('RECRUITER')
      await t.n.handleEvent('ready', { peerPresent: true })
      const pc = t.last()
      delete pc.connectionState
      pc.iceConnectionState = 'completed'
      pc.oniceconnectionstatechange()
      expect(t.n.status).toBe(CALL_STATUS.CONNECTED)
    })

    it('offers again when nobody answers in time, a limited number of times', async () => {
      vi.useFakeTimers()
      const t = setup('RECRUITER', { retryMs: 1000, maxOfferAttempts: 2 })
      await t.n.handleEvent('ready', { peerPresent: true })
      await vi.advanceTimersByTimeAsync(0)
      expect(FakePC.all).toHaveLength(1)
      await vi.advanceTimersByTimeAsync(1000)
      expect(FakePC.all).toHaveLength(2)
      await vi.advanceTimersByTimeAsync(1000)
      expect(FakePC.all).toHaveLength(2) // two attempts is the limit
      expect(t.errors.map((e) => e.message)).toContain('The other person did not answer.')
    })

    it('does not offer again once connected', async () => {
      vi.useFakeTimers()
      const t = setup('RECRUITER', { retryMs: 1000 })
      await t.n.handleEvent('ready', { peerPresent: true })
      await vi.advanceTimersByTimeAsync(0)
      t.last().setState('connected')
      await vi.advanceTimersByTimeAsync(5000)
      expect(FakePC.all).toHaveLength(1)
    })

    it('does nothing for peer or signal events that arrive before ready', async () => {
      const t = setup('RECRUITER')
      await t.n.handleEvent('peer', { present: true })
      await t.n.handleEvent('signal', { type: 'answer', payload: { type: 'answer', sdp: 'a' } })
      expect(FakePC.all).toHaveLength(0)
      expect(t.sent).toEqual([])
      expect(t.n.status).toBe(CALL_STATUS.CONNECTING)
    })

    it('reports a signalling failure instead of throwing', async () => {
      const t = setup('RECRUITER', { send: async () => { throw new Error('POST failed') } })
      await t.n.handleEvent('ready', { peerPresent: true })
      expect(t.errors.map((e) => e.message)).toContain('POST failed')
    })
  })

  describe('the student', () => {
    it('never offers: it waits for the recruiter and answers', async () => {
      const t = setup('STUDENT')
      t.n.setLocalStream(stream())
      await t.n.handleEvent('ready', { me: 'STUDENT', peerPresent: true })
      expect(FakePC.all).toHaveLength(0)
      expect(t.sent).toEqual([])
      expect(t.n.status).toBe(CALL_STATUS.CONNECTING)

      await t.n.handleEvent('signal', { type: 'offer', payload: { type: 'offer', sdp: 'o' } })
      const pc = t.last()
      expect(pc.remoteDescription).toEqual({ type: 'offer', sdp: 'o' })
      expect(pc.senders.map((s) => s.track.kind)).toEqual(['audio', 'video'])
      expect(pc.transceivers).toEqual([]) // an answer needs no extra receive-only lines
      expect(t.sent).toEqual([{ type: 'answer', payload: { type: 'answer', sdp: 'answer-sdp' } }])
    })

    it('waits when the recruiter has not arrived', async () => {
      const t = setup('STUDENT')
      await t.n.handleEvent('ready', { peerPresent: false })
      expect(t.n.status).toBe(CALL_STATUS.WAITING)
      await t.n.handleEvent('peer', { present: true })
      expect(FakePC.all).toHaveLength(0)
      expect(t.sent).toEqual([])
    })

    it('queues candidates until the offer has been applied, and applies them in order', async () => {
      const t = setup('STUDENT')
      await t.n.handleEvent('ready', { peerPresent: true })
      // candidates racing the offer: they arrive while setRemoteDescription is still pending
      const offer = t.n.handleEvent('signal', { type: 'offer', payload: { type: 'offer', sdp: 'o' } })
      await t.n.handleEvent('signal', { type: 'candidate', payload: { candidate: 'c1' } })
      await t.n.handleEvent('signal', { type: 'candidate', payload: { candidate: 'c2' } })
      await offer
      await tick()
      expect(t.last().added).toEqual([{ candidate: 'c1' }, { candidate: 'c2' }])
      await t.n.handleEvent('signal', { type: 'candidate', payload: { candidate: 'c3' } })
      expect(t.last().added).toHaveLength(3)
    })

    it('ignores an answer, since only the recruiter receives one', async () => {
      const t = setup('STUDENT')
      await t.n.handleEvent('ready', { peerPresent: true })
      await t.n.handleEvent('signal', { type: 'answer', payload: { type: 'answer', sdp: 'a' } })
      expect(FakePC.all).toHaveLength(0)
    })

    it('tears down when the recruiter leaves and answers the next offer on a fresh connection', async () => {
      const t = setup('STUDENT')
      await t.n.handleEvent('ready', { peerPresent: true })
      await t.n.handleEvent('signal', { type: 'offer', payload: { type: 'offer', sdp: 'o1' } })
      const first = t.last()
      first.ontrack({ streams: ['remote'] })
      await t.n.handleEvent('peer', { present: false })
      expect(first.closed).toBe(true)
      expect(t.n.status).toBe(CALL_STATUS.WAITING)
      expect(t.remote.at(-1)).toBeNull()
      await t.n.handleEvent('peer', { present: true })
      await t.n.handleEvent('signal', { type: 'offer', payload: { type: 'offer', sdp: 'o2' } })
      expect(FakePC.all).toHaveLength(2)
      expect(t.last().remoteDescription.sdp).toBe('o2')
      expect(types(t.sent)).toEqual(['answer', 'answer'])
    })

    it('replaces its connection when a second offer arrives', async () => {
      const t = setup('STUDENT')
      await t.n.handleEvent('ready', { peerPresent: true })
      await t.n.handleEvent('signal', { type: 'offer', payload: { type: 'offer', sdp: 'o1' } })
      await t.n.handleEvent('signal', { type: 'offer', payload: { type: 'offer', sdp: 'o2' } })
      expect(FakePC.all[0].closed).toBe(true)
      expect(FakePC.all).toHaveLength(2)
    })

    it('builds a remote stream from bare tracks when the browser gives none', async () => {
      const added = []
      const fake = { addTrack: (t) => added.push(t) }
      const t = setup('STUDENT', { makeStream: () => fake })
      await t.n.handleEvent('ready', { peerPresent: true })
      await t.n.handleEvent('signal', { type: 'offer', payload: { type: 'offer', sdp: 'o' } })
      t.last().ontrack({ track: { kind: 'audio' } })
      t.last().ontrack({ track: { kind: 'video' } })
      expect(added.map((x) => x.kind)).toEqual(['audio', 'video'])
      expect(t.remote.at(-1)).toBe(fake)
    })
  })

  describe('replaced and closing', () => {
    it('stops everything when replaced by another tab', async () => {
      const t = setup('RECRUITER')
      await t.n.handleEvent('ready', { peerPresent: true })
      const pc = t.last()
      await t.n.handleEvent('replaced', {})
      expect(pc.closed).toBe(true)
      expect(t.n.status).toBe(CALL_STATUS.REPLACED)
      await t.n.handleEvent('peer', { present: true })
      await t.n.handleEvent('ready', { peerPresent: true })
      expect(FakePC.all).toHaveLength(1) // nothing more happens
    })

    it('close() releases the connection and ignores later events', async () => {
      const t = setup('STUDENT')
      await t.n.handleEvent('ready', { peerPresent: true })
      await t.n.handleEvent('signal', { type: 'offer', payload: { type: 'offer', sdp: 'o' } })
      const pc = t.last()
      t.n.close()
      t.n.close() // harmless twice
      expect(pc.closed).toBe(true)
      expect(t.n.status).toBe(CALL_STATUS.CLOSED)
      await t.n.handleEvent('signal', { type: 'offer', payload: { type: 'offer', sdp: 'o2' } })
      expect(FakePC.all).toHaveLength(1)
    })

    it('does not let a slow step of a torn-down connection send anything', async () => {
      const t = setup('RECRUITER')
      const pending = t.n.handleEvent('ready', { peerPresent: true })
      await t.n.handleEvent('peer', { present: false }) // leaves before createOffer resolves
      await pending
      expect(t.sent).toEqual([])
    })
  })

  describe('replaceVideoTrack', () => {
    it('swaps the track of the video sender (screen share) and back', async () => {
      const t = setup('RECRUITER')
      t.n.setLocalStream(stream())
      await t.n.handleEvent('ready', { peerPresent: true })
      const screen = { kind: 'video', id: 'screen' }
      expect(await t.n.replaceVideoTrack(screen)).toBe(true)
      expect(t.last().senders.find((s) => s.track === screen)).toBeTruthy()
    })

    it('is a no-op before any negotiation, and reports when there is no video sender', async () => {
      const t = setup('RECRUITER')
      expect(await t.n.replaceVideoTrack({ kind: 'video' })).toBe(true)
      await t.n.handleEvent('ready', { peerPresent: true }) // no devices: no senders
      expect(await t.n.replaceVideoTrack({ kind: 'video' })).toBe(false)
    })
  })
})

describe('serialiseCandidate', () => {
  it('uses toJSON when there is one, otherwise copies the three fields', () => {
    expect(serialiseCandidate({ toJSON: () => ({ a: 1 }) })).toEqual({ a: 1 })
    expect(serialiseCandidate({ candidate: 'c', sdpMid: '0', sdpMLineIndex: 1, extra: 'x' })).toEqual({ candidate: 'c', sdpMid: '0', sdpMLineIndex: 1 })
    expect(serialiseCandidate(null)).toBeNull()
  })
})
