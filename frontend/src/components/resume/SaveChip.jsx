import { CircleAlert, CircleCheck, CloudOff, LoaderCircle, PencilLine } from 'lucide-react'

/** The autosave state: "Saving…", "All changes saved", or a button "Could not save – Retry". Announced politely. */
export default function SaveChip({ status, everSaved, savedAt, onRetry }) {
  const base = 'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold'
  let body
  if (status === 'error') {
    body = (
      <button type="button" onClick={onRetry} className={`${base} bg-red-100 text-red-700 transition-colors hover:bg-red-200`}>
        <CloudOff className="h-3.5 w-3.5" aria-hidden /> Could not save &ndash; Retry
      </button>
    )
  } else if (status === 'saving') {
    body = <span className={`${base} bg-sky-100 text-sky-700`}><LoaderCircle className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> Saving&hellip;</span>
  } else if (status === 'dirty') {
    body = <span className={`${base} bg-amber-100 text-amber-800`}><PencilLine className="h-3.5 w-3.5" aria-hidden /> Unsaved changes</span>
  } else if (status === 'saved' || everSaved) {
    body = (
      <span className={`${base} bg-emerald-100 text-emerald-700`} title={savedAt ? `Saved at ${savedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : undefined}>
        <CircleCheck className="h-3.5 w-3.5" aria-hidden /> All changes saved
      </span>
    )
  } else {
    body = <span className={`${base} bg-slate-100 text-slate-600`}><CircleAlert className="h-3.5 w-3.5" aria-hidden /> Not saved yet</span>
  }
  return <div role="status" aria-live="polite">{body}</div>
}
