import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, XCircle } from 'lucide-react'
import AuthLayout from '../../layouts/AuthLayout'
import Spinner from '../../components/Spinner'
import { authService } from '../../services/authService'
import { parseApiError } from '../../services/api'
import useDocumentTitle from '../../hooks/useDocumentTitle'

export default function VerifyEmail() {
  useDocumentTitle('Verify email')
  const [params] = useSearchParams()
  const token = params.get('token')
  const [state, setState] = useState(token ? { status: 'loading' } : { status: 'error', message: 'This link is missing its token.' })
  const started = useRef(false)

  useEffect(() => {
    if (!token || started.current) return
    started.current = true // React StrictMode runs effects twice in dev; verify only once
    authService.verifyEmail(token)
      .then((r) => setState({ status: 'ok', message: r.message }))
      .catch((e) => setState({ status: 'error', message: parseApiError(e).message }))
  }, [token])

  return (
    <AuthLayout title="Email verification">
      <div className="card p-8 text-center">
        {state.status === 'loading' && (
          <div role="status" className="flex flex-col items-center gap-3 text-slate-600">
            <Spinner className="h-8 w-8 text-navy-600" /> Verifying your email...
          </div>
        )}
        {state.status === 'ok' && (
          <>
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" aria-hidden />
            <p className="mt-3 font-semibold text-navy-900">{state.message}</p>
            <Link to="/login" className="btn btn-primary mt-6">Continue to login</Link>
          </>
        )}
        {state.status === 'error' && (
          <>
            <XCircle className="mx-auto h-12 w-12 text-red-500" aria-hidden />
            <p className="mt-3 font-semibold text-navy-900">{state.message}</p>
            <p className="mt-1 text-sm text-slate-500">Log in to request a new verification email.</p>
            <Link to="/login" className="btn btn-primary mt-6">Go to login</Link>
          </>
        )}
      </div>
    </AuthLayout>
  )
}
