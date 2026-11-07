import { useEffect, useMemo, useState } from 'react'
import PageHeader from '../../components/PageHeader'
import LoadState from '../../components/LoadState'
import Alert from '../../components/Alert'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { settingsService } from '../../services/phase9Service'
import { parseApiError } from '../../services/api'

const REGISTRATION_WARNINGS = {
  'registration.students.open': 'as students',
  'registration.recruiters.open': 'as recruiters',
}

/** How a setting's value is held in the form: always a string, booleans as 'true' / 'false'. */
export function normalise(setting, value) {
  if (setting.type === 'BOOLEAN') return String(value).trim().toLowerCase() === 'true' ? 'true' : 'false'
  return String(value ?? '').trim()
}

/** Client-side mirror of the server's rules. Returns an error message or null. */
export function validateSetting(setting, raw) {
  const v = normalise(setting, raw)
  if (setting.type === 'INT') {
    const hasMin = setting.min != null
    const hasMax = setting.max != null
    const range = hasMin && hasMax ? `between ${setting.min} and ${setting.max}` : hasMin ? `of at least ${setting.min}` : hasMax ? `of at most ${setting.max}` : ''
    const msg = `Enter a whole number${range ? ` ${range}` : ''}`
    if (!/^-?\d+$/.test(v)) return msg
    const n = Number(v)
    if ((hasMin && n < setting.min) || (hasMax && n > setting.max)) return msg
    return null
  }
  if (setting.type === 'TEXT') {
    if (setting.max != null && v.length > setting.max) return `At most ${setting.max} characters`
    if (/[<>]/.test(v)) return 'Must not contain < or >'
  }
  return null
}

const toMap = (list) => Object.fromEntries(list.map((s) => [s.key, normalise(s, s.value)]))

function SettingControl({ setting, value, error, onChange, describedBy }) {
  const id = `setting-${setting.key}`
  if (setting.type === 'BOOLEAN') {
    return (
      <input id={id} type="checkbox" role="switch" checked={value === 'true'} onChange={(e) => onChange(e.target.checked ? 'true' : 'false')}
        aria-describedby={describedBy} className="h-5 w-5 shrink-0 rounded border-slate-300" />
    )
  }
  if (setting.type === 'INT') {
    return (
      <input id={id} type="number" inputMode="numeric" step="1" min={setting.min ?? undefined} max={setting.max ?? undefined} value={value}
        onChange={(e) => onChange(e.target.value)} aria-invalid={error ? 'true' : 'false'} aria-describedby={describedBy} className="field-input !w-40" />
    )
  }
  const long = (setting.max ?? 0) > 200
  const common = { id, value, maxLength: setting.max ?? undefined, onChange: (e) => onChange(e.target.value), 'aria-invalid': error ? 'true' : 'false', 'aria-describedby': describedBy }
  return long ? <textarea rows={4} className="field-input resize-y" {...common} /> : <input type="text" className="field-input" {...common} />
}

