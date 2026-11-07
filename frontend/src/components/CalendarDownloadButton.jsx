import { useState } from 'react'
import { CalendarPlus, Download } from 'lucide-react'
import Button from './Button'
import { useToast } from '../context/ToastContext'
import { calendarService } from '../services/calendarService'
import { downloadErrorMessage, downloadIcs, interviewFilename, scheduleFilename } from '../utils/calendarExport'

/**
 * Downloads an .ics file. `interviewId` = that one interview ("Add to calendar"); without it the caller's whole schedule.
 * Errors (404 for someone else's interview, a dropped connection) show in the usual toast.
 */
export default function CalendarDownloadButton({ interviewId, variant = 'secondary', className = '', children }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const single = interviewId != null

  const run = async () => {
    setBusy(true)
    try {
      const blob = single ? await calendarService.interview(interviewId) : await calendarService.mine()
      downloadIcs(blob, single ? interviewFilename(interviewId) : scheduleFilename())
      toast.success(single ? 'Added to a calendar file. Open it to save the interview in your calendar.' : 'Your schedule was downloaded as an .ics file.')
    } catch (e) {
      toast.error(await downloadErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const Icon = single ? CalendarPlus : Download
  return (
    <Button variant={variant} className={className} onClick={run} loading={busy}>
      {!busy && <Icon className="h-4 w-4" aria-hidden />}
      {children || (single ? 'Add to calendar' : 'Download my schedule (.ics)')}
    </Button>
  )
}
