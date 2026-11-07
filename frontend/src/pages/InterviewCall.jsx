import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AlertCircle, ArrowLeft, Info, Loader2, TriangleAlert, Video } from 'lucide-react'
import CallControls from '../components/CallControls'
import VideoTile from '../components/VideoTile'
import useCall from '../hooks/useCall'
import useDocumentTitle from '../hooks/useDocumentTitle'
import { useAuth } from '../context/AuthContext'
import { CALL_STATUS } from '../utils/callNegotiator'
import { mediaProblemText } from '../utils/callMedia'
import { ROLE_HOME } from '../utils/constants'

/** 65 -> "01:05", 3725 -> "1:02:05". */
export function formatElapsed(totalSeconds) {
  const t = Math.max(0, Math.floor(totalSeconds))
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const s = t % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

function useElapsed(running) {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    if (!running) return undefined
    setSeconds(0)
    const started = Date.now()
    const t = setInterval(() => setSeconds((Date.now() - started) / 1000), 1000)
    return () => clearInterval(t)
  }, [running])
  return seconds
}

const linkBtn = 'inline-flex min-h-[2.75rem] items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950'
const primaryBtn = `${linkBtn} bg-sky-500 text-white hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50`
const ghostBtn = `${linkBtn} bg-white/10 text-white hover:bg-white/20`

const NOTE_TONE = {
  warning: { Icon: TriangleAlert, cls: 'border-amber-400/40 bg-amber-400/10 text-amber-100' },
  info: { Icon: Info, cls: 'border-sky-400/40 bg-sky-400/10 text-sky-100' },
  error: { Icon: AlertCircle, cls: 'border-red-400/40 bg-red-400/10 text-red-100' },
}
function Note({ tone = 'info', title, children, role = 'status' }) {
  const { Icon, cls } = NOTE_TONE[tone]
  return (
    <div role={role} className={`flex gap-3 rounded-xl border p-3 text-sm ${cls}`}>
      <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
      <div className="min-w-0">{title && <p className="font-semibold">{title}</p>}{children && <div className={title ? 'mt-0.5' : ''}>{children}</div>}</div>
    </div>
  )
}

/** The dark full-screen frame every state of the call page sits in. */
function Frame({ children, center = true }) {
  return (
    <main className={`fixed inset-0 overflow-y-auto bg-slate-950 text-white ${center ? 'flex items-center justify-center' : ''}`}>
      {children}
    </main>
  )
}

function Message({ title, children, actions }) {
  return (
    <Frame>
      <div className="mx-4 w-full max-w-md py-8 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-white/10"><Video className="h-7 w-7 text-sky-300" aria-hidden /></span>
        <h1 className="mt-4 text-xl font-bold text-white sm:text-2xl">{title}</h1>
        <div className="mt-2 text-sm text-white/75">{children}</div>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">{actions}</div>
      </div>
    </Frame>
  )
}

const STATUS_TEXT = (status, peer) => ({
  [CALL_STATUS.WAITING]: `Waiting for ${peer}…`,
  [CALL_STATUS.CONNECTING]: 'Connecting…',
  [CALL_STATUS.CONNECTED]: 'Connected',
  [CALL_STATUS.RECONNECTING]: 'Reconnecting…',
}[status] || 'Connecting…')

/** What the big picture says while there is no video from the other person. The chip above has the headline status. */
const TILE_TEXT = (status, peer) => ({
  [CALL_STATUS.WAITING]: `${peer} has not joined yet`,
  [CALL_STATUS.RECONNECTING]: 'Trying to reconnect…',
}[status] || 'Setting up the connection…')

const STATUS_DOT = { connected: 'bg-emerald-400', waiting: 'bg-amber-300', connecting: 'bg-sky-300 animate-pulse', reconnecting: 'bg-amber-300 animate-pulse' }