/** Placement office: switches and limits for the whole portal. */
export default function Settings() {
  useDocumentTitle('Settings')
  const toast = useToast()
  const { data, loading, error, reload } = useAsync(settingsService.adminList)
  const [settings, setSettings] = useState([])
  const [values, setValues] = useState({})
  const [saving, setSaving] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [banner, setBanner] = useState(null)
  const [serverErrors, setServerErrors] = useState({})

  const adopt = (list) => { setSettings(list); setValues(toMap(list)); setSubmitted(false); setBanner(null); setServerErrors({}) }
  useEffect(() => { if (data) adopt(data) }, [data])

  const initial = useMemo(() => toMap(settings), [settings])
  const changedKeys = settings.filter((s) => normalise(s, values[s.key]) !== initial[s.key]).map((s) => s.key)
  const errors = Object.fromEntries(settings.map((s) => [s.key, serverErrors[s.key] || (changedKeys.includes(s.key) ? validateSetting(s, values[s.key]) : null)]))
  const hasErrors = Object.values(errors).some(Boolean)

  const set = (key, v) => { setValues((o) => ({ ...o, [key]: v })); setBanner(null); setServerErrors((e) => (e[key] ? { ...e, [key]: undefined } : e)) }

  const save = async () => {
    setSubmitted(true)
    if (hasErrors || changedKeys.length === 0) return
    setSaving(true)
    setBanner(null)
    try {
      const byKey = Object.fromEntries(settings.map((s) => [s.key, s]))
      const body = Object.fromEntries(changedKeys.map((k) => [k, normalise(byKey[k], values[k])]))
      const list = await settingsService.adminUpdate(body)
      adopt(list)
      toast.success('Settings saved.')
    } catch (e) {
      const err = parseApiError(e)
      const known = new Set(settings.map((s) => s.key))
      const mapped = Object.fromEntries(err.fieldErrors.filter((f) => known.has(f.field)).map((f) => [f.field, f.message]))
      setServerErrors(mapped)
      setBanner(err.message)
    } finally {
      setSaving(false)
    }
  }

  const discard = () => { setValues(initial); setSubmitted(false); setBanner(null); setServerErrors({}) }
  const switchedOff = settings.filter((s) => REGISTRATION_WARNINGS[s.key] && values[s.key] === 'false')

  return (
    <>
      <PageHeader title="Settings" subtitle="Switches and limits for the whole portal. Changes apply to everyone as soon as you save." />
      <LoadState loading={loading && !data} error={error} onRetry={reload}>
        <form onSubmit={(e) => { e.preventDefault(); save() }} noValidate>
          {switchedOff.map((s) => (
            <Alert key={s.key} tone="warning" className="mb-3">&quot;{s.label}&quot; is switched off, so new people cannot sign up {REGISTRATION_WARNINGS[s.key]}. People who already have an account are not affected.</Alert>
          ))}
          {banner && <Alert tone="error" title="Nothing was saved" className="mb-3">{banner}</Alert>}
          {submitted && hasErrors && !banner && <Alert tone="error" className="mb-3">Fix the highlighted settings, then save again.</Alert>}

          <ul className="card divide-y divide-slate-100">
            {settings.map((s) => {
              const id = `setting-${s.key}`
              const changed = changedKeys.includes(s.key)
              const atDefault = values[s.key] === normalise(s, s.defaultValue)
              const err = errors[s.key]
              const describedBy = [`${id}-desc`, err ? `${id}-err` : null].filter(Boolean).join(' ')
              return (
                <li key={s.key} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <label htmlFor={id} className="font-medium text-navy-900">{s.label}</label>
                      {s.customised && <Badge tone="info">Customised</Badge>}
                      {changed && <Badge tone="warning">Unsaved change</Badge>}
                    </div>
                    <p id={`${id}-desc`} className="mt-1 text-sm text-slate-500">{s.description}</p>
                    {s.type === 'INT' && (s.min != null || s.max != null) && <p className="mt-1 text-xs text-slate-500">Allowed: {s.min ?? 'any'} to {s.max ?? 'any'}</p>}
                    {err && <p id={`${id}-err`} role="alert" className="field-error">{err}</p>}
                  </div>
                  <div className="flex flex-col items-start gap-2 sm:items-end">
                    <SettingControl setting={s} value={values[s.key] ?? ''} error={err} onChange={(v) => set(s.key, v)} describedBy={describedBy} />
                    {!atDefault && (
                      <Button type="button" variant="ghost" className="!px-2 !py-1 text-xs" onClick={() => set(s.key, normalise(s, s.defaultValue))} aria-label={`Reset to default: ${s.label}`}>
                        Reset to default
                      </Button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button type="submit" loading={saving} disabled={changedKeys.length === 0}>Save changes</Button>
            <Button type="button" variant="ghost" onClick={discard} disabled={changedKeys.length === 0 || saving}>Discard changes</Button>
            <p className="text-sm text-slate-500" aria-live="polite">{changedKeys.length === 0 ? 'No changes yet.' : `${changedKeys.length} unsaved ${changedKeys.length === 1 ? 'change' : 'changes'}.`}</p>
          </div>
        </form>
      </LoadState>
    </>
  )
}
