import { useState } from 'react'
import { Download, FileSpreadsheet, FileText, FileType2, ShieldAlert } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import LoadState from '../../components/LoadState'
import EmptyState from '../../components/EmptyState'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { reportService } from '../../services/phase9Service'
import { parseApiError } from '../../services/api'
import { saveBlob } from '../../utils/files'

const FORMATS = [
  { format: 'xlsx', label: 'Excel', icon: FileSpreadsheet },
  { format: 'csv', label: 'CSV', icon: FileText },
  { format: 'pdf', label: 'PDF', icon: FileType2 },
]

/** Reports that can be narrowed down before downloading. */
const FILTERS = { students: ['department', 'graduationYear'], 'placed-students': ['department'] }

const GENERIC_FAILURE = 'The report could not be created. Please try again.'

/** campushire-students-20261103.xlsx (the date is UTC, so it matches the server's audit log). */
export function reportFilename(type, format, now = new Date()) {
  return `campushire-${type}-${now.toISOString().slice(0, 10).replaceAll('-', '')}.${format}`
}

function readBlobText(blob) {
  if (typeof blob.text === 'function') return blob.text()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(blob)
  })
}

/**
 * Message to show when a download fails. A blob request receives the server's JSON error as a Blob,
 * so it has to be read as text first; if that fails there is still a calm generic message.
 */
export async function downloadErrorMessage(err) {
  const body = err?.response?.data
  if (typeof Blob !== 'undefined' && body instanceof Blob) {
    try {
      const message = JSON.parse(await readBlobText(body))?.message
      if (typeof message === 'string' && message.trim()) return message
    } catch { /* not JSON: fall through */ }
    return GENERIC_FAILURE
  }
  return parseApiError(err).message
}

/** Placement office: download the college's data as Excel, CSV or PDF. */
export default function Reports() {
  useDocumentTitle('Reports')
  const toast = useToast()
  const { data, loading, error, reload } = useAsync(reportService.types)
  const [filters, setFilters] = useState({})
  const [busy, setBusy] = useState({}) // { [type]: format }
  const [errors, setErrors] = useState({}) // download failures, per report
  const [fieldErrors, setFieldErrors] = useState({}) // { [type]: message } for the year field

  const setFilter = (type, key, value) => {
    setFilters((f) => ({ ...f, [type]: { ...f[type], [key]: value } }))
    if (key === 'graduationYear') setFieldErrors((e) => ({ ...e, [type]: null }))
  }

  const download = async (report, format) => {
    const { key: type, label } = report
    if (busy[type]) return
    const f = filters[type] || {}
    const department = (f.department || '').trim()
    const yearText = (f.graduationYear || '').trim()
    const year = yearText === '' ? undefined : Number(yearText)
    if (FILTERS[type]?.includes('graduationYear') && year !== undefined && !(Number.isInteger(year) && year >= 1990 && year <= 2100)) {
      setFieldErrors((e) => ({ ...e, [type]: 'Enter a four-digit year, for example 2026.' }))
      return
    }
    const params = {}
    if (FILTERS[type]?.includes('department') && department) params.department = department
    if (FILTERS[type]?.includes('graduationYear') && year !== undefined) params.graduationYear = year

    setErrors((e) => ({ ...e, [type]: null }))
    setBusy((b) => ({ ...b, [type]: format }))
    try {
      const blob = await reportService.download(type, format, params)
      const filename = reportFilename(type, format)
      saveBlob(blob, filename)
      toast.success(`${label} report downloaded as ${filename}.`)
    } catch (err) {
      const message = await downloadErrorMessage(err)
      setErrors((e) => ({ ...e, [type]: message }))
    } finally {
      setBusy((b) => ({ ...b, [type]: null }))
    }
  }

  return (
    <>
      <PageHeader title="Reports" subtitle="Download placement data for the college as an Excel sheet, a CSV file or a PDF." />
      <Alert tone="warning" title="Handle these files with care" className="mb-6">
        <p>
          <ShieldAlert className="mr-1 inline h-4 w-4 align-text-bottom" aria-hidden />
          Exports contain personal data and are only for the placement office. Do not share them or leave copies on shared computers.
          Every export is recorded in the audit log with your name. Reports are capped at 20,000 rows.
        </p>
      </Alert>
      <LoadState loading={loading} error={error} onRetry={reload}>
        {data?.length ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {data.map((r) => {
              const active = busy[r.key]
              const fields = FILTERS[r.key] || []
              const f = filters[r.key] || {}
              const titleId = `report-${r.key}-title`
              return (
                <section key={r.key} aria-labelledby={titleId} className="card flex flex-col p-5">
                  <h2 id={titleId} className="text-base font-semibold">{r.label}</h2>
                  <p className="mt-1 text-sm text-slate-500">{r.description}</p>
                  {fields.length > 0 && (
                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor={`${r.key}-department`} className="field-label">Department</label>
                        <input id={`${r.key}-department`} type="text" className="field-input" maxLength={100} placeholder="All departments"
                          value={f.department || ''} onChange={(e) => setFilter(r.key, 'department', e.target.value)} />
                      </div>
                      {fields.includes('graduationYear') && (
                        <div>
                          <label htmlFor={`${r.key}-year`} className="field-label">Graduation year</label>
                          <input id={`${r.key}-year`} type="number" inputMode="numeric" className="field-input" placeholder="All years" min={1990} max={2100}
                            value={f.graduationYear || ''} onChange={(e) => setFilter(r.key, 'graduationYear', e.target.value)}
                            aria-invalid={fieldErrors[r.key] ? 'true' : 'false'} aria-describedby={fieldErrors[r.key] ? `${r.key}-year-err` : undefined} />
                          {fieldErrors[r.key] && <p id={`${r.key}-year-err`} role="alert" className="field-error">{fieldErrors[r.key]}</p>}
                        </div>
                      )}
                    </div>
                  )}
                  <div className="mt-auto flex flex-wrap gap-2 pt-5">
                    {FORMATS.map(({ format, label, icon: Icon }) => (
                      <Button key={format} variant="secondary" className="!px-3 !py-1.5" loading={active === format} disabled={Boolean(active)}
                        aria-label={`Download ${r.label} as ${label}`} onClick={() => download(r, format)}>
                        {active !== format && <Icon className="h-4 w-4" aria-hidden />}
                        {active === format ? 'Preparing…' : label}
                      </Button>
                    ))}
                  </div>
                  {errors[r.key] && <Alert tone="error" className="mt-4">{errors[r.key]}</Alert>}
                </section>
              )
            })}
          </div>
        ) : (
          <EmptyState icon={Download} title="No reports available" description="Reports will appear here when the server offers them." />
        )}
      </LoadState>
    </>
  )
}
