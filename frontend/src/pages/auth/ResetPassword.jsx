import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import AuthLayout from '../../layouts/AuthLayout'
import TextField from '../../components/TextField'
import PasswordChecklist from '../../components/PasswordChecklist'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import { authService } from '../../services/authService'
import { parseApiError } from '../../services/api'
import { passwordValidate } from '../../utils/password'
import useDocumentTitle from '../../hooks/useDocumentTitle'

export default function ResetPassword() {
  useDocumentTitle('Reset password')
  const [params] = useSearchParams()
  const token = params.get('token')
  const [done, setDone] = useState(null)
  const [error, setError] = useState(null)
  const { register, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm()
  const password = watch('password', '')

  const onSubmit = async (data) => {
    setError(null)
    try {
      const res = await authService.resetPassword({ token, password: data.password, confirmPassword: data.confirmPassword })
      setDone(res.message)
    } catch (e) {
      setError(parseApiError(e).message)
    }
  }

  if (!token) {
    return (
      <AuthLayout title="Reset password">
        <Alert tone="error">This reset link is missing its token. Request a new one.</Alert>
        <p className="mt-6 text-center text-sm"><Link to="/forgot-password" className="font-semibold text-sky-600 hover:underline">Request a new link</Link></p>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Choose a new password" subtitle="You will be signed out of all other devices.">
      {done ? (
        <>
          <Alert tone="success">{done}</Alert>
          <Link to="/login" className="btn btn-primary mt-6 w-full">Go to login</Link>
        </>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          {error && <Alert tone="error">{error} <Link to="/forgot-password" className="font-semibold underline">Request a new link</Link></Alert>}
          <div>
            <TextField label="New password" type="password" autoComplete="new-password" error={errors.password?.message}
              {...register('password', { required: 'Password is required', validate: passwordValidate })} />
            <PasswordChecklist password={password} />
          </div>
          <TextField label="Confirm new password" type="password" autoComplete="new-password" error={errors.confirmPassword?.message}
            {...register('confirmPassword', { required: 'Confirm your password', validate: (v) => v === password || 'Passwords do not match' })} />
          <Button type="submit" className="w-full" loading={isSubmitting}>Reset password</Button>
        </form>
      )}
    </AuthLayout>
  )
}
