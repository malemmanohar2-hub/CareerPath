import { useEffect, useState } from 'react'
import { Download, Eye, FileText, Trash2 } from 'lucide-react'
import Badge from './Badge'
import Button from './Button'
import Spinner from './Spinner'
import { useToast } from '../context/ToastContext'
import { parseApiError } from '../services/api'
import { formatDate, saveBlob } from '../utils/files'
import { DOC_STATUS, lookup } from '../utils/status'

/**
 * Lists verification documents with preview and download. Files are fetched through the authenticated API as
 * blobs, so they are never reachable by a plain URL. `loadBlob(docId, inline)` returns a Blob.
 */
export default function DocumentList({ documents, loadBlob, onDelete }) {
  const toast = useToast()
  const [preview, setPreview] = useState(null) // { id, url, type }
  const [busy, setBusy] = useState(null)

  useEffect(() => () => { if (preview?.url) URL.revokeObjectURL(preview.url) }, [preview])

  const open = async (doc) => {
    setBusy(doc.id)
    try {
      const blob = await loadBlob(doc.id, true)
      setPreview({ id: doc.id, url: URL.createObjectURL(blob), type: blob.type })
    } catch (e) {
      toast.error(parseApiError(e).message)
    } finally {
      setBusy(null)
    }
  }

  const download = async (doc) => {
    setBusy(doc.id)
    try {
      saveBlob(await loadBlob(doc.id, false), doc.originalFilename)
    } catch (e) {
      toast.error(parseApiError(e).message)
    } finally {
      setBusy(null)
    }
  }

  if (!documents.length) return <p className="text-sm text-slate-500">No documents uploaded yet.</p>

  return (
    <div>
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100">
        {documents.map((d) => {
          const s = lookup(DOC_STATUS, d.status)
          return (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="flex min-w-0 items-start gap-3">
                <FileText className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" aria-hidden />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-navy-900">{d.documentType}</p>
                  <p className="truncate text-xs text-slate-500">{d.originalFilename} &middot; {formatDate(d.submittedAt)}</p>
                  {d.reviewRemarks && <p className="mt-0.5 text-xs text-slate-600">Note: {d.reviewRemarks}</p>}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <Badge tone={s.tone}>{s.label}</Badge>
                <Button variant="ghost" className="!px-2.5 !py-1.5" onClick={() => open(d)} aria-label={`Preview ${d.originalFilename}`} disabled={busy === d.id}>
                  {busy === d.id ? <Spinner className="h-4 w-4" /> : <Eye className="h-4 w-4" aria-hidden />}
                </Button>
                <Button variant="ghost" className="!px-2.5 !py-1.5" onClick={() => download(d)} aria-label={`Download ${d.originalFilename}`} disabled={busy === d.id}><Download className="h-4 w-4" aria-hidden /></Button>
                {onDelete && d.status === 'PENDING' && (
                  <Button variant="ghost" className="!px-2.5 !py-1.5 !text-red-600" onClick={() => onDelete(d)} aria-label={`Delete ${d.originalFilename}`}><Trash2 className="h-4 w-4" aria-hidden /></Button>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      {preview && (
        <div className="mt-4 rounded-xl border border-slate-200 p-2" aria-label="Document preview">
          <div className="mb-2 flex justify-end px-1"><button className="text-xs font-medium text-slate-500 hover:text-slate-800" onClick={() => setPreview(null)}>Close preview</button></div>
          {preview.type.startsWith('image/')
            ? <img src={preview.url} alt="Document preview" className="mx-auto max-h-[60vh] rounded-lg" />
            : <iframe title="Document preview" src={preview.url} className="h-[60vh] w-full rounded-lg" />}
        </div>
      )}
    </div>
  )
}
