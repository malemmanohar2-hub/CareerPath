import { useState } from 'react'
import { Send } from 'lucide-react'
import Alert from '../Alert'
import Button from '../Button'
import Modal from '../Modal'
import TextArea from '../TextArea'
import { useToast } from '../../context/ToastContext'
import { candidateService } from '../../services/phase9Service'
import { classifyInviteError, defaultInviteMessage, MAX_MESSAGE } from '../../utils/bestFit'

/** The message problem, or null. The server rejects < and > and anything over 500 characters, so say so before sending. */
export function messageProblem(text) {
  if (/[<>]/.test(text)) return 'Please remove < and > from the message.'
  if (text.length > MAX_MESSAGE) return `At most ${MAX_MESSAGE} characters.`
  return null
}

/**
 * Invite one student to the job, with an editable message. Uses the existing invite endpoint.
 * onDone(item, kind) is called with 'invited' | 'applied' once the student's state is known (a 409 "already invited" counts), then the dialog closes.
 */
export default function InviteDialog({ item, jobId, jobTitle, onClose, onDone }) {
  const toast = useToast()
  const [message, setMessage] = useState(() => defaultInviteMessage(item.name, jobTitle))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const problem = messageProblem(message)

  const send = async () => {
    if (problem || busy) return
    setBusy(true)
    setError(null)
    const text = message.trim()
    try {
      await candidateService.invite(item.profileId, { jobId: Number(jobId), ...(text ? { message: text } : {}) })
      toast.success(`Invitation sent to ${item.name}.`)
      onDone(item, 'invited')
      onClose()
    } catch (e) {
      const r = classifyInviteError(e)
      if (r.kind === 'invited') {
        toast.info(`${item.name} has already been invited to this job.`)
        onDone(item, 'invited')
        onClose()
      } else if (r.kind === 'applied') {
        toast.info(`${item.name} has already applied for this job.`)
        onDone(item, 'applied')
        onClose()
      } else {
        toast.error(r.message)
        setError(r.message)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={busy ? () => {} : onClose} title={`Invite ${item.name} to apply`}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={send} loading={busy} disabled={busy || !!problem}><Send className="h-4 w-4" aria-hidden />Send invitation</Button>
        </>
      )}>
      <form onSubmit={(e) => { e.preventDefault(); send() }} noValidate className="space-y-3">
        <p>They get this message by notification and email for <strong className="text-navy-900">{jobTitle}</strong>. Applying is entirely up to them.</p>
        {error && <Alert tone="error">{error}</Alert>}
        <TextArea label="Message" rows={5} value={message} onChange={(e) => setMessage(e.target.value)} error={problem}
          hint={`${message.length}/${MAX_MESSAGE} · Edit it as you like. Leave it empty to send the standard invitation only.`} />
      </form>
    </Modal>
  )
}
