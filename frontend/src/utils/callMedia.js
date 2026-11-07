/** Camera and microphone access for the video call, with every failure turned into something the lobby can explain. */

/** Does this browser (and connection: it needs https or localhost) offer a camera API at all? */
export const canUseDevices = () => !!globalThis.navigator?.mediaDevices?.getUserMedia
/** Can this browser make a call: RTCPeerConnection and EventSource are both needed. */
export const canMakeCalls = () => typeof globalThis.RTCPeerConnection === 'function' && typeof globalThis.EventSource === 'function'
export const canShareScreen = () => !!globalThis.navigator?.mediaDevices?.getDisplayMedia

/** 'denied' | 'no-device' | 'busy' | 'unknown' from a getUserMedia error. */
export function classifyMediaError(error) {
  const name = error?.name || ''
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') return 'denied'
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') return 'no-device'
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') return 'busy'
  return 'unknown'
}

export const stopStream = (stream) => { try { stream?.getTracks().forEach((t) => t.stop()) } catch { /* already stopped */ } }

/**
 * Asks for the camera and microphone. Never throws. Resolves { stream, hasVideo, hasAudio, problem }:
 *  problem null          everything asked for was granted
 *  'unsupported'         the browser has no camera API (for example plain http)
 *  'denied'              the person (or the browser policy) said no
 *  'no-camera'           no camera was found; the stream is audio only
 *  'camera-busy'         another app holds the camera; the stream is audio only
 *  'no-device'           neither could be used (nothing connected, or busy); stream is null
 *  'unknown'             any other failure; stream is null
 * When both were asked for and only the camera is the problem, it falls back to audio on its own.
 */
export async function acquireMedia({ video = true, audio = true } = {}) {
  const result = (stream, problem = null) => ({ stream, hasVideo: !!stream && stream.getVideoTracks().length > 0, hasAudio: !!stream && stream.getAudioTracks().length > 0, problem })
  if (!canUseDevices()) return result(null, 'unsupported')
  if (!video && !audio) return result(null, null)
  const md = globalThis.navigator.mediaDevices
  try {
    return result(await md.getUserMedia({ audio, video: video ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false }))
  } catch (first) {
    const kind = classifyMediaError(first)
    if (kind === 'denied') return result(null, 'denied')
    if (video && audio) {
      try {
        return result(await md.getUserMedia({ audio: true, video: false }), kind === 'busy' ? 'camera-busy' : 'no-camera')
      } catch (second) {
        const k = classifyMediaError(second)
        return result(null, k === 'denied' ? 'denied' : k === 'unknown' ? 'unknown' : 'no-device')
      }
    }
    return result(null, kind === 'unknown' ? 'unknown' : 'no-device')
  }
}

/** The lobby's explanation of a problem, or null when there is nothing to say. `peer` is the other person's name. */
export function mediaProblemText(problem, peer = 'the other person') {
  switch (problem) {
    case 'denied': return {
      tone: 'warning', title: 'Camera and microphone are blocked',
      text: `Your browser has not given CampusHire access. Click the camera icon in the address bar, allow access and press Try again. Or join with audio only, or without devices: you will still see and hear ${peer}.`,
    }
    case 'no-camera': return { tone: 'info', title: 'No camera found', text: 'You will join with audio only. Plug in a camera and press Try again if you want video.' }
    case 'camera-busy': return { tone: 'info', title: 'Your camera is in use', text: 'Another app is using your camera, so you will join with audio only. Close it and press Try again for video.' }
    case 'no-device': return { tone: 'warning', title: 'No camera or microphone available', text: `You can still join without devices to see and hear ${peer}, but they will not see or hear you.` }
    case 'unsupported': return { tone: 'warning', title: 'This browser cannot use a camera here', text: `Camera access needs a secure (https) connection and a recent browser. You can still join without devices to see and hear ${peer}.` }
    case 'unknown': return { tone: 'warning', title: 'Could not start your camera or microphone', text: 'Press Try again, or join without devices.' }
    default: return null
  }
}
