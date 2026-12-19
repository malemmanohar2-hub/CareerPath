import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { Building2, GraduationCap, ShieldCheck } from 'lucide-react'
import AuthLayout from '../../layouts/AuthLayout'
import TextField from '../../components/TextField'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { authService } from '../../services/authService'
import { parseApiError } from '../../services/api'
import { EMAIL_PATTERN } from '../../utils/forms'
import { ROLE_HOME } from '../../utils/constants'
import useDocumentTitle from '../../hooks/useDocumentTitle'

const TABS = [
  { role: 'STUDENT', label: 'Student', icon: GraduationCap },
  { role: 'RECRUITER', label: 'Recruiter', icon: Building2 },
  { role: 'ADMIN', label: 'Placement Officer', icon: ShieldCheck },
]

export default function Login() {
  useDocumentTitle('Log in')
  const { login } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const [role, setRole] = useState('STUDENT')
  const [error, setError] = useState(null)
  const [needsVerification, setNeedsVerification] = useState(false)
  const [resending, setResending] = useState(false)
  const { register, handleSubmit, getValues, formState: { errors, isSubmitting } } = useForm({
    defaultValues: { email: '', password: '' },
  })

  const validateIdentifier = (val) => {
    if (!val || !val.trim()) return 'Email or mobile number is required'
    const trimmed = val.trim()
    if (trimmed.includes('@')) {
      return EMAIL_PATTERN.value.test(trimmed) || 'Enter a valid email address'
    }
    const digits = trimmed.replace(/[^0-9]/g, '')
    if (digits.length < 7 || digits.length > 15) {
      return 'Enter a valid 10-digit mobile number or email address'
    }
    return true
  }

  const onSubmit = async ({ email, password }) => {
    setError(null)
    setNeedsVerification(false)
    try {
      const user = await login({ email: email.trim(), password, role })
      const from = location.state?.from
      const target = from && from.startsWith(ROLE_HOME[user.role]) ? from : ROLE_HOME[user.role]
      navigate(target, { replace: true })
    } catch (e) {
      const err = parseApiError(e)
      setError(err.message)
      setNeedsVerification(err.status === 403 && /verify your email/i.test(err.message))
    }
  }

  const resend = async () => {
    const email = getValues('email')
    if (!email) return
    setResending(true)
    try {
      await authService.resendVerification(email.trim())
      toast.success('If the account exists, a new verification email is on its way.')
    } catch (e) {
      toast.error(parseApiError(e).message)
    } finally {
      setResending(false)
    }
  }

  return (
    <AuthLayout title="Welcome back" subtitle="Log in to your CampusHire account.">
      <div role="tablist" aria-label="Login as" className="mb-6 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
        {TABS.map(({ role: r, label, icon: Icon }) => (
          <button
            key={r}
            type="button"
            role="tab"
            aria-selected={role === r}
            onClick={() => setRole(r)}
            className={`flex flex-col items-center gap-1 rounded-lg px-2 py-2 text-xs font-semibold transition-colors sm:flex-row sm:justify-center sm:gap-1.5 sm:text-sm ${
              role === r ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500 hover:text-navy-800'}`}
          >
            <Icon className="h-4 w-4" aria-hidden /> {label}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        {error && (
          <Alert tone="error">
            {error}
            {needsVerification && (
              <button type="button" onClick={resend} disabled={resending} className="ml-1 font-semibold underline">
                {resending ? 'Sending...' : 'Resend verification email'}
              </button>
            )}
          </Alert>
        )}
        <TextField
          label="Email or Mobile Number"
          type="text"
          autoComplete="username"
          placeholder="you@college.edu or 9876543210"
          error={errors.email?.message}
          {...register('email', { required: 'Email or mobile number is required', validate: validateIdentifier })}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          error={errors.password?.message}
          {...register('password', { required: 'Password is required' })}
        />
        <div className="text-right">
          <Link to="/forgot-password" className="text-sm font-medium text-sky-600 hover:underline">Forgot password?</Link>
        </div>
        <Button type="submit" className="w-full" loading={isSubmitting}>Log in</Button>
      </form>

      {role !== 'ADMIN' ? (
        <p className="mt-6 text-center text-sm text-slate-600">
          New to CampusHire?{' '}
          <Link to={role === 'RECRUITER' ? '/register/recruiter' : '/register/student'} className="font-semibold text-sky-600 hover:underline">
            Create {role === 'RECRUITER' ? 'a recruiter' : 'a student'} account
          </Link>
        </p>
      ) : (
        <p className="mt-6 text-center text-xs text-slate-500">Placement officer accounts are created by the system administrator.</p>
      )}
    </AuthLayout>
  )
}

