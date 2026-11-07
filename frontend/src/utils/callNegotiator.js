/**
 * The WebRTC negotiation state machine of the in-app video call (docs/API_CALL_AND_SHORT_EXAMS.md, section B).
 * It owns no browser objects: the RTCPeerConnection factory and the signalling transport are injected, so the whole
 * flow can be tested with fakes.
 *
 * Rules:
 *  - Nothing happens until the signalling stream has said `ready`.
 *  - The RECRUITER creates the offer whenever the peer becomes present (ready.peerPresent = true, or peer { present: true }).
 *    The STUDENT only answers.
 *  - SDP and ICE are relayed with send(type, payload). Candidates that arrive before the remote description is set are queued.
 *  - peer { present: false } tears the RTCPeerConnection down and waits; when the peer returns the recruiter offers again.
 *  - `replaced` (the same person joined from another tab) stops everything.
 */

export const CALL_STATUS = {
  CONNECTING: 'connecting',
  WAITING: 'waiting',
  CONNECTED: 'connected',
  RECONNECTING: 'reconnecting',
  CLOSED: 'closed',
  REPLACED: 'replaced',
}

/** An RTCIceCandidate (or a plain object) as the JSON that goes over the wire. */
export function serialiseCandidate(candidate) {
  if (!candidate) return null
  if (typeof candidate.toJSON === 'function') return candidate.toJSON()
  return { candidate: candidate.candidate, sdpMid: candidate.sdpMid, sdpMLineIndex: candidate.sdpMLineIndex }
}

/**
 * @param {object} o
 * @param {'RECRUITER'|'STUDENT'} o.role
 * @param {() => RTCPeerConnection} o.createPeerConnection
 * @param {(type: string, payload: object) => Promise<any>|any} o.send        signalling transport (POST /call/signal)
 * @param {(status: string) => void} [o.onStatus]
 * @param {(stream: MediaStream|null) => void} [o.onRemoteStream]
 * @param {(present: boolean) => void} [o.onPeerPresence]
 * @param {(error: Error) => void} [o.onError]
 * @param {number} [o.retryMs]            how long the recruiter waits for an answer before offering again
 * @param {number} [o.maxOfferAttempts]
 */
