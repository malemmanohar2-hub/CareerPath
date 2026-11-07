import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CheckCircle2, Download, Eye, FileText, FilePenLine, Info, Lightbulb, TriangleAlert, UploadCloud } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import Button from '../../components/Button'
import Badge from '../../components/Badge'
import Alert from '../../components/Alert'
import LoadState from '../../components/LoadState'
import ResumeFitPanel from '../../components/ResumeFitPanel'
import EmptyState from '../../components/EmptyState'
import Spinner from '../../components/Spinner'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { studentService } from '../../services/studentService'
import { parseApiError } from '../../services/api'
import { formatBytes, formatDate, saveBlob, validateResumeFile } from '../../utils/files'

const SEVERITY = {
  high: { icon: TriangleAlert, cls: 'text-red-600' },
  medium: { icon: Lightbulb, cls: 'text-amber-600' },
  low: { icon: Info, cls: 'text-sky-600' },
  info: { icon: CheckCircle2, cls: 'text-emerald-600' },
}

function Analysis({ analysis }) {
  return (
    <section className="card p-6" aria-labelledby="analysis-h">
      <h2 id="analysis-h" className="text-base font-semibold">Resume feedback</h2>
      <p className="mt-0.5 text-sm text-slate-500">Automatic, rule-based tips. They are advisory only and never affect your applications.</p>

      {analysis.wordCount > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">{analysis.wordCount} words &middot; sections found:</span>
          {analysis.sectionsFound.length ? analysis.sectionsFound.map((s) => <Badge key={s} tone="success">{s}</Badge>) : <Badge>none</Badge>}
        </div>
      )}

      <ul className="mt-4 space-y-2.5">
        {analysis.suggestions.map((s) => {
          const { icon: Icon, cls } = SEVERITY[s.severity] || SEVERITY.low
          return (
            <li key={s.code} className="flex items-start gap-2.5 text-sm text-slate-700">
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${cls}`} aria-hidden /> <span>{s.message}</span>
            </li>
          )
        })}
      </ul>

      {(analysis.matchedSkills.length > 0 || analysis.missingSkills.length > 0) && (
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Profile skills found in resume</h3>
            <div className="mt-2 flex flex-wrap gap-1.5">{analysis.matchedSkills.map((s) => <Badge key={s} tone="success">{s}</Badge>)}</div>
          </div>
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Profile skills missing from resume</h3>
            <div className="mt-2 flex flex-wrap gap-1.5">{analysis.missingSkills.length ? analysis.missingSkills.map((s) => <Badge key={s} tone="warning">{s}</Badge>) : <span className="text-xs text-slate-500">None</span>}</div>
          </div>
        </div>
      )}
    </section>
  )
}

export default function Resume() {
  useDocumentTitle('My resume')
  const toast = useToast()
  const input = useRef(null)
  const { data, loading, error, reload } = useAsync(studentService.resumes)
  const [label, setLabel] = useState('')
  const [fileError, setFileError] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [previewId, setPreviewId] = useState(null)
  const [previewUrl, setPreviewUrl] = useState(null)
  const [previewing, setPreviewing] = useState(false)
  const [analysis, setAnalysis] = useState(null)
  const [busyId, setBusyId] = useState(null)

  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl) }, [previewUrl])

  const choose = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    const problem = validateResumeFile(file)
    setFileError(problem)
    if (problem) return
    setUploading(true)
    try {
      const created = await studentService.uploadResume(file, label.trim())
      toast.success(`Resume uploaded as version ${created.versionNo}.`)
      setLabel('')
      await reload()
      showAnalysis(created.id)
    } catch (err) {
      const parsed = parseApiError(err)
      setFileError(parsed.message)
    } finally {
      setUploading(false)
    }
  }

  const showAnalysis = async (id) => {
    try {
      setAnalysis(await studentService.resumeAnalysis(id))
    } catch (err) {
      toast.error(parseApiError(err).message)
    }
  }

  const preview = async (r) => {
    setPreviewing(true)
    try {
      const blob = await studentService.resumeBlob(r.id, true)
      if (previewUrl) URL.revokeObjectURL(previewUrl)
      setPreviewUrl(URL.createObjectURL(new Blob([blob], { type: 'application/pdf' })))
      setPreviewId(r.id)
    } catch (err) {
      toast.error(parseApiError(err).message)
    } finally {
      setPreviewing(false)
    }
  }

  const download = async (r) => {
    setBusyId(r.id)
    try {
      saveBlob(await studentService.resumeBlob(r.id, false), r.originalFilename)
    } catch (err) {
      toast.error(parseApiError(err).message)
    } finally {
      setBusyId(null)
    }
  }

  const activate = async (r) => {
    setBusyId(r.id)
    try {
      await studentService.activateResume(r.id)
      toast.success(`Version ${r.versionNo} is now your active resume.`)
      await reload()
    } catch (err) {
      toast.error(parseApiError(err).message)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
      <PageHeader title="My resume" subtitle="Upload a PDF. Only recruiters reviewing your applications and the placement office can see it." />

      <section className="relative mb-6 overflow-hidden rounded-2xl bg-brand-gradient p-6 text-white shadow-lift" aria-labelledby="builder-h">
        <div className="pointer-events-none absolute -right-10 -top-12 h-44 w-44 rounded-full bg-sky-400/25 blur-2xl" aria-hidden />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-start gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15 text-sky-200"><FilePenLine className="h-6 w-6" aria-hidden /></span>
            <div className="min-w-0">
              <h2 id="builder-h" className="text-base font-semibold !text-white">No resume yet, or want a cleaner one?</h2>
              <p className="mt-1 max-w-xl text-sm text-navy-100">Fill in your details once, pick a template, get AI help with wording and a score, then use it as your resume in one click.</p>
            </div>
          </div>
          <Link to="/student/resume/builder" className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-navy-900 shadow-sm transition-all hover:shadow-glow">
            Build with the Resume Builder <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </section>

      <section className="card mb-6 p-6" aria-labelledby="upload-h">
        <h2 id="upload-h" className="text-base font-semibold">Upload a new version</h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
          <div>
            <label htmlFor="resume-label" className="field-label">Label (optional)</label>
            <input id="resume-label" className="field-input" maxLength={80} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Backend roles" />
          </div>
          <div>
            <input ref={input} type="file" accept="application/pdf,.pdf" className="sr-only" onChange={choose} aria-label="Choose resume PDF" />
            <Button onClick={() => input.current?.click()} loading={uploading}><UploadCloud className="h-4 w-4" aria-hidden /> Choose PDF</Button>
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-500">PDF only, up to 5 MB, up to 15 pages. Each upload becomes a new version and replaces your active resume.</p>
        {fileError && <Alert tone="error" className="mt-4">{fileError}</Alert>}
      </section>

      <LoadState loading={loading} error={error} onRetry={reload}>
        {data?.length === 0 ? (
          <EmptyState icon={FileText} title="No resume uploaded" description="Upload your resume to apply for jobs and to complete your profile." />
        ) : (
          <div className="space-y-6">
            <section className="card overflow-hidden" aria-labelledby="hist-h">
              <h2 id="hist-h" className="px-6 pt-6 text-base font-semibold">Version history</h2>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[40rem] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr><th className="px-6 py-3">Version</th><th className="px-3 py-3">File</th><th className="px-3 py-3">Uploaded</th><th className="px-3 py-3">Size</th><th className="px-3 py-3">Status</th><th className="px-6 py-3 text-right">Actions</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data?.map((r) => (
                      <tr key={r.id}>
                        <td className="px-6 py-3 font-semibold">v{r.versionNo}{r.label ? <span className="ml-2 font-normal text-slate-500">{r.label}</span> : null}</td>
                        <td className="max-w-[14rem] truncate px-3 py-3">{r.originalFilename}</td>
                        <td className="px-3 py-3 text-slate-600">{formatDate(r.uploadedAt)}</td>
                        <td className="px-3 py-3 text-slate-600">{formatBytes(r.sizeBytes)}</td>
                        <td className="px-3 py-3">{r.active ? <Badge tone="success">Active</Badge> : <Badge>Older</Badge>}</td>
                        <td className="px-6 py-3">
                          <div className="flex justify-end gap-1">
                            <Button variant="ghost" className="!px-2.5 !py-1.5" onClick={() => preview(r)} aria-label={`Preview version ${r.versionNo}`}><Eye className="h-4 w-4" aria-hidden /></Button>
                            <Button variant="ghost" className="!px-2.5 !py-1.5" onClick={() => download(r)} loading={busyId === r.id} aria-label={`Download version ${r.versionNo}`}><Download className="h-4 w-4" aria-hidden /></Button>
                            <Button variant="ghost" className="!px-2.5 !py-1.5" onClick={() => showAnalysis(r.id)} aria-label={`Get feedback for version ${r.versionNo}`}><Lightbulb className="h-4 w-4" aria-hidden /></Button>
                            {!r.active && <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => activate(r)} loading={busyId === r.id}>Make active</Button>}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <ResumeFitPanel resume={data?.find((r) => r.active) || data?.[0]} />

            {analysis && <Analysis analysis={analysis} />}

            {(previewing || previewUrl) && (
              <section className="card p-4" aria-label="Resume preview">
                <div className="mb-3 flex items-center justify-between px-2">
                  <h2 className="text-base font-semibold">Preview{previewId ? ` (version ${data?.find((r) => r.id === previewId)?.versionNo ?? ''})` : ''}</h2>
                  {previewing && <Spinner className="h-4 w-4 text-navy-600" />}
                </div>
                {previewUrl && <iframe title="Resume preview" src={previewUrl} className="h-[70vh] w-full rounded-xl border border-slate-200" />}
              </section>
            )}
          </div>
        )}
      </LoadState>
    </>
  )
}
