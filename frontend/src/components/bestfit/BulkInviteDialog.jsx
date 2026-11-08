import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Send, TriangleAlert } from 'lucide-react'
import Alert from '../Alert'
import Avatar from '../Avatar'
import Button from '../Button'
import Modal from '../Modal'
import { useToast } from '../../context/ToastContext'
import { candidateService } from '../../services/phase9Service'
import { classifyInviteError, defaultInviteMessage, summarizeBulk } from '../../utils/bestFit'

/**
 * "Invite top N": confirm exactly who, send one by one with progress, then report. `people` is the list the page already picked
 * (invitable, eligible students only), so what is shown here is exactly what is sent. onSent(item, kind) flips a row as each one finishes.
 */
export default function BulkInviteDialog({ people, jobId, jobTitle, onClose, onSent }) {
  const toast = useToast()
  const [phase, setPhase] = useState('confirm') // confirm | running | done
  const [done, setDone] = useState(0)
  const [results, setResults] = useState([])
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  const run = async () => {
    setPhase('running')
    const out = []
    for (const person of people) {
      let outcome
      let message = null
      try {
        await candidateService.invite(person.profileId, { jobId: Number(jobId), message: defaultInviteMessage(person.name, jobTitle) })
        outcome = 'sent'
        onSent?.(person, 'invited')
      } catch (e) {
        const r = classifyInviteError(e)
        if (r.kind === 'invited' || r.kind === 'applied') {
          outcome = 'already'
          message = r.message
          onSent?.(person, r.kind)
        } else {
          outcome = 'failed'
          message = r.message
        }
      }
      out.push({ person, outcome, message })
      if (!alive.current) return
      setDone(out.length)
      setResults([...out])
    }
    const s = summarizeBulk(out)
    if (s.failed === 0) toast.success(`Invited ${s.sent} ${s.sent === 1 ? 'student' : 'students'}.`)
    else toast.error(`${s.failed} of ${s.total} invitations could not be sent.`)
    setPhase('done')
  }

  const running = phase === 'running'
  const summary = summarizeBulk(results)
  const failures = results.filter((r) => r.outcome === 'failed')
  const skipped = results.filter((r) => r.outcome === 'already')

  return (
    <Modal open onClose={running ? () => {} : onClose} title={phase === 'done' ? 'Invitations finished' : `Invite ${people.length} ${people.length === 1 ? 'student' : 'students'}?`}
      footer={phase === 'confirm' ? (
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={run}><Send className="h-4 w-4" aria-hidden />Send {people.length} {people.length === 1 ? 'invitation' : 'invitations'}</Button>
        </>
      ) : phase === 'running' ? (
        <Button variant="secondary" disabled>Sending...</Button>
      ) : <Button onClick={onClose}>Done</Button>}>
      {phase === 'confirm' && (
        <div className="space-y-3">
          <p>These students will be invited to apply for <strong className="text-navy-900">{jobTitle}</strong>, one by one, with a short standard message. Students who were already invited, have already applied or are not eligible are never included.</p>
          <ol className="max-h-60 space-y-2 overflow-y-auto" aria-label="Students to invite">
            {people.map((p, i) => (
              <li key={p.profileId} className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2">
                <span className="w-5 text-center text-xs font-bold text-slate-500" aria-hidden>{i + 1}</span>
                <Avatar name={p.name} size="sm" rounded="full" />
                <span className="min-w-0 flex-1 truncate font-medium text-navy-900">{p.name}</span>
                <span className="text-xs text-slate-500">Score {p.score}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {phase !== 'confirm' && (
        <div className="space-y-3">
          <div>
            <div className="mb-1.5 flex justify-between text-sm"><span className="font-medium text-slate-700" role="status">{running ? `Sending ${Math.min(done + 1, people.length)} of ${people.length}...` : 'All done'}</span><span className="text-slate-500">{done}/{people.length}</span></div>
            <div className="h-2.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label="Invitation progress" aria-valuemin={0} aria-valuemax={people.length} aria-valuenow={done}>
              <div className="h-full rounded-full bg-sky-500 transition-all motion-reduce:transition-none" style={{ width: `${people.length ? (done / people.length) * 100 : 0}%` }} />
            </div>
          </div>
          {phase === 'done' && (
            <>
              <p className="flex items-center gap-2 font-medium text-emerald-700"><CheckCircle2 className="h-4 w-4" aria-hidden />{summary.sent} {summary.sent === 1 ? 'invitation' : 'invitations'} sent</p>
              {skipped.length > 0 && <p>{skipped.length} skipped: already invited or already applied.</p>}
              {failures.length > 0 && (
                <Alert tone="error" title={`${failures.length} could not be sent`}>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    {failures.map((f) => <li key={f.person.profileId}><strong>{f.person.name}</strong>: {f.message}</li>)}
                  </ul>
                  <p className="mt-1 flex items-center gap-1.5 text-xs"><TriangleAlert className="h-3.5 w-3.5" aria-hidden />You can invite them one by one from the list.</p>
                </Alert>
              )}
            </>
          )}
        </div>
      )}
    </Modal>
  )
}