/** /call/:id: lobby (camera preview and permissions), then the call. Outside the dashboard layout, for any signed-in role. */
export default function InterviewCall() {
  const { id } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  useDocumentTitle('Video call')
  const call = useCall(id)
  const back = `${ROLE_HOME[user?.role] || ''}/interviews`
  const backLink = <Link to={back} className={ghostBtn}><ArrowLeft className="h-4 w-4" aria-hidden /> Back to interviews</Link>

  const { info, phase } = call
  if (info.status === 'loading') {
    return <Frame><div role="status" aria-label="Loading the call" className="flex items-center gap-3 text-white/80"><Loader2 className="h-6 w-6 animate-spin" aria-hidden /> Getting your call ready…</div></Frame>
  }
  if (info.status === 'notfound') {
    return <Message title="We could not find this call" actions={backLink}>It may have been removed, or it is not one of your interviews. Check the link, or open the call from your interviews page.</Message>
  }
  if (info.status === 'conflict') {
    return <Message title="This call cannot be joined" actions={backLink}>{info.message}</Message>
  }
  if (info.status === 'error') {
    return <Message title="Something went wrong" actions={<><button type="button" className={primaryBtn} onClick={call.retryInfo}>Try again</button>{backLink}</>}>{info.message}</Message>
  }
  if (phase === 'replaced') {
    return <Message title="You joined from another tab" actions={backLink}>This call is now open in another tab or window, so it has been stopped here. Close that one if you want to come back to this tab.</Message>
  }
  if (phase === 'left') {
    return <Message title="You left the call" actions={<><button type="button" className={primaryBtn} onClick={() => navigate(back)}>Back to interviews</button></>}>Redirecting you to your interviews…</Message>
  }
  if (phase === 'lobby') return <Lobby call={call} backLink={backLink} />
  return <Room call={call} onHangUp={() => { call.leave(); navigate(back) }} />
}

function Lobby({ call, backLink }) {
  const { info: { data }, media, supported } = call
  const problem = mediaProblemText(media.problem, data.peerName)
  const denied = media.problem === 'denied'
  const checking = media.requesting || !media.resolved
  const canJoin = supported && !checking && !denied
  const retryable = ['denied', 'no-camera', 'camera-busy', 'no-device', 'unknown'].includes(media.problem)
  return (
    <Frame center={false}>
      <div className="mx-auto flex min-h-full w-full max-w-5xl flex-col justify-center gap-6 px-4 py-6 sm:px-6 md:flex-row md:items-center">
        <section aria-label="Camera preview" className="w-full md:w-3/5">
          <VideoTile stream={call.localStream} name={data.myName} label="You" muted mirrored off={!media.camOn} micOff={media.hasAudio && !media.micOn}
            offText={checking ? 'Checking your camera…' : media.hasVideo ? 'Camera is off' : 'No camera'} className="aspect-video w-full" />
          <div className="mt-4">
            <CallControls micOn={media.micOn} camOn={media.camOn} hasMic={media.hasAudio} hasCam={media.hasVideo}
              onToggleMic={call.toggleMic} onToggleCam={call.toggleCam} />
          </div>
        </section>
        <section aria-labelledby="lobby-h" className="w-full space-y-4 md:w-2/5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-sky-300">Video interview</p>
            <h1 id="lobby-h" className="mt-1 text-xl font-bold text-white sm:text-2xl">{data.title}</h1>
            <p className="mt-1 text-sm text-white/75">You are joining as <strong className="text-white">{data.myName}</strong>. {data.peerName} will join from CampusHire too.</p>
          </div>
          {!supported && <Note tone="error" title="This browser cannot make video calls" role="alert">Try a recent version of Chrome, Edge, Firefox or Safari.</Note>}
          {checking && <p role="status" className="text-sm text-white/75">Checking your camera and microphone… Allow access if your browser asks.</p>}
          {!checking && problem && <Note tone={problem.tone} title={problem.title}>{problem.text}</Note>}
          {call.notice && <Note tone="warning">{call.notice}</Note>}
          <div className="flex flex-wrap gap-3">
            {canJoin && <button type="button" className={primaryBtn} onClick={call.join}><Video className="h-4 w-4" aria-hidden /> Join call</button>}
            {denied && supported && (
              <>
                <button type="button" className={primaryBtn} onClick={call.audioOnly}>Join with audio only</button>
                <button type="button" className={ghostBtn} onClick={() => { call.withoutDevices(); call.join() }}>Join without devices</button>
              </>
            )}
            {retryable && !checking && <button type="button" className={ghostBtn} onClick={call.retryMedia}>Try again</button>}
            {backLink}
          </div>
        </section>
      </div>
    </Frame>
  )
}