export function createNegotiator({
  role, createPeerConnection, send, onStatus, onRemoteStream, onPeerPresence, onError,
  retryMs = 15000, maxOfferAttempts = 3, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (t) => clearTimeout(t),
  makeStream = () => new globalThis.MediaStream(),
}) {
  const isRecruiter = role === 'RECRUITER'
  let ready = false
  let closed = false
  let peerPresent = false
  let pc = null
  let gen = 0 // bumped whenever the connection is replaced, so late async steps know they are stale
  let remoteSet = false
  let queue = []
  let localStream = null
  let remoteStream = null
  let status = CALL_STATUS.CONNECTING
  let retryTimer = null
  let attempts = 0

  const setStatus = (s) => { if (s !== status) { status = s; onStatus?.(s) } }
  const fail = (e) => { try { onError?.(e instanceof Error ? e : new Error(String(e))) } catch { /* a faulty listener must not break the call */ } }
  const post = (type, payload) => Promise.resolve().then(() => send(type, payload)).catch(fail)
  const clearRetry = () => { if (retryTimer != null) { clearTimer(retryTimer); retryTimer = null } }

  function teardown() {
    gen++
    clearRetry()
    if (pc) {
      const old = pc
      pc = null
      old.onicecandidate = null
      old.ontrack = null
      old.onconnectionstatechange = null
      old.oniceconnectionstatechange = null
      try { old.close() } catch { /* already closed */ }
    }
    remoteSet = false
    queue = []
    if (remoteStream) { remoteStream = null; onRemoteStream?.(null) }
  }

  function onConnectionState(conn) {
    if (closed || conn !== pc) return
    const raw = conn.connectionState && conn.connectionState !== 'new' ? conn.connectionState : conn.iceConnectionState
    if (raw === 'connected' || raw === 'completed') {
      clearRetry()
      attempts = 0
      setStatus(CALL_STATUS.CONNECTED)
    } else if (raw === 'disconnected') {
      setStatus(CALL_STATUS.RECONNECTING)
    } else if (raw === 'failed') {
      setStatus(CALL_STATUS.RECONNECTING)
      if (isRecruiter && peerPresent) startOffer()
    }
  }

  function newConnection() {
    const conn = createPeerConnection()
    const mine = ++gen
    pc = conn
    conn.onicecandidate = (e) => {
      if (mine !== gen || closed || !e?.candidate) return
      post('candidate', serialiseCandidate(e.candidate))
    }
    conn.ontrack = (e) => {
      if (mine !== gen || closed) return
      if (e.streams && e.streams[0]) remoteStream = e.streams[0]
      else {
        remoteStream = remoteStream || makeStream()
        if (e.track) remoteStream.addTrack(e.track)
      }
      onRemoteStream?.(remoteStream)
    }
    conn.onconnectionstatechange = () => onConnectionState(conn)
    conn.oniceconnectionstatechange = () => onConnectionState(conn)
    return conn
  }

  /** Adds our camera and microphone. For an offer, a kind we have no track for is still requested from the peer (receive only). */
  function attachLocal(conn, { receiveMissing = false } = {}) {
    const have = new Set()
    if (localStream) {
      for (const track of localStream.getTracks()) {
        try { conn.addTrack(track, localStream); have.add(track.kind) } catch (e) { fail(e) }
      }
    }
    if (receiveMissing && typeof conn.addTransceiver === 'function') {
      for (const kind of ['audio', 'video']) {
        if (!have.has(kind)) { try { conn.addTransceiver(kind, { direction: 'recvonly' }) } catch (e) { fail(e) } }
      }
    }
  }

  async function flush(conn, mine) {
    const items = queue
    queue = []
    for (const candidate of items) {
      if (mine !== gen) return
      try { await conn.addIceCandidate(candidate) } catch (e) { fail(e) }
    }
  }

  async function startOffer() {
    if (closed || !isRecruiter || !peerPresent) return
    teardown()
    const conn = newConnection()
    const mine = gen
    attempts++
    setStatus(CALL_STATUS.CONNECTING)
    try {
      attachLocal(conn, { receiveMissing: true })
      const offer = await conn.createOffer()
      if (mine !== gen) return
      await conn.setLocalDescription(offer)
      if (mine !== gen) return
      await post('offer', { type: offer.type, sdp: offer.sdp })
      if (mine !== gen) return
      retryTimer = setTimer(() => {
        retryTimer = null
        if (mine !== gen || closed || status === CALL_STATUS.CONNECTED || !peerPresent) return
        if (attempts < maxOfferAttempts) startOffer()
        else fail(new Error('The other person did not answer.'))
      }, retryMs)
    } catch (e) {
      if (mine === gen) fail(e)
    }
  }

  async function handleOffer(description) {
    if (isRecruiter || closed || !description) return
    teardown() // a new offer always replaces whatever we had
    const conn = newConnection()
    const mine = gen
    setStatus(CALL_STATUS.CONNECTING)
    try {
      await conn.setRemoteDescription(description)
      if (mine !== gen) return
      remoteSet = true
      await flush(conn, mine)
      if (mine !== gen) return
      attachLocal(conn)
      const answer = await conn.createAnswer()
      if (mine !== gen) return
      await conn.setLocalDescription(answer)
      if (mine !== gen) return
      await post('answer', { type: answer.type, sdp: answer.sdp })
    } catch (e) {
      if (mine === gen) fail(e)
    }
  }

  async function handleAnswer(description) {
    if (!isRecruiter || closed || !pc || remoteSet || !description) return
    const conn = pc
    const mine = gen
    try {
      await conn.setRemoteDescription(description)
      if (mine !== gen) return
      remoteSet = true
      await flush(conn, mine)
    } catch (e) {
      if (mine === gen) fail(e)
    }
  }

  async function handleCandidate(candidate) {
    if (closed || !candidate) return
    if (!pc || !remoteSet) { queue.push(candidate); return }
    try { await pc.addIceCandidate(candidate) } catch (e) { fail(e) }
  }

  function handleSignal(message) {
    if (!message || typeof message !== 'object') return Promise.resolve()
    if (message.type === 'offer') return handleOffer(message.payload)
    if (message.type === 'answer') return handleAnswer(message.payload)
    if (message.type === 'candidate') return handleCandidate(message.payload)
    return Promise.resolve()
  }

  function handlePeer(present, fromReady) {
    if (closed) return Promise.resolve()
    peerPresent = !!present
    onPeerPresence?.(peerPresent)
    if (!peerPresent) {
      teardown()
      attempts = 0
      setStatus(CALL_STATUS.WAITING)
      return Promise.resolve()
    }
    // A repeated `ready` (the stream reconnected) must not disturb a call that is working.
    if (fromReady && pc && status === CALL_STATUS.CONNECTED) return Promise.resolve()
    attempts = 0
    if (isRecruiter) return startOffer()
    teardown() // the student waits for a fresh offer
    setStatus(CALL_STATUS.CONNECTING)
    return Promise.resolve()
  }

  return {
    /** Feed every signalling event here: 'ready', 'peer', 'signal', 'replaced'. */
    handleEvent(name, data) {
      if (closed) return Promise.resolve()
      if (name === 'ready') { ready = true; return handlePeer(!!data?.peerPresent, true) }
      if (name === 'replaced') { ready = false; teardown(); closed = true; setStatus(CALL_STATUS.REPLACED); return Promise.resolve() }
      if (!ready) return Promise.resolve() // nothing is acted on before `ready`
      if (name === 'peer') return handlePeer(!!data?.present, false)
      if (name === 'signal') return handleSignal(data)
      return Promise.resolve()
    },
    /** The signalling stream dropped. A call that is already connected carries on; otherwise we show Reconnecting. */
    signalLost() {
      if (closed) return
      ready = false
      if (status !== CALL_STATUS.CONNECTED) setStatus(CALL_STATUS.RECONNECTING)
    },
    /** The camera and microphone to send. Set before the first negotiation. */
    setLocalStream(stream) { localStream = stream || null },
    /** Swaps what we send as video (screen share on/off). Returns false when the call has no video sender to swap. */
    async replaceVideoTrack(track) {
      if (!pc) return true // nothing negotiated yet: the next offer or answer picks up the stream
      const sender = typeof pc.getSenders === 'function' ? pc.getSenders().find((s) => s.track && s.track.kind === 'video') : null
      if (!sender) return false
      try { await sender.replaceTrack(track); return true } catch (e) { fail(e); return false }
    },
    close() {
      if (closed) return
      closed = true
      ready = false
      teardown()
      setStatus(CALL_STATUS.CLOSED)
    },
    get status() { return status },
    get peerPresent() { return peerPresent },
    get connection() { return pc },
  }
}
