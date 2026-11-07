import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { CheckCircle2, Download, FileUp, Import, Printer, Target } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import LoadState from '../../components/LoadState'
import Confetti from '../../components/Confetti'
import { ConfirmDialog } from '../../components/Modal'
import ResumeEditor from '../../components/resume/ResumeEditor'
import ResumePreview from '../../components/resume/ResumePreview'
import ReviewPanel from '../../components/resume/ReviewPanel'
import SaveChip from '../../components/resume/SaveChip'
import TemplatePicker from '../../components/resume/TemplatePicker'
import useAsync from '../../hooks/useAsync'
import useAutosave from '../../hooks/useAutosave'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { assistantService } from '../../services/assistantService'
import { parseApiError } from '../../services/api'
import { resumeBuilderService } from '../../services/resumeBuilderService'
import { studentService } from '../../services/studentService'
import { saveBlob } from '../../utils/files'
import { isEmpty, normaliseDraft, publishBlocker, sanitizeDraft } from '../../utils/resumeDraft'

/** Prints only the A4 sheet: a copy is mounted under <body>, everything else is hidden while body.printing-resume is set (see index.css). */
function PrintCopy({ draft, onDone }) {
  useEffect(() => {
    const style = document.createElement('style')
    style.setAttribute('data-resume-print', '')
    style.textContent = '@page { size: A4 portrait; margin: 0; }' // later than the certificate's landscape @page, so it wins here
    document.head.appendChild(style)
    document.body.classList.add('printing-resume')
    window.addEventListener('afterprint', onDone)
    const t = setTimeout(() => { try { window.print() } catch { onDone() } }, 60)
    return () => {
      clearTimeout(t)
      window.removeEventListener('afterprint', onDone)
      style.remove()
      document.body.classList.remove('printing-resume')
    }
  }, [onDone])
  return createPortal(<div className="resume-print-root" aria-hidden="true"><ResumePreview draft={draft} hints={false} label="Resume for printing" /></div>, document.body)
}

