import { useEffect, useState } from 'react'
import { Bookmark } from 'lucide-react'
import { studentJobService } from '../services/jobService'
import { parseApiError } from '../services/api'
import { useToast } from '../context/ToastContext'

/**
 * Bookmark toggle. It flips at once and goes back if the server refuses, so it always shows the truth.
 * `variant="icon"` is a small round button for cards; `variant="button"` is a labelled button for the detail page.
 */
export default function SaveJobButton({ jobId, title, saved = false, onChange, variant = 'icon' }) {
  const toast = useToast()
  const [on, setOn] = useState(!!saved)
  const [busy, setBusy] = useState(false)
  useEffect(() => { setOn(!!saved) }, [saved])

  const toggle = async () => {
    if (busy) return
    const next = !on
    setBusy(true)
    setOn(next)
    try {
      if (next) await studentJobService.save(jobId)
      else await studentJobService.unsave(jobId)
      toast.success(next ? 'Job saved.' : 'Removed from saved jobs.')
      onChange?.(next)
    } catch (e) {
      setOn(!next)
      toast.error(parseApiError(e).message)
    } finally {
      setBusy(false)
    }
  }

  const label = on ? `Remove ${title || 'this job'} from saved jobs` : `Save ${title || 'this job'}`
  if (variant === 'button') {
    return (
      <button type="button" onClick={toggle} aria-pressed={on} disabled={busy} className="btn btn-secondary w-full">
        <Bookmark className={`h-4 w-4 ${on ? 'fill-sky-500 text-sky-500' : ''}`} aria-hidden />
        {on ? 'Saved' : 'Save job'}
      </button>
    )
  }
  return (
    <button
      type="button" onClick={toggle} aria-pressed={on} aria-label={label} title={on ? 'Saved. Click to remove.' : 'Save for later'} disabled={busy}
      className="shrink-0 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-sky-600 disabled:opacity-60"
    >
      <Bookmark className={`h-[18px] w-[18px] ${on ? 'fill-sky-500 text-sky-500' : ''}`} aria-hidden />
    </button>
  )
}