function Room({ call, onHangUp }) {
  const { info: { data }, media, status, peerLeft } = call
  const seconds = useElapsed(true)
  const statusText = STATUS_TEXT(status, data.peerName)
  const sharing = media.sharing
  return (
    <main className="fixed inset-0 flex flex-col bg-slate-950 text-white" aria-label={`Video call: ${data.title}`}>
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2 sm:px-5 sm:py-3">
        <div className="min-w-0">
          <h1 className="truncate text-sm font-semibold text-white sm:text-base">{data.title}</h1>
          <p className="truncate text-xs text-white/60">with {data.peerName}</p>
        </div>
        <div className="flex items-center gap-2">
          <span role="status" aria-live="polite" className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-white">
            <span className={`h-2 w-2 rounded-full ${STATUS_DOT[status] || STATUS_DOT.connecting}`} aria-hidden />
            {statusText}
          </span>
          <span className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold tabular-nums text-white" aria-label="Time in the call">{formatElapsed(seconds)}</span>
        </div>
      </header>

      {(call.notice || call.streamLost) && (
        <div className="space-y-2 px-3 sm:px-5">
          {call.streamLost && (
            <Note tone="error" title="Lost the connection to the call server" role="alert">
              <button type="button" onClick={call.reconnect} className="mt-1 font-semibold underline underline-offset-2 hover:text-white">Rejoin the call</button>
            </Note>
          )}
          {call.notice && <Note tone="warning">{call.notice}</Note>}
        </div>
      )}

      <section aria-label="Participants" className="relative min-h-0 flex-1 px-3 pb-2 sm:px-5">
        <VideoTile stream={call.remoteStream} name={data.peerName} label={data.peerName} offText={call.remoteStream ? undefined : (peerLeft ? 'They can rejoin at any time' : TILE_TEXT(status, data.peerName))} className="h-full w-full">
          {peerLeft && (
            <div role="status" className="absolute inset-x-3 top-3 rounded-xl bg-black/70 px-4 py-3 text-center text-sm text-white sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2">
              <strong>{data.peerName}</strong> left the call. You can wait here, they can rejoin at any time, or hang up.
            </div>
          )}
        </VideoTile>
        <VideoTile stream={call.localStream} name={data.myName} label={sharing ? 'You (sharing your screen)' : 'You'} muted mirrored={!sharing} off={!sharing && !media.camOn}
          micOff={media.hasAudio && !media.micOn} offText={media.hasVideo ? 'Camera is off' : 'No camera'}
          className="absolute bottom-4 right-5 z-10 aspect-video w-28 shadow-lg sm:bottom-6 sm:right-8 sm:w-44 md:w-56" />
      </section>

      <footer className="px-3 pb-4 pt-2 sm:px-5 sm:pb-5">
        <CallControls micOn={media.micOn} camOn={media.camOn} sharing={sharing} hasMic={media.hasAudio} hasCam={media.hasVideo} canShare={media.canShare}
          onToggleMic={call.toggleMic} onToggleCam={call.toggleCam} onToggleShare={call.toggleShare} onLeave={onHangUp} />
      </footer>
    </main>
  )
}
