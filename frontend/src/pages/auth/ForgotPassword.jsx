import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { ArrowLeft, RefreshCw, Mail, CheckCircle2 } from 'lucide-react'
import AuthLayout from '../../layouts/AuthLayout'
import TextField from '../../components/TextField'
import PasswordChecklist from '../../components/PasswordChecklist'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import { authService } from '../../services/authService'
import { parseApiError } from '../../services/api'
import { EMAIL_PATTERN } from '../../utils/forms'
import { passwordValidate } from '../../utils/password'
import useDocumentTitle from '../../hooks/useDocumentTitle'

export default function ForgotPassword() {
  useDocumentTitle('Forgot Password')
  const navigate = useNavigate()
  // 4 clear steps:
  // 1. 'REQUEST_OTP'  -> enter email/phone to receive OTP in email
  // 2. 'VERIFY_OTP'   -> enter the 6-digit OTP from email to verify it
  // 3. 'SET_PASSWORD' -> only once OTP is verified, user gets the chance to change password
  // 4. 'DONE'         -> confirmation and redirect
  const [step, setStep] = useState('REQUEST_OTP')
  const [identifier, setIdentifier] = useState('')
  const [verifiedOtp, setVerifiedOtp] = useState('')
  const [infoMessage, setInfoMessage] = useState(null)
  const [error, setError] = useState(null)
  const [resending, setResending] = useState(false)

  // Form for requesting OTP
  const {
    register: registerRequest,
    handleSubmit: handleSubmitRequest,
    formState: { errors: errorsRequest, isSubmitting: isSubmittingRequest },
  } = useForm({ defaultValues: { identifier: '' } })

  // Form for verifying OTP
  const {
    register: registerVerify,
    handleSubmit: handleSubmitVerify,
    formState: { errors: errorsVerify, isSubmitting: isSubmittingVerify },
  } = useForm({ defaultValues: { otp: '' } })

  // Form for setting new password
  const {
    register: registerPassword,
    handleSubmit: handleSubmitPassword,
    watch: watchPassword,
    formState: { errors: errorsPassword, isSubmitting: isSubmittingPassword },
  } = useForm({ defaultValues: { password: '', confirmPassword: '' } })

  const newPassword = watchPassword('password', '')

  const validateIdentifier = (val) => {
    if (!val || !val.trim()) return 'Email address or mobile number is required'
    const trimmed = val.trim()
    if (trimmed.includes('@')) {
      return EMAIL_PATTERN.value.test(trimmed) || 'Enter a valid email address'
    }
    const digits = trimmed.replace(/[^0-9]/g, '')
    if (digits.length < 7 || digits.length > 15) {
      return 'Enter a valid email address or 10-digit mobile number'
    }
    return true
  }

  // Step 1: Send OTP to Email
  const handleRequestOtp = async ({ identifier: idVal }) => {
    setError(null)
    const cleanId = idVal.trim()
    try {
      const res = await authService.forgotPasswordOtp(cleanId)
      setIdentifier(cleanId)
      setInfoMessage(res.message)
      setStep('VERIFY_OTP')
    } catch (e) {
      setError(parseApiError(e).message)
    }
  }

  // Resend OTP
  const handleResend = async () => {
    if (!identifier) return
    setError(null)
    setResending(true)
    try {
      const res = await authService.forgotPasswordOtp(identifier)
      setInfoMessage(res.message)
    } catch (e) {
      setError(parseApiError(e).message)
    } finally {
      setResending(false)
    }
  }

  // Step 2: Verify the 6-Digit OTP entered by user
  const handleVerifyOtp = async ({ otp }) => {
    setError(null)
    const cleanOtp = otp.trim()
    try {
      await authService.verifyOtp({ identifier, otp: cleanOtp })
      setVerifiedOtp(cleanOtp)
      setInfoMessage('OTP verified successfully! You can now set your new password.')
      setStep('SET_PASSWORD')
    } catch (e) {
      setError(parseApiError(e).message)
    }
  }

  // Step 3: Change Password with verified OTP
  const handleSetPassword = async ({ password, confirmPassword }) => {
    setError(null)
    try {
      const res = await authService.resetPasswordOtp({
        identifier,
        otp: verifiedOtp,
        password,
        confirmPassword,
      })
      setInfoMessage(res.message)
      setStep('DONE')
    } catch (e) {
      setError(parseApiError(e).message)
    }
  }

  return (
    <AuthLayout
      title={
        step === 'DONE'
          ? 'Password Reset Successful'
          : step === 'SET_PASSWORD'
          ? 'Set New Password'
          : step === 'VERIFY_OTP'
          ? 'Enter Verification OTP'
          : 'Forgot your password?'
      }
      subtitle={
        step === 'DONE'
          ? 'Your password has been changed. You can now log in.'
          : step === 'SET_PASSWORD'
          ? `Create a strong new password for ${identifier}.`
          : step === 'VERIFY_OTP'
          ? `Enter the 6-digit OTP sent to your mail for ${identifier}.`
          : 'Enter your registered email address to receive a 6-digit OTP.'
      }
    >
      {/* Step 4: Done */}
      {step === 'DONE' && (
        <div className="space-y-4">
          <Alert tone="success" title="Success!">
            {infoMessage || 'Your password has been reset successfully. Please log in.'}
          </Alert>
          <Button onClick={() => navigate('/login')} className="w-full">
            Proceed to Log In
          </Button>
        </div>
      )}

      {/* Step 3: Set New Password (only accessible after OTP is verified!) */}
      {step === 'SET_PASSWORD' && (
        <div className="space-y-4">
          <Alert tone="success">
            OTP verified! Enter your new password below.
          </Alert>
          {error && <Alert tone="error">{error}</Alert>}

          <form onSubmit={handleSubmitPassword(handleSetPassword)} noValidate className="space-y-4">
            <div>
              <TextField
                label="New Password"
                type="password"
                autoComplete="new-password"
                error={errorsPassword.password?.message}
                {...registerPassword('password', {
                  required: 'Password is required',
                  validate: passwordValidate,
                })}
              />
              <PasswordChecklist password={newPassword} />
            </div>

            <TextField
              label="Confirm New Password"
              type="password"
              autoComplete="new-password"
              error={errorsPassword.confirmPassword?.message}
              {...registerPassword('confirmPassword', {
                required: 'Please confirm your password',
                validate: (v) => v === newPassword || 'Passwords do not match',
              })}
            />

            <Button type="submit" className="w-full" loading={isSubmittingPassword}>
              Change Password
            </Button>
          </form>
        </div>
      )}

      {/* Step 2: Enter & Verify 6-digit OTP from email */}
      {step === 'VERIFY_OTP' && (
        <div className="space-y-4">
          <Alert tone="info" title="Check your email inbox">
            A 6-digit verification OTP has been sent to your registered email address. Please check your inbox (and Spam folder).
          </Alert>
          {error && <Alert tone="error">{error}</Alert>}

          <form onSubmit={handleSubmitVerify(handleVerifyOtp)} noValidate className="space-y-4">
            <TextField
              label="6-Digit OTP"
              type="text"
              maxLength={6}
              autoComplete="one-time-code"
              placeholder="e.g. 123456"
              error={errorsVerify.otp?.message}
              {...registerVerify('otp', {
                required: '6-digit OTP is required',
                pattern: { value: /^[0-9]{6}$/, message: 'OTP must be 6 digits' },
              })}
            />

            <div className="flex items-center justify-between text-xs text-slate-500">
              <button
                type="button"
                onClick={handleResend}
                disabled={resending}
                className="flex items-center gap-1 font-semibold text-sky-600 hover:underline disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${resending ? 'animate-spin' : ''}`} />
                {resending ? 'Resending...' : 'Resend OTP to Email'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep('REQUEST_OTP')
                  setError(null)
                }}
                className="font-medium text-slate-500 hover:underline"
              >
                Use different email
              </button>
            </div>

            <Button type="submit" className="w-full" loading={isSubmittingVerify}>
              Verify OTP
            </Button>
          </form>
        </div>
      )}

      {/* Step 1: Request OTP */}
      {step === 'REQUEST_OTP' && (
        <form onSubmit={handleSubmitRequest(handleRequestOtp)} noValidate className="space-y-4">
          {error && <Alert tone="error">{error}</Alert>}

          <div>
            <TextField
              label="Registered Email (or Mobile Number)"
              type="text"
              autoComplete="email"
              placeholder="you@gmail.com or 9876543210"
              error={errorsRequest.identifier?.message}
              {...registerRequest('identifier', {
                required: 'Email address or mobile number is required',
                validate: validateIdentifier,
              })}
            />
            <p className="mt-1 text-xs text-slate-500">
              We will generate and send a 6-digit verification OTP to your email inbox.
            </p>
          </div>

          <Button type="submit" className="w-full" loading={isSubmittingRequest}>
            Send OTP to Mail
          </Button>
        </form>
      )}

      <p className="mt-6 text-center text-sm">
        <Link to="/login" className="flex items-center justify-center gap-1 font-semibold text-sky-600 hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to login
        </Link>
      </p>
    </AuthLayout>
  )
}
