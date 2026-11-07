import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { KeyRound, Mail, ShieldCheck } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import TextField from '../components/TextField'
import PasswordChecklist from '../components/PasswordChecklist'
import Button from '../components/Button'
import Alert from '../components/Alert'
import Badge from '../components/Badge'
import EmailPreferences from '../components/EmailPreferences'
import useDocumentTitle from '../hooks/useDocumentTitle'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { accountService } from '../services/studentService'
import { parseApiError } from '../services/api'
import { applyFieldErrors } from '../utils/forms'
import { passwordValidate } from '../utils/password'
import { ROLE_LABEL } from '../utils/constants'

/** Shared by every role: account details and password change. */
export default function AccountSettings() {
  useDocumentTitle('Account settings')
  const { user } = useAuth()
  const toast = useToast()
  const [error, setError] = useState(null)
  const { register, handleSubmit, watch, reset, setError: setFieldError, formState: { errors, isSubmitting } } = useForm()
  const newPassword = watch('newPassword', '')

  const onSubmit = async (v) => {
    setError(null)
    try {
      await accountService.changePassword(v)
      toast.success('Password changed. Your other devices have been signed out.')
      reset()
    } catch (e) {
      const err = parseApiError(e)
      if (!applyFieldErrors(setFieldError, err.fieldErrors, ['currentPassword', 'newPassword', 'confirmPassword'])) setError(err.message)
    }
  }

  return (
    <>
      <PageHeader title="Account settings" subtitle="Manage your sign-in details and email preferences." />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <section className="card p-6 lg:col-span-2" aria-labelledby="acct-h">
          <h2 id="acct-h" className="text-base font-semibold">Your account</h2>
          <dl className="mt-4 space-y-4 text-sm">
            <div className="flex items-center gap-3"><Mail className="h-4 w-4 text-slate-400" aria-hidden /><div><dt className="text-xs text-slate-500">Email</dt><dd className="font-medium text-navy-900">{user.email}</dd></div></div>
            <div className="flex items-center gap-3"><ShieldCheck className="h-4 w-4 text-slate-400" aria-hidden /><div><dt className="text-xs text-slate-500">Role</dt><dd><Badge tone="info">{ROLE_LABEL[user.role]}</Badge></dd></div></div>
          </dl>
        </section>

        <section className="card p-6 lg:col-span-3" aria-labelledby="pw-h">
          <h2 id="pw-h" className="flex items-center gap-2 text-base font-semibold"><KeyRound className="h-4 w-4 text-sky-500" aria-hidden /> Change password</h2>
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-4 space-y-4">
            {error && <Alert tone="error">{error}</Alert>}
            <TextField label="Current password" type="password" autoComplete="current-password" error={errors.currentPassword?.message}
              {...register('currentPassword', { required: 'Enter your current password' })} />
            <div>
              <TextField label="New password" type="password" autoComplete="new-password" error={errors.newPassword?.message}
                {...register('newPassword', { required: 'Enter a new password', validate: passwordValidate })} />
              <PasswordChecklist password={newPassword} />
            </div>
            <TextField label="Confirm new password" type="password" autoComplete="new-password" error={errors.confirmPassword?.message}
              {...register('confirmPassword', { required: 'Confirm your new password', validate: (v) => v === newPassword || 'Passwords do not match' })} />
            <Button type="submit" loading={isSubmitting}>Update password</Button>
          </form>
        </section>

        <EmailPreferences role={user.role} />
      </div>
    </>
  )
}
