import { useCallback, useEffect, useRef, useState } from 'react'
import { interviewService, callStreamUrl } from '../services/interviewService'
import { parseApiError } from '../services/api'
import { CALL_STATUS, createNegotiator } from '../utils/callNegotiator'
import { acquireMedia, canMakeCalls, canShareScreen, stopStream } from '../utils/callMedia'

/** Fallback when the server sends no ICE servers. */
const DEFAULT_ICE = [{ urls: ['stun:stun.l.google.com:19302'] }]

const parse = (event) => { try { return JSON.parse(event.data) } catch { return {} } }

/**
 * Everything the call page needs, in three stages:
 *  1. `info`   GET /interviews/{id}/call: 'loading' | 'ready' | 'notfound' | 'conflict' | 'error'
 *  2. lobby    camera and microphone preview with toggles and permission fallbacks; `join()` moves on
 *  3. call     signalling stream first, then the negotiation (see utils/callNegotiator.js), screen share, hang up
 * Everything it opens (camera, screen, peer connection, event stream) is released on leave() and on unmount.
 */
export default function useCall(id) {
  const [info, setInfo] = useState({ status: 'loading', data: null, message: '' })
  const [phase, setPhase] = useState('lobby') // 'lobby' | 'call' | 'replaced' | 'left'
  const [media, setMedia] = useState({ requesting: false, hasVideo: false, hasAudio: false, problem: null, resolved: false })
  const [micOn, setMicOn] = useState(true)
  const [camOn, setCamOn] = useState(true)
  const [status, setStatus] = useState(CALL_STATUS.CONNECTING)
  const [remoteStream, setRemoteStream] = useState(null)
  const [peerPresent, setPeerPresent] = useState(false)
  const [peerSeen, setPeerSeen] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [notice, setNotice] = useState('')
  const [streamLost, setStreamLost] = useState(false)
  const [infoTry, setInfoTry] = useState(0)     // bumped to reload the call info
  const [streamTry, setStreamTry] = useState(0)   // bumped to reopen the signalling stream

  const streamRef = useRef(null)      // what we send: camera + microphone (screen swapped in while sharing)
  const cameraTrackRef = useRef(null)
  const screenTrackRef = useRef(null)
  const sourceRef = useRef(null)
  const negotiatorRef = useRef(null)
  const alive = useRef(true)
  const [, bump] = useState(0)        // re-render when the local stream's tracks change

  // ---------------------------------------------------------------- 1. call info
  useEffect(() => {
    let cancelled = false
    setInfo({ status: 'loading', data: null, message: '' })
    interviewService.callInfo(id)
      .then((data) => { if (!cancelled) setInfo({ status: 'ready', data, message: '' }) })
      .catch((e) => {
        if (cancelled) return
        const pe = parseApiError(e)
        setInfo({ status: pe.status === 404 ? 'notfound' : pe.status === 409 ? 'conflict' : 'error', data: null, message: pe.message })
      })
    return () => { cancelled = true }
  }, [id, infoTry])

  // ---------------------------------------------------------------- 2. camera and microphone
  const applyStream = useCallback((res) => {
    stopStream(streamRef.current)
    streamRef.current = res.stream
    cameraTrackRef.current = res.stream?.getVideoTracks()[0] || null
    setMicOn(res.hasAudio)
    setCamOn(res.hasVideo)
    setMedia({ requesting: false, hasVideo: res.hasVideo, hasAudio: res.hasAudio, problem: res.problem, resolved: true })
    bump((n) => n + 1)
  }, [])

  const requestMedia = useCallback(async (opts) => {
    setMedia((m) => ({ ...m, requesting: true }))
    const res = await acquireMedia(opts)
    if (!alive.current) { stopStream(res.stream); return }
    applyStream(res)
  }, [applyStream])

  const ready = info.status === 'ready'
  useEffect(() => {
    if (ready && phase === 'lobby' && !media.resolved && !media.requesting) requestMedia({ video: true, audio: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  const retryMedia = useCallback(() => requestMedia({ video: true, audio: true }), [requestMedia])
  const audioOnly = useCallback(() => requestMedia({ video: false, audio: true }), [requestMedia])
  const withoutDevices = useCallback(() => { applyStream({ stream: null, hasVideo: false, hasAudio: false, problem: 'no-device' }) }, [applyStream])

  const toggleMic = useCallback(() => {
    const track = streamRef.current?.getAudioTracks()[0]
    if (!track) return
    track.enabled = !track.enabled
    setMicOn(track.enabled)
  }, [])

  const toggleCam = useCallback(() => {
    const track = cameraTrackRef.current
    if (!track) return
    track.enabled = !track.enabled
    setCamOn(track.enabled)
  }, [])

  // ---------------------------------------------------------------- 3. the call
  const idRef = useRef(id)
  idRef.current = id
  const release = useCallback(() => {
    // Tell the other person right away that we left, instead of letting them wait for the connection check.
    if (sourceRef.current && idRef.current) interviewService.signal(idRef.current, { type: 'bye', payload: {} }).catch(() => {})
    sourceRef.current?.close()
    sourceRef.current = null
    negotiatorRef.current?.close()
    negotiatorRef.current = null
    stopStream(streamRef.current)
    stopStream(screenTrackRef.current ? { getTracks: () => [screenTrackRef.current] } : null)
    streamRef.current = null
    cameraTrackRef.current = null
    screenTrackRef.current = null
  }, [])

  const join = useCallback(() => {
    if (!canMakeCalls()) { setNotice('This browser cannot make video calls.'); return }
    setStatus(CALL_STATUS.CONNECTING)
    setPhase('call')
  }, [])

  const data = info.data
  useEffect(() => {
    if (phase !== 'call' || !data) return undefined
    setNotice('')
    setStreamLost(false)
    const negotiator = createNegotiator({
      role: data.me,
      createPeerConnection: () => new globalThis.RTCPeerConnection({ iceServers: data.iceServers?.length ? data.iceServers : DEFAULT_ICE }),
      send: (type, payload) => interviewService.signal(id, { type, payload }),
      onStatus: (s) => {
        if (!alive.current || s === CALL_STATUS.CLOSED) return
        setStatus(s)
        if (s === CALL_STATUS.REPLACED) { release(); setSharing(false); setRemoteStream(null); setPhase('replaced') }
      },
      onRemoteStream: (s) => { if (alive.current) setRemoteStream(s) },
      onPeerPresence: (present) => { if (!alive.current) return; setPeerPresent(present); if (present) setPeerSeen(true) },
      onError: () => { if (alive.current) setNotice('There was a problem with the connection. We are trying again.') },
    })
    negotiator.setLocalStream(streamRef.current)
    negotiatorRef.current = negotiator

    // The signalling stream is opened first; nothing is negotiated until its `ready` arrives.
    const source = new globalThis.EventSource(callStreamUrl(id), { withCredentials: true })
    sourceRef.current = source
    for (const name of ['ready', 'peer', 'signal', 'replaced']) {
      source.addEventListener(name, (e) => {
        if (!alive.current || negotiatorRef.current !== negotiator) return
        if (name === 'ready') setStreamLost(false)
        negotiator.handleEvent(name, parse(e))
      })
    }
    source.onerror = () => {
      if (!alive.current || negotiatorRef.current !== negotiator) return
      negotiator.signalLost()
      // A closed stream is not retried by the browser (the server refused it): offer a manual rejoin.
      if (source.readyState === 2) setStreamLost(true)
    }
    return () => {
      source.close()
      negotiator.close()
      if (sourceRef.current === source) sourceRef.current = null
      if (negotiatorRef.current === negotiator) negotiatorRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, data, id, streamTry])

  /** Opens the signalling stream again after it was closed for good. */
  const reconnect = useCallback(() => { setPeerPresent(false); setStatus(CALL_STATUS.CONNECTING); setStreamTry((n) => n + 1) }, [])

  const stopShare = useCallback(async () => {
    const screen = screenTrackRef.current
    if (!screen) return
    const camera = cameraTrackRef.current
    screenTrackRef.current = null
    screen.onended = null
    screen.stop()
    const stream = streamRef.current
    if (stream) {
      try { stream.removeTrack(screen) } catch { /* not in the stream */ }
      if (camera) { try { stream.addTrack(camera) } catch { /* already there */ } }
    }
    if (camera) await negotiatorRef.current?.replaceVideoTrack(camera)
    setSharing(false)
    bump((n) => n + 1)
  }, [])

  const toggleShare = useCallback(async () => {
    if (screenTrackRef.current) { await stopShare(); return }
    if (!canShareScreen() || !cameraTrackRef.current) return
    try {
      const display = await globalThis.navigator.mediaDevices.getDisplayMedia({ video: true })
      const track = display.getVideoTracks()[0]
      if (!track || !alive.current) { display.getTracks().forEach((t) => t.stop()); return }
      const ok = await (negotiatorRef.current?.replaceVideoTrack(track) ?? true)
      if (!ok) { track.stop(); setNotice('Could not share your screen in this call.'); return }
      const stream = streamRef.current
      const camera = cameraTrackRef.current
      if (stream) { try { stream.removeTrack(camera) } catch { /* ignore */ } stream.addTrack(track) }
      screenTrackRef.current = track
      track.onended = () => { stopShare() }
      setSharing(true)
      bump((n) => n + 1)
    } catch (e) {
      // Closing the picker is not an error worth showing.
      if (e?.name !== 'NotAllowedError' && e?.name !== 'AbortError') setNotice('Could not share your screen.')
    }
  }, [stopShare])

  const leave = useCallback(() => {
    release()
    setSharing(false)
    setRemoteStream(null)
    setPhase('left')
  }, [release])

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false; release() }
  }, [release])

  return {
    info, retryInfo: () => setInfoTry((n) => n + 1),
    phase, status, remoteStream, notice, streamLost, reconnect,
    peerPresent, peerLeft: peerSeen && !peerPresent,
    localStream: streamRef.current,
    media: { ...media, micOn, camOn, sharing, canShare: media.hasVideo && canShareScreen() },
    supported: canMakeCalls(),
    retryMedia, audioOnly, withoutDevices, toggleMic, toggleCam, toggleShare, join, leave,
  }
}
