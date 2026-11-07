import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import AuthLayout from '../../layouts/AuthLayout'
import TextField from '../../components/TextField'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import { authService } from '../../services/authService'
import { parseApiError } from '../../services/api'
import { EMAIL_PATTERN } from '../../utils/forms'
import useDocumentTitle from '../../hooks/useDocumentTitle'

export default function ForgotPassword() {
  useDocumentTitle('Forgot password')
  const [message, setMessage] = useState(null)
  const [error, setError] = useState(null)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm()

  const onSubmit = async ({ email }) => {
    setError(null)
    try {
      const res = await authService.forgotPassword(email.trim())
      setMessage(res.message)
    } catch (e) {
      setError(parseApiError(e).message)
    }
  }

  return (
    <AuthLayout title="Forgot your password?" subtitle="Enter your account email and we will send you a reset link.">
      {message ? (
        <Alert tone="success" title="Request received">{message}</Alert>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          {error && <Alert tone="error">{error}</Alert>}
          <TextField label="Email" type="email" autoComplete="email" error={errors.email?.message}
            {...register('email', { required: 'Email is required', pattern: EMAIL_PATTERN })} />
          <Button type="submit" className="w-full" loading={isSubmitting}>Send reset link</Button>
        </form>
      )}
      <p className="mt-6 text-center text-sm"><Link to="/login" className="font-semibold text-sky-600 hover:underline">Back to login</Link></p>
    </AuthLayout>
  )
}
