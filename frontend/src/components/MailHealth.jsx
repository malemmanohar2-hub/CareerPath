import { useState } from 'react'
import { CheckCircle2, KeyRound, Send, Server, TerminalSquare, User, XCircle } from 'lucide-react'
import Badge from './Badge'
import Button from './Button'
import Alert from './Alert'
import { Skeleton } from './Skeleton'
import useAsync from '../hooks/useAsync'
import { adminService } from '../services/adminService'
import { parseApiError } from '../services/api'

function Fact({ icon: Icon, label, children }) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500"><Icon className="h-4 w-4" aria-hidden /></span>
      <div className="min-w-0"><dt className="text-xs text-slate-500">{label}</dt><dd className="truncate text-sm font-semibold text-navy-900">{children}</dd></div>
    </div>
  )
}

/** Admin: how the mail server is configured, and a button that sends one real message to prove it works. */
export default function MailHealth() {
  const { data: cfg, loading, error, reload } = useAsync(adminService.mailConfig)
  const [to, setTo] = useState('')
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState(null) // { delivered, message, to } | { failed: message }

  const send = async (e) => {
    e.preventDefault()
    setSending(true)
    setResult(null)
    try {
      const r = await adminService.sendTestEmail(to.trim())
      setResult({ delivered: !!r.delivered, message: r.message, to: r.to })
    } catch (err) {
      setResult({ delivered: false, message: parseApiError(err).message })
    } finally {
      setSending(false)
    }
  }

  const live = cfg?.mode === 'SMTP'
  const passwordOk = !!cfg && cfg.passwordSet && cfg.passwordLooksValid

  return (
    <section className="card mb-6 p-5 sm:p-6" aria-labelledby="mail-health-h">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="mail-health-h" className="flex items-center gap-2 text-base font-semibold"><Server className="h-4 w-4 text-sky-500" aria-hidden /> Delivery status</h2>
        {cfg && <Badge tone={live ? (cfg.ready ? 'success' : 'warning') : 'warning'}>{live ? 'SMTP live' : 'Dev mode'}</Badge>}
      </div>

      {loading && <div role="status" aria-label="Loading delivery status" className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"><Skeleton className="h-10" /><Skeleton className="h-10" /><Skeleton className="h-10" /><Skeleton className="h-10" /></div>}
      {error && (
        <Alert tone="error" className="mt-4">
          <p>Could not read the mail settings. {error}</p>
          <Button variant="secondary" className="mt-2 !py-1" onClick={reload}>Try again</Button>
        </Alert>
      )}

      {cfg && (
        <>
          <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Fact icon={Server} label="Host">{cfg.host ? `${cfg.host}${cfg.port ? `:${cfg.port}` : ''}` : 'Not set'}</Fact>
            <Fact icon={User} label="Username">{cfg.username || 'Not set'}</Fact>
            <Fact icon={KeyRound} label="App password">
              {passwordOk
                ? <span className="inline-flex items-center gap-1.5 text-emerald-700"><CheckCircle2 className="h-4 w-4" aria-hidden /> Looks valid</span>
                : <span className="inline-flex items-center gap-1.5 text-red-600"><XCircle className="h-4 w-4" aria-hidden /> {cfg.passwordSet ? 'Needs attention' : 'Not set'}</span>}
            </Fact>
            <Fact icon={TerminalSquare} label="From">{cfg.from || 'Not set'}</Fact>
          </dl>
          {cfg.hint && <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">{cfg.hint}</p>}

          <form onSubmit={send} className="mt-4 flex flex-wrap items-end gap-3" noValidate>
            <div className="min-w-[14rem] flex-1">
              <label htmlFor="test-mail-to" className="field-label">Send test email to (optional)</label>
              <input id="test-mail-to" type="email" inputMode="email" autoComplete="off" className="field-input" placeholder="Leave blank to use your own address"
                value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
            <Button type="submit" loading={sending}><Send className="h-4 w-4" aria-hidden /> Send test email</Button>
          </form>

          <div aria-live="polite" className="mt-3">
            {result && (
              <Alert tone={result.delivered ? 'success' : 'warning'} title={result.delivered ? 'Delivered' : 'Not delivered'}>
                {result.message}
              </Alert>
            )}
          </div>
        </>
      )}
    </section>
  )
}
