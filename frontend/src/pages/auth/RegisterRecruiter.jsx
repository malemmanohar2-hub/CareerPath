import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import AuthLayout from '../../layouts/AuthLayout'
import TextField from '../../components/TextField'
import PasswordChecklist from '../../components/PasswordChecklist'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import CheckEmail from './CheckEmail'
import RegisterTabs from './RegisterTabs'
import { authService } from '../../services/authService'
import { parseApiError } from '../../services/api'
import { useToast } from '../../context/ToastContext'
import { applyFieldErrors, EMAIL_PATTERN, PHONE_PATTERN, NO_HTML } from '../../utils/forms'
import { passwordValidate } from '../../utils/password'
import useDocumentTitle from '../../hooks/useDocumentTitle'

const FIELDS = ['fullName', 'companyName', 'designation', 'email', 'companyWebsite', 'phone', 'password', 'confirmPassword']

export default function RegisterRecruiter() {
  useDocumentTitle('Recruiter registration')
  const navigate = useNavigate()
  const toast = useToast()
  const [done, setDone] = useState(null)
  const [error, setError] = useState(null)
  const { register, handleSubmit, watch, setError: setFieldError, formState: { errors, isSubmitting } } = useForm()
  const password = watch('password', '')

  const onSubmit = async (data) => {
    setError(null)
    try {
      const payload = { ...data, email: data.email.trim(), companyWebsite: data.companyWebsite.trim() }
      const res = await authService.registerRecruiter(payload)
      toast.success(res.message || 'Registration successful! Please log in.')
      navigate('/login')
    } catch (e) {
      const err = parseApiError(e)
      const applied = applyFieldErrors(setFieldError, err.fieldErrors, FIELDS)
      if (!applied || err.status !== 400) setError(err.message)
    }
  }

  if (done) {
    return <AuthLayout title="Almost there"><CheckEmail email={done.email} message={done.message} /></AuthLayout>
  }

  return (
    <AuthLayout wide title="Register your company" subtitle="Use your official company email. The placement office reviews every company before jobs can be posted.">
      <RegisterTabs active="recruiter" />
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField label="Full name" autoComplete="name" error={errors.fullName?.message}
            {...register('fullName', { required: 'Full name is required', minLength: { value: 2, message: 'Too short' }, pattern: NO_HTML })} />
          <TextField label="Designation" error={errors.designation?.message}
            {...register('designation', { required: 'Designation is required', maxLength: { value: 100, message: 'Too long' }, pattern: NO_HTML })} />
          <TextField label="Company name" error={errors.companyName?.message}
            {...register('companyName', { required: 'Company name is required', maxLength: { value: 150, message: 'Too long' }, pattern: NO_HTML })} />
          <TextField label="Company website" type="url" placeholder="https://example.com" error={errors.companyWebsite?.message}
            {...register('companyWebsite', { required: 'Website is required', pattern: { value: /^https?:\/\/[^\s<>]+$/, message: 'Must start with http:// or https://' } })} />
          <TextField label="Official company email" type="email" autoComplete="email" hint="Personal addresses such as Gmail are not accepted." error={errors.email?.message}
            {...register('email', { required: 'Email is required', pattern: EMAIL_PATTERN })} />
          <TextField label="Contact number" type="tel" autoComplete="tel" error={errors.phone?.message}
            {...register('phone', { required: 'Contact number is required', pattern: PHONE_PATTERN })} />
          <div className="sm:col-span-2">
            <TextField label="Password" type="password" autoComplete="new-password" error={errors.password?.message}
              {...register('password', { required: 'Password is required', validate: passwordValidate })} />
            <PasswordChecklist password={password} />
          </div>
          <TextField label="Confirm password" type="password" autoComplete="new-password" className="sm:col-span-2" error={errors.confirmPassword?.message}
            {...register('confirmPassword', { required: 'Confirm your password', validate: (v) => v === password || 'Passwords do not match' })} />
        </div>
        <Button type="submit" className="w-full" loading={isSubmitting}>Register company</Button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-600">
        Already registered? <Link to="/login" className="font-semibold text-sky-600 hover:underline">Log in</Link>
      </p>
    </AuthLayout>
  )
}
