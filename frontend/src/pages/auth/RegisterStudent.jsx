import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import AuthLayout from '../../layouts/AuthLayout'
import TextField from '../../components/TextField'
import SelectField from '../../components/SelectField'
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
import { ACADEMIC_YEARS, DEPARTMENTS } from '../../utils/constants'
import useDocumentTitle from '../../hooks/useDocumentTitle'

const FIELDS = ['fullName', 'email', 'rollNumber', 'collegeName', 'department', 'academicYear', 'phone', 'password', 'confirmPassword']

export default function RegisterStudent() {
  useDocumentTitle('Student registration')
  const navigate = useNavigate()
  const toast = useToast()
  const [done, setDone] = useState(null)
  const [error, setError] = useState(null)
  const { register, handleSubmit, watch, setError: setFieldError, formState: { errors, isSubmitting } } = useForm({
    defaultValues: { department: '', academicYear: '' },
  })
  const password = watch('password', '')

  const onSubmit = async (data) => {
    setError(null)
    try {
      const payload = { ...data, email: data.email.trim(), academicYear: Number(data.academicYear) }
      const res = await authService.registerStudent(payload)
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
    <AuthLayout wide title="Create your student account" subtitle="Register with your college details. Your enrolment is verified by the placement office.">
      <RegisterTabs active="student" />
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField label="Full name" autoComplete="name" error={errors.fullName?.message}
            {...register('fullName', { required: 'Full name is required', minLength: { value: 2, message: 'Too short' }, maxLength: { value: 120, message: 'Too long' }, pattern: NO_HTML })} />
          <TextField label="College email" type="email" autoComplete="email" error={errors.email?.message}
            {...register('email', { required: 'Email is required', pattern: EMAIL_PATTERN })} />
          <TextField label="Roll number" error={errors.rollNumber?.message}
            {...register('rollNumber', { required: 'Roll number is required', maxLength: { value: 40, message: 'Too long' }, pattern: { value: /^[A-Za-z0-9._/-]+$/, message: 'Letters, numbers, . _ / - only' } })} />
          <TextField label="College name" error={errors.collegeName?.message}
            {...register('collegeName', { required: 'College name is required', maxLength: { value: 150, message: 'Too long' }, pattern: NO_HTML })} />
          <SelectField label="Department" placeholder="Select department" options={DEPARTMENTS} error={errors.department?.message}
            {...register('department', { required: 'Select your department' })} />
          <SelectField label="Academic year" placeholder="Select year" options={ACADEMIC_YEARS} error={errors.academicYear?.message}
            {...register('academicYear', { required: 'Select your academic year' })} />
          <TextField label="Contact number" type="tel" autoComplete="tel" className="sm:col-span-2" error={errors.phone?.message}
            {...register('phone', { required: 'Contact number is required', pattern: PHONE_PATTERN })} />
          <div className="sm:col-span-2">
            <TextField label="Password" type="password" autoComplete="new-password" error={errors.password?.message}
              {...register('password', { required: 'Password is required', validate: passwordValidate })} />
            <PasswordChecklist password={password} />
          </div>
          <TextField label="Confirm password" type="password" autoComplete="new-password" className="sm:col-span-2" error={errors.confirmPassword?.message}
            {...register('confirmPassword', { required: 'Confirm your password', validate: (v) => v === password || 'Passwords do not match' })} />
        </div>
        <Button type="submit" className="w-full" loading={isSubmitting}>Create account</Button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-600">
        Already registered? <Link to="/login" className="font-semibold text-sky-600 hover:underline">Log in</Link>
      </p>
    </AuthLayout>
  )
}
