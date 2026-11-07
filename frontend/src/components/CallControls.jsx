import { Mic, MicOff, PhoneOff, ScreenShare, ScreenShareOff, Video, VideoOff } from 'lucide-react'

const base = 'inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center gap-2 rounded-full px-3.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 disabled:cursor-not-allowed disabled:opacity-40'
const idle = 'bg-white/10 text-white hover:bg-white/20'
const alert = 'bg-red-500/90 text-white hover:bg-red-500'
const active = 'bg-sky-500 text-white hover:bg-sky-400'

/** A toggle: fixed name, state in aria-pressed (and in the icon), caption shown from the sm breakpoint up. */
function Toggle({ label, pressed, onClick, disabled, icon: Icon, tone, title }) {
  return (
    <button type="button" aria-pressed={pressed} disabled={disabled} onClick={onClick} title={title || label} className={`${base} ${tone}`}>
      <Icon className="h-5 w-5 shrink-0" aria-hidden />
      <span className="sr-only sm:not-sr-only">{label}</span>
    </button>
  )
}

/**
 * The bar under the call: microphone, camera, screen share (when `onToggleShare` is given) and hang up (when `onLeave` is given: the lobby has neither). `pressed` means the thing is on
 * (microphone live, camera sending, screen being shared). A control the person cannot use is disabled, with a title that says why.
 */
export default function CallControls({ micOn, camOn, sharing, hasMic, hasCam, canShare, onToggleMic, onToggleCam, onToggleShare, onLeave }) {
  return (
    <div role="toolbar" aria-label="Call controls" className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
      <Toggle label="Microphone" pressed={!!micOn} disabled={!hasMic} onClick={onToggleMic} icon={micOn ? Mic : MicOff} tone={micOn ? idle : alert}
        title={hasMic ? (micOn ? 'Mute microphone' : 'Unmute microphone') : 'No microphone'} />
      <Toggle label="Camera" pressed={!!camOn} disabled={!hasCam} onClick={onToggleCam} icon={camOn ? Video : VideoOff} tone={camOn ? idle : alert}
        title={hasCam ? (camOn ? 'Turn camera off' : 'Turn camera on') : 'No camera'} />
      {onToggleShare && (
        <Toggle label="Share screen" pressed={!!sharing} disabled={!canShare && !sharing} onClick={onToggleShare} icon={sharing ? ScreenShareOff : ScreenShare} tone={sharing ? active : idle}
          title={canShare || sharing ? (sharing ? 'Stop sharing your screen' : 'Share your screen') : 'Screen sharing is not available'} />
      )}
      {onLeave && (
        <button type="button" onClick={onLeave} className={`${base} bg-red-600 text-white hover:bg-red-500`}>
          <PhoneOff className="h-5 w-5 shrink-0" aria-hidden />
          <span>Hang up</span>
        </button>
      )}
    </div>
  )
}
