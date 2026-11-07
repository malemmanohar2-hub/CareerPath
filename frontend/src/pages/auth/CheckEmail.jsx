import { useState } from 'react'
import { Link } from 'react-router-dom'
import { MailCheck } from 'lucide-react'
import Button from '../../components/Button'
import { useToast } from '../../context/ToastContext'
import { authService } from '../../services/authService'
import { parseApiError } from '../../services/api'

/** Shown after a successful registration. */
export default function CheckEmail({ email, message }) {
  const toast = useToast()
  const [loading, setLoading] = useState(false)

  const resend = async () => {
    setLoading(true)
    try {
      await authService.resendVerification(email)
      toast.success('Verification email sent again.')
    } catch (e) {
      toast.error(parseApiError(e).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="card p-8 text-center">
      <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-sky-50 text-sky-600">
        <MailCheck className="h-7 w-7" aria-hidden />
      </span>
      <h2 className="text-xl font-semibold">Check your email</h2>
      <p className="mt-2 text-sm text-slate-600">{message}</p>
      <p className="mt-1 text-sm font-medium text-navy-800">{email}</p>
      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
        <Button variant="secondary" onClick={resend} loading={loading}>Resend email</Button>
        <Link to="/login" className="btn btn-primary">Go to login</Link>
      </div>
    </div>
  )
}
