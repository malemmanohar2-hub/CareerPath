import { useEffect, useRef } from 'react'
import { MicOff, VideoOff } from 'lucide-react'

const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || '?'

/**
 * One participant's picture. The <video> element is always mounted, so the other person's audio keeps playing even when there is
 * no picture; a placeholder with their initials covers it while `off` or when there is no stream.
 * Colours are fixed (not theme tokens): a call is dark in both light and dark mode.
 */
export default function VideoTile({ stream, name, label, muted = false, mirrored = false, off = false, micOff = false, offText, className = '', children }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (el && el.srcObject !== (stream || null)) el.srcObject = stream || null
  }, [stream])
  const showPlaceholder = !stream || off
  return (
    <div className={`${/\babsolute\b/.test(className) ? '' : 'relative'} overflow-hidden rounded-2xl bg-slate-900 ring-1 ring-white/10 ${className}`}>
      <video ref={ref} autoPlay playsInline muted={muted} aria-label={label || name}
        className={`h-full w-full object-cover ${mirrored ? '-scale-x-100' : ''} ${showPlaceholder ? 'opacity-0' : ''}`} />
      {showPlaceholder && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-900 text-white" data-testid="tile-placeholder">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-700 text-xl font-bold sm:h-20 sm:w-20 sm:text-2xl" aria-hidden>{initials(name)}</span>
          {(offText || (stream && off)) && (
            <span className="flex items-center gap-1.5 px-3 text-center text-xs text-white/70"><VideoOff className="h-3.5 w-3.5" aria-hidden /> {offText || 'Camera is off'}</span>
          )}
        </div>
      )}
      <div className="pointer-events-none absolute bottom-2 left-2 flex max-w-[calc(100%-1rem)] items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white">
        {micOff && <MicOff className="h-3 w-3 shrink-0 text-red-300" aria-label="Microphone off" />}
        <span className="truncate">{label || name}</span>
      </div>
      {children}
    </div>
  )
}