function Builder({ initial }) {
  const toast = useToast()
  const [draft, setDraft] = useState(() => normaliseDraft(initial.draft))
  const draftRef = useRef(draft)
  const [rev, setRev] = useState(0)
  const [serverSaved, setServerSaved] = useState(!!initial.saved)
  const serverSavedRef = useRef(serverSaved)
  const [mode, setMode] = useState(null)
  const [tab, setTab] = useState('edit')
  const [reviewOpen, setReviewOpen] = useState(false)
  const [jobId, setJobId] = useState(null)
  const [confirmImport, setConfirmImport] = useState(false)
  const [importing, setImporting] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [published, setPublished] = useState(null)
  const [downloading, setDownloading] = useState(false)
  const [confetti, setConfetti] = useState(false)
  const [printing, setPrinting] = useState(false)

  const edit = useCallback((next) => { draftRef.current = next; setDraft(next); setRev((r) => r + 1) }, [])

  const autosave = useAutosave({
    rev,
    getPayload: () => sanitizeDraft(draftRef.current),
    save: async (payload) => {
      const res = await resumeBuilderService.save(payload)
      serverSavedRef.current = true
      setServerSaved(true)
      return res
    },
  })
  // a draft the server has never stored (it was prefilled from the profile) has to be saved even when nothing was edited
  const ensureSaved = () => autosave.flush({ force: !serverSavedRef.current })

  useEffect(() => {
    let alive = true
    assistantService.status().then((s) => { if (alive && (s?.mode === 'AI' || s?.mode === 'BASIC')) setMode(s.mode) }).catch(() => {})
    return () => { alive = false }
  }, [])

  // leaving or closing the tab with changes that are not stored yet: ask first
  useEffect(() => {
    if (!autosave.dirty) return undefined
    const warn = (e) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [autosave.dirty])

  const blocker = publishBlocker(draft)
  const empty = isEmpty(draft)

  const doImport = async () => {
    setImporting(true)
    try {
      const res = await resumeBuilderService.prefill()
      const next = normaliseDraft(res?.draft ?? res)
      edit({ ...next, template: draftRef.current.template })
      toast.success('Imported the details from your profile.')
      setConfirmImport(false)
    } catch (e) {
      toast.error(parseApiError(e).message)
      setConfirmImport(false)
    } finally {
      setImporting(false)
    }
  }
  const askImport = () => (empty ? doImport() : setConfirmImport(true))

  const publish = async () => {
    setPublishing(true)
    try {
      if (!(await ensureSaved())) { toast.error('Your latest changes could not be saved, so the resume was not published. Please try again.'); return }
      const res = await resumeBuilderService.publish()
      setPublished(res)
      setConfetti(true)
      toast.success(res?.versionNo ? `Published as version ${res.versionNo} and set as your active resume.` : 'Published and set as your active resume.')
    } catch (e) {
      toast.error(parseApiError(e).message)
    } finally {
      setPublishing(false)
    }
  }

  const download = async () => {
    if (!published?.id) return
    setDownloading(true)
    try {
      saveBlob(await studentService.resumeBlob(published.id, false), published.originalFilename || 'resume.pdf')
    } catch (e) {
      toast.error(parseApiError(e).message)
    } finally {
      setDownloading(false)
    }
  }

  const stopPrinting = useCallback(() => setPrinting(false), [])

  return (
    <>
      <div className="card mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-4 p-4 sm:p-5">
        <div className="flex flex-col gap-3">
          <SaveChip status={autosave.status} everSaved={serverSaved} savedAt={autosave.savedAt} onRetry={autosave.retry} />
          <TemplatePicker value={draft.template} onChange={(template) => edit({ ...draft, template })} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={askImport} loading={importing}><Import className="h-4 w-4" aria-hidden /> Import from my profile</Button>
          <Button variant="secondary" onClick={() => setReviewOpen(true)}><Target className="h-4 w-4" aria-hidden /> Review my resume</Button>
          <Button variant="secondary" onClick={() => setPrinting(true)} disabled={empty} title={empty ? 'Add some content first' : 'Opens the print dialog: choose "Save as PDF"'}><Printer className="h-4 w-4" aria-hidden /> Download PDF</Button>
          <Button onClick={publish} loading={publishing} disabled={!!blocker} aria-describedby={blocker ? 'publish-reason' : undefined}><FileUp className="h-4 w-4" aria-hidden /> Use as my resume</Button>
        </div>
        {blocker && <p id="publish-reason" className="basis-full text-xs text-slate-500">{blocker}</p>}
      </div>

      {published && (
        <Alert tone="success" title={published.versionNo ? `Your resume was published as version ${published.versionNo}` : 'Your resume was published'} className="mb-5">
          <p>It is now your active resume, and recruiters see it when you apply.</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-3">
            <Link to="/student/resume" className="inline-flex items-center gap-1.5 font-semibold text-emerald-800 underline underline-offset-2"><CheckCircle2 className="h-4 w-4" aria-hidden /> View it in My resume</Link>
            <Button variant="secondary" className="!px-3 !py-1.5" onClick={download} loading={downloading}><Download className="h-4 w-4" aria-hidden /> Download</Button>
          </div>
        </Alert>
      )}

      <div role="tablist" aria-label="Resume builder view" className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 lg:hidden">
        {[['edit', 'Edit'], ['preview', 'Preview']].map(([id, label]) => (
          <button key={id} type="button" role="tab" id={`rb-tab-${id}`} aria-selected={tab === id} aria-controls={`rb-panel-${id}`} tabIndex={tab === id ? 0 : -1}
            onClick={() => setTab(id)}
            onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); setTab(id === 'edit' ? 'preview' : 'edit') } }}
            className={`rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${tab === id ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-600 hover:text-navy-800'}`}>
            {label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,32rem)] lg:items-start">
        <div id="rb-panel-edit" role="tabpanel" aria-labelledby="rb-tab-edit" className={tab === 'edit' ? '' : 'hidden lg:block'}>
          <ResumeEditor draft={draft} onChange={edit} mode={mode} onMode={setMode} jobId={jobId} />
        </div>
        <div id="rb-panel-preview" role="tabpanel" aria-labelledby="rb-tab-preview" className={tab === 'preview' ? '' : 'hidden lg:block'}>
          <div className="lg:sticky lg:top-20">
            <div className="rounded-2xl bg-slate-100 p-3 sm:p-4 lg:max-h-[calc(100vh-6.5rem)] lg:overflow-y-auto">
              <p className="mb-2.5 px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Live preview &middot; A4</p>
              <ResumePreview draft={draft} template={draft.template} />
            </div>
          </div>
        </div>
      </div>

      <ReviewPanel open={reviewOpen} onClose={() => setReviewOpen(false)} ensureSaved={ensureSaved} rev={rev} jobId={jobId} onJob={setJobId} />

      <ConfirmDialog open={confirmImport} onClose={() => setConfirmImport(false)} onConfirm={doImport} loading={importing} danger
        title="Replace your content with your profile?" confirmLabel="Replace content"
        message="Importing fills this resume from your profile and replaces everything you have written here. This cannot be undone." />

      {printing && <PrintCopy draft={draft} onDone={stopPrinting} />}
      {confetti && <Confetti onDone={() => setConfetti(false)} />}
    </>
  )
}

export default function ResumeBuilder() {
  useDocumentTitle('Resume builder')
  const { data, loading, error, reload } = useAsync(resumeBuilderService.get)
  return (
    <>
      <PageHeader title="Resume Builder" subtitle="Build a clean, one-page resume that recruiters and applicant tracking systems can read. Changes save automatically." />
      <LoadState loading={loading} error={error} onRetry={reload}>{data && <Builder initial={data} />}</LoadState>
    </>
  )
}
